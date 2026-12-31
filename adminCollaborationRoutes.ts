import fs from 'node:fs';
import path from 'node:path';
import type { Express } from 'express';
import type { RecordCollection } from './supabaseStore';
import {
  STAFF_ROLES,
  type AdminPermission,
  type StaffRole,
} from './registropolis-main/src/config/adminAccess';
import {
  buildAuditDiff,
  canAccessCaseEntity,
  canTakeOverCase,
  canViewGovernanceAudit,
  canViewSubject360,
  evaluateTicketSla,
  extractMentionTokens,
  getDepartmentById,
  getDepartmentForRole,
  getEffectiveStaffTier,
  getEscalationTargets,
  getSuggestedDepartmentForCategory,
  isStaffOnLeave,
  pickAutoAssignCandidate,
  sanitizeColleagueCard,
  SUPPORT_CANNED_MACROS,
  type CaseEntityType,
  type DepartmentId,
  type StaffAvailability,
  type StaffTier,
} from './adminWorkflowPolicy';

export interface StaffNotificationRecord {
  id: string;
  recipientId: string;
  type:
    | 'handover_requested'
    | 'handover_accepted'
    | 'handover_declined'
    | 'case_escalated'
    | 'case_taken_over'
    | 'mention'
    | 'sla_warning'
    | 'approval_requested'
    | 'approval_decided'
    | 'break_glass_alert'
    | 'offboarding_reassigned';
  title: string;
  body: string;
  href?: string;
  entityType?: CaseEntityType;
  entityId?: string;
  read: boolean;
  createdAt: string;
}

export interface CaseNoteRecord {
  id: string;
  entityType: CaseEntityType;
  entityId: string;
  authorId: string;
  authorName: string;
  authorRole: string;
  authorDepartment: string;
  kind: 'note' | 'system';
  content: string;
  mentions?: string[];
  createdAt: string;
}

export interface CaseHandoverRecord {
  id: string;
  entityType: CaseEntityType;
  entityId: string;
  entityTitle: string;
  kind: 'handover' | 'escalation';
  fromUserId: string;
  fromUserName?: string;
  fromDepartment?: string;
  toUserId?: string;
  toUserName?: string;
  toDepartment?: string;
  toDepartmentLabel?: string;
  toMinTier?: StaffTier;
  reason: string;
  summary: string;
  status: 'pending' | 'accepted' | 'declined' | 'cancelled';
  createdAt: string;
  resolvedAt?: string;
  resolvedBy?: string;
  resolvedByName?: string;
  resolutionNote?: string;
}

export type CollaborationCollections = {
  users: RecordCollection<any>;
  supportTickets: RecordCollection<any>;
  disputes: RecordCollection<any>;
  listings: RecordCollection<any>;
  listingReports: RecordCollection<any>;
  verificationRequests: RecordCollection<any>;
  gdprRequests: RecordCollection<any>;
  userRestrictions: RecordCollection<any>;
  crmTasks: RecordCollection<any>;
  adminLogs: RecordCollection<any>;
  staffNotifications: RecordCollection<StaffNotificationRecord>;
  caseNotes: RecordCollection<CaseNoteRecord>;
  caseHandovers: RecordCollection<CaseHandoverRecord>;
};

export type CollaborationDeps = {
  app: Express;
  adminMiddleware: any;
  requirePermission: (permission: AdminPermission) => any;
  getHiddenAccountIds: (role: string | undefined) => Promise<Set<string>>;
  requestActorId: (req: any) => string;
  uid: () => string;
  emitAdminEvent?: (module: string, action: string, id?: string) => void;
  collections: CollaborationCollections;
};

const VALID_ENTITY_TYPES: readonly CaseEntityType[] = [
  'ticket',
  'dispute',
  'listing',
  'report',
  'verification',
  'gdpr',
];

const VALID_AVAILABILITIES: readonly StaffAvailability[] = [
  'online',
  'busy',
  'away',
  'off_shift',
];

const VALID_DEPT_IDS: readonly DepartmentId[] = [
  'executive',
  'operations',
  'trust_safety',
  'customer_experience',
  'it',
  'catalog',
  'marketing',
  'compliance',
];

function isValidEntityType(value: unknown): value is CaseEntityType {
  return typeof value === 'string' && VALID_ENTITY_TYPES.includes(value as CaseEntityType);
}

export function buildCaseHref(entityType: CaseEntityType, entityId: string): string {
  const encoded = encodeURIComponent(entityId);
  switch (entityType) {
    case 'ticket':
      return `/admin?tab=support&ticket=${encoded}`;
    case 'dispute':
      return `/admin?tab=orders&dispute=${encoded}`;
    case 'listing':
      return `/admin?tab=moderation&listing=${encoded}`;
    case 'report':
      return `/admin?tab=reports&report=${encoded}`;
    case 'verification':
      return `/admin?tab=verification&request=${encoded}`;
    case 'gdpr':
      return `/admin?tab=compliance&request=${encoded}`;
  }
}

export function resolveStaffRole(user: any): StaffRole | undefined {
  if (!user || user.deletedAt) return undefined;
  if (user.role === 'admin' && user.staffRole && STAFF_ROLES.includes(user.staffRole as StaffRole)) {
    return user.staffRole as StaffRole;
  }
  if (user.role === 'moderator') return 'moderator';
  return undefined;
}

export function isStaffMember(user: any): boolean {
  return Boolean(resolveStaffRole(user));
}

export async function getActiveStaffMembers(users: RecordCollection<any>): Promise<any[]> {
  const [adminUsers, legacyModerators] = await Promise.all([
    users.find({ role: 'admin' }).toArray(),
    users.find({ role: 'moderator' }).toArray(),
  ]);
  const seen = new Set<string>();
  const out: any[] = [];
  for (const user of [...adminUsers, ...legacyModerators]) {
    if (!user?.id || seen.has(user.id) || !isStaffMember(user)) continue;
    seen.add(user.id);
    out.push(user);
  }
  return out;
}

export async function notifyStaff(
  staffNotifications: RecordCollection<StaffNotificationRecord>,
  uid: () => string,
  emitAdminEvent: ((module: string, action: string, id?: string) => void) | undefined,
  input: Omit<StaffNotificationRecord, 'id' | 'read' | 'createdAt'>,
): Promise<StaffNotificationRecord | null> {
  if (!input.recipientId) return null;
  const record: StaffNotificationRecord = {
    id: `ntf_${uid()}`,
    ...input,
    title: input.title.slice(0, 140),
    body: input.body.slice(0, 600),
    read: false,
    createdAt: new Date().toISOString(),
  };
  await staffNotifications.insertOne(record);
  emitAdminEvent?.('notifications', record.type, record.recipientId);
  return record;
}

export async function appendCaseTimelineEvent(
  caseNotes: RecordCollection<CaseNoteRecord>,
  uid: () => string,
  input: {
    entityType: CaseEntityType;
    entityId: string;
    actorId: string;
    actorName: string;
    actorRole: string;
    content: string;
    kind?: 'note' | 'system';
    mentions?: string[];
  },
): Promise<CaseNoteRecord> {
  const dept = getDepartmentForRole(input.actorRole);
  const record: CaseNoteRecord = {
    id: `cn_${uid()}`,
    entityType: input.entityType,
    entityId: input.entityId,
    authorId: input.actorId,
    authorName: input.actorName || 'Staff member',
    authorRole: input.actorRole || 'staff',
    authorDepartment: dept.label,
    kind: input.kind ?? 'system',
    content: input.content.trim().slice(0, 2000),
    ...(input.mentions?.length ? { mentions: input.mentions } : {}),
    createdAt: new Date().toISOString(),
  };
  await caseNotes.insertOne(record);
  return record;
}

interface CaseMeta {
  entityType: CaseEntityType;
  entityId: string;
  title: string;
  status: string;
  ownerId?: string;
  ownerField: 'assignedTo' | 'claimedBy';
  subjectUserId?: string;
  escalatedToDepartment?: string;
  escalatedMinTier?: StaffTier;
  escalationReason?: string;
  pendingHandoverId?: string;
  updatedAt?: string;
  isClosed: boolean;
  collection: RecordCollection<any>;
  query: Record<string, any>;
  raw: any;
}

async function loadCaseMeta(
  c: CollaborationCollections,
  entityType: CaseEntityType,
  entityId: string,
): Promise<CaseMeta | null> {
  if (entityType === 'ticket') {
    const doc = await c.supportTickets.findOne({ ticketId: entityId });
    if (!doc) return null;
    return {
      entityType,
      entityId: doc.ticketId,
      title: doc.subject || `Ticket ${doc.ticketId}`,
      status: doc.status,
      ownerId: doc.assignedTo,
      ownerField: 'assignedTo',
      subjectUserId: typeof doc.userId === 'string' && !doc.userId.startsWith('guest_') ? doc.userId : undefined,
      escalatedToDepartment: doc.escalatedToDepartment,
      escalatedMinTier: doc.escalatedMinTier,
      escalationReason: doc.escalationReason,
      pendingHandoverId: doc.pendingHandoverId,
      updatedAt: doc.updatedAt ? new Date(doc.updatedAt).toISOString() : undefined,
      isClosed: doc.status === 'resolved' || doc.status === 'closed',
      collection: c.supportTickets,
      query: { ticketId: doc.ticketId },
      raw: doc,
    };
  }
  if (entityType === 'dispute') {
    const doc = await c.disputes.findOne({ id: entityId });
    if (!doc) return null;
    return {
      entityType,
      entityId: doc.id,
      title: doc.listingTitle ? `Dispute: ${doc.listingTitle}` : `Dispute ${doc.id}`,
      status: doc.status,
      ownerId: doc.assignedTo,
      ownerField: 'assignedTo',
      subjectUserId: doc.reporterId || doc.againstUserId,
      escalatedToDepartment: doc.escalatedToDepartment,
      escalatedMinTier: doc.escalatedMinTier,
      escalationReason: doc.escalationReason,
      pendingHandoverId: doc.pendingHandoverId,
      updatedAt: doc.updatedAt,
      isClosed: doc.status === 'resolved' || doc.status === 'dismissed',
      collection: c.disputes,
      query: { id: doc.id },
      raw: doc,
    };
  }
  if (entityType === 'listing') {
    const doc = await c.listings.findOne({ id: entityId });
    if (!doc) return null;
    return {
      entityType,
      entityId: doc.id,
      title: String(doc.data?.title ?? doc.data?.name ?? `Listing ${doc.id}`),
      status: doc.status,
      ownerId: doc.claimedBy,
      ownerField: 'claimedBy',
      subjectUserId: doc.userId,
      escalatedToDepartment: doc.escalatedToDepartment,
      escalatedMinTier: doc.escalatedMinTier,
      escalationReason: doc.escalationReason,
      pendingHandoverId: doc.pendingHandoverId,
      updatedAt: doc.updatedAt ?? doc.createdAt,
      isClosed: doc.status === 'active' || doc.status === 'rejected',
      collection: c.listings,
      query: { id: doc.id },
      raw: doc,
    };
  }
  if (entityType === 'report') {
    const doc = await c.listingReports.findOne({ id: entityId });
    if (!doc) return null;
    return {
      entityType,
      entityId: doc.id,
      title: `Report: ${doc.reason || doc.id}`,
      status: doc.status,
      ownerId: doc.claimedBy,
      ownerField: 'claimedBy',
      subjectUserId: doc.listingOwnerId || doc.reporterId,
      escalatedToDepartment: doc.escalatedToDepartment,
      escalatedMinTier: doc.escalatedMinTier,
      escalationReason: doc.escalationReason,
      pendingHandoverId: doc.pendingHandoverId,
      updatedAt: doc.reviewedAt ?? doc.createdAt,
      isClosed: doc.status === 'reviewed' || doc.status === 'dismissed',
      collection: c.listingReports,
      query: { id: doc.id },
      raw: doc,
    };
  }
  if (entityType === 'verification') {
    const doc = await c.verificationRequests.findOne({ id: entityId });
    if (!doc) return null;
    return {
      entityType,
      entityId: doc.id,
      title: `Verification: ${doc.badgeTitle || doc.vertical || doc.id}`,
      status: doc.status,
      ownerId: doc.claimedBy,
      ownerField: 'claimedBy',
      subjectUserId: doc.userId,
      escalatedToDepartment: doc.escalatedToDepartment,
      escalatedMinTier: doc.escalatedMinTier,
      escalationReason: doc.escalationReason,
      pendingHandoverId: doc.pendingHandoverId,
      updatedAt: doc.reviewedAt ?? doc.submittedAt,
      isClosed: doc.status === 'approved' || doc.status === 'rejected',
      collection: c.verificationRequests,
      query: { id: doc.id },
      raw: doc,
    };
  }
  if (entityType === 'gdpr') {
    const doc = await c.gdprRequests.findOne({ id: entityId });
    if (!doc) return null;
    return {
      entityType,
      entityId: doc.id,
      title: `GDPR ${doc.type} (${doc.id})`,
      status: doc.status,
      ownerId: doc.assignedTo,
      ownerField: 'assignedTo',
      subjectUserId: doc.userId,
      escalatedToDepartment: doc.escalatedToDepartment,
      escalatedMinTier: doc.escalatedMinTier,
      escalationReason: doc.escalationReason,
      pendingHandoverId: doc.pendingHandoverId,
      updatedAt: doc.processedAt ?? doc.requestedAt,
      isClosed: doc.status === 'completed' || doc.status === 'rejected',
      collection: c.gdprRequests,
      query: { id: doc.id },
      raw: doc,
    };
  }
  return null;
}

async function computeWorkloadByStaffId(c: CollaborationCollections): Promise<Map<string, {
  openTickets: number;
  openDisputes: number;
  claimedListings: number;
  totalOpen: number;
  slaBreached: number;
  resolvedTickets: number;
  firstResponseHours: number[];
}>> {
  const [tickets, disputes, listings] = await Promise.all([
    c.supportTickets.find().toArray(),
    c.disputes.find().toArray(),
    c.listings.find({ status: { $in: ['pending_review', 'flagged'] } }).toArray(),
  ]);
  const map = new Map<string, {
    openTickets: number;
    openDisputes: number;
    claimedListings: number;
    totalOpen: number;
    slaBreached: number;
    resolvedTickets: number;
    firstResponseHours: number[];
  }>();
  const ensure = (id: string) => {
    let row = map.get(id);
    if (!row) {
      row = {
        openTickets: 0,
        openDisputes: 0,
        claimedListings: 0,
        totalOpen: 0,
        slaBreached: 0,
        resolvedTickets: 0,
        firstResponseHours: [],
      };
      map.set(id, row);
    }
    return row;
  };
  for (const t of tickets) {
    if (!t.assignedTo) continue;
    const row = ensure(t.assignedTo);
    if (t.status === 'resolved' || t.status === 'closed') {
      row.resolvedTickets += 1;
    } else {
      row.openTickets += 1;
      row.totalOpen += 1;
      const sla = evaluateTicketSla({
        createdAt: t.createdAt,
        priority: t.priority,
        status: t.status,
        firstResponseAt: t.firstResponseAt,
      });
      if (sla.state === 'breached') row.slaBreached += 1;
    }
    if (t.firstResponseAt && t.createdAt) {
      const diffH = (Date.parse(String(t.firstResponseAt)) - Date.parse(String(t.createdAt))) / 3_600_000;
      if (Number.isFinite(diffH) && diffH >= 0 && diffH < 720) {
        row.firstResponseHours.push(diffH);
      }
    }
  }
  for (const d of disputes) {
    if (!d.assignedTo) continue;
    if (d.status !== 'resolved' && d.status !== 'dismissed') {
      const row = ensure(d.assignedTo);
      row.openDisputes += 1;
      row.totalOpen += 1;
    }
  }
  for (const l of listings) {
    if (!l.claimedBy) continue;
    const row = ensure(l.claimedBy);
    row.claimedListings += 1;
    row.totalOpen += 1;
  }
  return map;
}

async function buildSubject360(
  c: CollaborationCollections,
  userId: string,
  staffNameMap: Map<string, string>,
) {
  const user = await c.users.findOne({ id: userId });
  if (!user) return null;
  const [tickets, disputes, reports, restrictions, userListings, verifications] = await Promise.all([
    c.supportTickets.find({ userId }).sort({ createdAt: -1 }).toArray(),
    c.disputes.find().toArray(),
    c.listingReports.find({ listingOwnerId: userId }).sort({ createdAt: -1 }).toArray(),
    c.userRestrictions.find({ userId }).toArray(),
    c.listings.find({ userId }).toArray(),
    c.verificationRequests.find({ userId }).toArray(),
  ]);
  const relevantDisputes = disputes.filter(d => d.reporterId === userId || d.againstUserId === userId);
  return {
    user: {
      id: user.id,
      name: user.name || 'Community member',
      role: user.role || 'user',
      createdAt: user.createdAt,
      ...(user.deletedAt ? { deletedAt: user.deletedAt } : {}),
    },
    tickets: tickets.slice(0, 12).map(t => ({
      id: t.ticketId,
      subject: t.subject,
      status: t.status,
      priority: t.priority,
      ownerName: t.assignedTo ? staffNameMap.get(t.assignedTo) : undefined,
      createdAt: t.createdAt ? new Date(t.createdAt).toISOString() : '',
    })),
    disputes: relevantDisputes.slice(0, 12).map(d => ({
      id: d.id,
      orderId: d.orderId,
      reason: d.reason,
      status: d.status,
      ownerName: d.assignedTo ? staffNameMap.get(d.assignedTo) : undefined,
      updatedAt: d.updatedAt,
    })),
    reports: reports.slice(0, 12).map(r => ({
      id: r.id,
      listingId: r.listingId,
      reason: r.reason,
      status: r.status,
      createdAt: r.createdAt,
    })),
    restrictions: restrictions.map(r => ({
      id: r.id,
      type: r.type,
      reason: r.reason,
      status: r.status,
    })),
    listingsCount: userListings.length,
    flaggedListingsCount: userListings.filter(l => l.status === 'flagged' || l.status === 'rejected').length,
    verifications: verifications.map(v => ({
      id: v.id,
      vertical: v.vertical,
      status: v.status,
    })),
  };
}

async function assertCaseAccess(
  c: CollaborationCollections,
  actor: { id: string; staffRole: StaffRole; staffTier: StaffTier; department: DepartmentId },
  entityType: CaseEntityType,
  entityId: string,
  caseMeta: NonNullable<Awaited<ReturnType<typeof loadCaseMeta>>>,
): Promise<boolean> {
  if (actor.staffRole === 'superadmin') return true;
  const isOwner = Boolean(caseMeta.ownerId && caseMeta.ownerId === actor.id);
  const isEscalatedToScope = Boolean(
    caseMeta.escalatedToDepartment &&
      caseMeta.escalatedToDepartment === actor.department &&
      actor.staffTier >= (caseMeta.escalatedMinTier ?? 2),
  );
  if (canAccessCaseEntity(actor.staffRole, entityType, { isOwner, isEscalatedToScope })) {
    return true;
  }
  const targetedHandover = await c.caseHandovers.findOne({
    entityType,
    entityId,
    status: 'pending',
    toUserId: actor.id,
  });
  return Boolean(targetedHandover);
}

export async function runSlaEscalationSweep(params: {
  collections: Pick<
    CollaborationCollections,
    'users' | 'supportTickets' | 'staffNotifications' | 'caseNotes' | 'caseHandovers' | 'adminLogs'
  >;
  uid: () => string;
  emitAdminEvent?: (module: string, action: string, id?: string) => void;
}): Promise<{
  checked: number;
  warningsSent: number;
  autoEscalated: number;
  breachedCount: number;
  atRiskCount: number;
}> {
  const { collections: c, uid, emitAdminEvent } = params;
  const now = new Date();
  const nowMs = now.getTime();
  const dedupeCutoffMs = nowMs - 6 * 3_600_000;

  const [activeTickets, staff, recentWarnings] = await Promise.all([
    c.supportTickets.find({ status: { $in: ['open', 'in_progress', 'escalated'] } }).toArray(),
    getActiveStaffMembers(c.users),
    c.staffNotifications.find({ type: 'sla_warning' }).toArray(),
  ]);

  const recentWarnKeys = new Set(
    recentWarnings
      .filter(n => Date.parse(n.createdAt) >= dedupeCutoffMs)
      .map(n => `${n.recipientId}:${n.entityType ?? ''}:${n.entityId ?? ''}`),
  );

  let warningsSent = 0;
  let autoEscalated = 0;
  let breachedCount = 0;
  let atRiskCount = 0;

  for (const ticket of activeTickets) {
    const sla = evaluateTicketSla({
      createdAt: ticket.createdAt,
      priority: ticket.priority,
      status: ticket.status,
      firstResponseAt: ticket.firstResponseAt,
      nowMs,
    });

    if (sla.state === 'breached') breachedCount += 1;
    else if (sla.state === 'at_risk') atRiskCount += 1;
    else continue;

    const targetDept: DepartmentId =
      (ticket.escalatedToDepartment as DepartmentId | undefined) ??
      getSuggestedDepartmentForCategory(ticket.category);
    const recipients = new Set<string>();
    if (ticket.assignedTo) recipients.add(ticket.assignedTo);

    if (sla.state === 'breached') {
      const leads = staff.filter(m => {
        const role = resolveStaffRole(m);
        if (!role) return false;
        const tier = getEffectiveStaffTier(role, m.staffTier);
        const dept = getDepartmentForRole(role).id;
        return role === 'superadmin' || (dept === targetDept && tier >= 2);
      });
      leads.forEach(l => recipients.add(l.id));
    }

    for (const recipientId of recipients) {
      const warnKey = `${recipientId}:ticket:${ticket.ticketId}`;
      if (recentWarnKeys.has(warnKey)) continue;
      await notifyStaff(c.staffNotifications, uid, emitAdminEvent, {
        recipientId,
        type: 'sla_warning',
        title: sla.state === 'breached'
          ? `SLA breached: ${ticket.subject}`
          : `SLA at risk: ${ticket.subject}`,
        body: `${String(ticket.priority || 'medium').toUpperCase()} priority ticket is ${sla.label}.`,
        href: buildCaseHref('ticket', ticket.ticketId),
        entityType: 'ticket',
        entityId: ticket.ticketId,
      });
      recentWarnKeys.add(warnKey);
      warningsSent += 1;
    }

    // Auto-escalate breached urgent tickets that haven't been escalated yet
    if (sla.state === 'breached' && ticket.priority === 'urgent' && ticket.status !== 'escalated') {
      const escalatedDept: DepartmentId = ticket.escalatedToDepartment ? (ticket.escalatedToDepartment as DepartmentId) : 'operations';
      const escalationReason = `Automated SLA breach escalation (${sla.label})`;
      await c.supportTickets.updateOne(
        { ticketId: ticket.ticketId },
        {
          $set: {
            status: 'escalated',
            escalatedToDepartment: escalatedDept,
            escalatedMinTier: 2,
            escalationReason,
            updatedAt: now,
          },
        },
      );
      await appendCaseTimelineEvent(c.caseNotes, uid, {
        entityType: 'ticket',
        entityId: ticket.ticketId,
        actorId: 'system',
        actorName: 'SLA Automation',
        actorRole: 'system',
        content: escalationReason,
      });
      await c.adminLogs.insertOne({
        id: uid(),
        action: 'collab_sla_auto_escalated',
        performedBy: 'system',
        timestamp: now,
        details: { entityType: 'ticket', entityId: ticket.ticketId, priority: ticket.priority, slaLabel: sla.label, toDepartment: escalatedDept },
      });
      autoEscalated += 1;
    }
  }

  if (warningsSent > 0 || autoEscalated > 0) {
    await c.adminLogs.insertOne({
      id: uid(),
      action: 'collab_sla_sweep',
      performedBy: 'system',
      timestamp: now,
      details: { checked: activeTickets.length, warningsSent, autoEscalated, breachedCount, atRiskCount },
    });
    emitAdminEvent?.('sla', 'sweep');
  }

  return { checked: activeTickets.length, warningsSent, autoEscalated, breachedCount, atRiskCount };
}

export function registerAdminCollaborationRoutes(deps: CollaborationDeps) {
  const { app, adminMiddleware, requirePermission, requestActorId, uid, emitAdminEvent, collections: c } = deps;

  const getActorContext = async (req: any) => {
    const actor = await c.users.findOne({ id: req.user.userId });
    const staffRole: StaffRole = (req.staffRole ?? resolveStaffRole(actor) ?? 'support') as StaffRole;
    const staffTier = getEffectiveStaffTier(staffRole, actor?.staffTier);
    const dept = getDepartmentForRole(staffRole);
    return {
      id: req.user.userId as string,
      name: actor?.name || 'Staff member',
      staffRole,
      staffTier,
      department: dept.id,
      departmentLabel: dept.label,
      availability: (actor?.availabilityStatus as StaffAvailability | undefined) ?? 'online',
      availabilityNote: actor?.availabilityNote as string | undefined,
    };
  };

  // ── 1. Colleague Directory (safe, non-PII, live workload) ──────────────
  app.get('/api/admin/collab/directory', adminMiddleware, requirePermission('overview:read'), async (_req: any, res) => {
    try {
      const [staff, workloadMap] = await Promise.all([
        getActiveStaffMembers(c.users),
        computeWorkloadByStaffId(c),
      ]);
      const colleagues = staff
        .map(member => sanitizeColleagueCard({
          id: member.id,
          name: member.name,
          staffRole: resolveStaffRole(member),
          staffTier: member.staffTier,
          staffTitle: member.staffTitle,
          availabilityStatus: member.availabilityStatus,
        }, workloadMap.get(member.id)?.totalOpen ?? 0))
        .sort((a, b) => b.staffTier - a.staffTier || a.departmentLabel.localeCompare(b.departmentLabel) || a.name.localeCompare(b.name));
      res.json({ success: true, colleagues });
    } catch (err: any) {
      res.status(500).json({ success: false, message: err.message });
    }
  });

  // ── 2. Staff Availability Status ───────────────────────────────────────
  app.patch('/api/admin/collab/availability', adminMiddleware, requirePermission('overview:read'), async (req: any, res) => {
    try {
      const status = req.body?.status;
      if (!VALID_AVAILABILITIES.includes(status)) {
        return res.status(400).json({ success: false, message: 'Invalid availability status' });
      }
      const note = typeof req.body?.note === 'string' ? req.body.note.trim().slice(0, 120) : undefined;
      await c.users.updateOne(
        { id: req.user.userId },
        {
          $set: {
            availabilityStatus: status,
            ...(note !== undefined ? { availabilityNote: note } : {}),
          },
        },
      );
      emitAdminEvent?.('directory', 'availability_updated', req.user.userId);
      res.json({ success: true, availabilityStatus: status, availabilityNote: note });
    } catch (err: any) {
      res.status(500).json({ success: false, message: err.message });
    }
  });

  // ── 3. Unified My Queue Workspace ──────────────────────────────────────
  app.get('/api/admin/collab/my-queue', adminMiddleware, requirePermission('overview:read'), async (req: any, res) => {
    try {
      const actor = await getActorContext(req);
      const [staff, tickets, disputes, listings, handovers, unreadNotifs] = await Promise.all([
        getActiveStaffMembers(c.users),
        c.supportTickets.find().toArray(),
        c.disputes.find().toArray(),
        c.listings.find({ status: { $in: ['pending_review', 'flagged'] } }).toArray(),
        c.caseHandovers.find({ status: 'pending' }).sort({ createdAt: -1 }).toArray(),
        c.staffNotifications.find({ recipientId: actor.id, read: false }).toArray(),
      ]);
      const staffMap = new Map(staff.map(s => [s.id, sanitizeColleagueCard({ ...s, staffRole: resolveStaffRole(s) })]));

      const assignedToMe: any[] = [];
      const unassignedInMyDept: any[] = [];
      const slaAtRisk: any[] = [];

      for (const t of tickets) {
        if (t.status === 'resolved' || t.status === 'closed') continue;
        const sla = evaluateTicketSla({
          createdAt: t.createdAt,
          priority: t.priority,
          status: t.status,
          firstResponseAt: t.firstResponseAt,
        });
        const owner = t.assignedTo ? staffMap.get(t.assignedTo) : undefined;
        const item = {
          entityType: 'ticket' as CaseEntityType,
          entityId: t.ticketId,
          title: t.subject,
          subtitle: t.category,
          status: t.status,
          priority: t.priority,
          slaState: sla.state,
          slaLabel: sla.label,
          ownerId: t.assignedTo,
          ownerName: owner?.name,
          ownerDepartment: owner?.departmentLabel,
          escalatedToDepartment: t.escalatedToDepartment,
          href: buildCaseHref('ticket', t.ticketId),
          updatedAt: t.updatedAt ? new Date(t.updatedAt).toISOString() : new Date().toISOString(),
        };
        if (t.assignedTo === actor.id) assignedToMe.push(item);
        const suggestedDept = t.escalatedToDepartment || getSuggestedDepartmentForCategory(t.category);
        if (!t.assignedTo && (suggestedDept === actor.department || actor.staffRole === 'superadmin')) {
          unassignedInMyDept.push(item);
        }
        if ((sla.state === 'at_risk' || sla.state === 'breached') &&
            (t.assignedTo === actor.id || !t.assignedTo || actor.staffRole === 'superadmin' || actor.staffTier >= 2)) {
          slaAtRisk.push(item);
        }
      }

      for (const d of disputes) {
        if (d.status === 'resolved' || d.status === 'dismissed') continue;
        const owner = d.assignedTo ? staffMap.get(d.assignedTo) : undefined;
        const item = {
          entityType: 'dispute' as CaseEntityType,
          entityId: d.id,
          title: d.listingTitle ? `Dispute: ${d.listingTitle}` : `Order ${d.orderId}`,
          subtitle: d.reason,
          status: d.status,
          ownerId: d.assignedTo,
          ownerName: owner?.name,
          ownerDepartment: owner?.departmentLabel,
          escalatedToDepartment: d.escalatedToDepartment,
          href: buildCaseHref('dispute', d.id),
          updatedAt: d.updatedAt,
        };
        if (d.assignedTo === actor.id) assignedToMe.push(item);
        if (!d.assignedTo && (actor.department === 'operations' || actor.department === 'customer_experience' || actor.staffRole === 'superadmin')) {
          unassignedInMyDept.push(item);
        }
      }

      for (const l of listings) {
        const owner = l.claimedBy ? staffMap.get(l.claimedBy) : undefined;
        const item = {
          entityType: 'listing' as CaseEntityType,
          entityId: l.id,
          title: String(l.data?.title ?? l.data?.name ?? `Listing ${l.id}`),
          subtitle: l.section,
          status: l.status,
          ownerId: l.claimedBy,
          ownerName: owner?.name,
          ownerDepartment: owner?.departmentLabel,
          escalatedToDepartment: l.escalatedToDepartment,
          href: buildCaseHref('listing', l.id),
          updatedAt: l.createdAt,
        };
        if (l.claimedBy === actor.id) assignedToMe.push(item);
        if (!l.claimedBy && (actor.department === 'trust_safety' || actor.staffRole === 'superadmin')) {
          unassignedInMyDept.push(item);
        }
      }

      const enrichHandover = (h: CaseHandoverRecord) => {
        const fromCard = staffMap.get(h.fromUserId);
        const toCard = h.toUserId ? staffMap.get(h.toUserId) : undefined;
        const deptDef = getDepartmentById(h.toDepartment);
        return {
          ...h,
          fromUserName: fromCard?.name ?? h.fromUserName ?? 'Staff member',
          fromDepartment: fromCard?.departmentLabel ?? h.fromDepartment,
          toUserName: toCard?.name ?? h.toUserName,
          toDepartmentLabel: deptDef?.label ?? h.toDepartmentLabel,
        };
      };

      const pendingHandoversForMe = handovers
        .filter(h => h.kind === 'handover' && (h.toUserId === actor.id || (!h.toUserId && h.toDepartment === actor.department)))
        .map(enrichHandover);

      const pendingHandoversByMe = handovers
        .filter(h => h.fromUserId === actor.id)
        .map(enrichHandover);

      const escalationsForMyScope = handovers
        .filter(h => {
          if (h.kind !== 'escalation') return false;
          if (actor.staffRole === 'superadmin') return true;
          if (h.toUserId === actor.id) return true;
          const deptMatches = !h.toDepartment || h.toDepartment === actor.department;
          const tierMatches = actor.staffTier >= (h.toMinTier ?? 2);
          return deptMatches && tierMatches;
        })
        .map(enrichHandover);

      const sortByRecent = (a: any, b: any) => Date.parse(b.updatedAt || '') - Date.parse(a.updatedAt || '');
      assignedToMe.sort(sortByRecent);
      unassignedInMyDept.sort(sortByRecent);
      slaAtRisk.sort((a, b) => (a.slaState === 'breached' ? -1 : 1) - (b.slaState === 'breached' ? -1 : 1));

      res.json({
        success: true,
        assignedToMe,
        pendingHandoversForMe,
        pendingHandoversByMe,
        escalationsForMyScope,
        unassignedInMyDept: unassignedInMyDept.slice(0, 40),
        slaAtRisk,
        summary: {
          assignedToMe: assignedToMe.length,
          pendingHandoversForMe: pendingHandoversForMe.length,
          escalationsForMyScope: escalationsForMyScope.length,
          unassignedInMyDept: unassignedInMyDept.length,
          slaAtRisk: slaAtRisk.length,
          unreadNotifications: unreadNotifs.length,
        },
      });
    } catch (err: any) {
      res.status(500).json({ success: false, message: err.message });
    }
  });

  // ── 4. Staff Notifications Inbox ───────────────────────────────────────
  app.get('/api/admin/collab/notifications', adminMiddleware, requirePermission('overview:read'), async (req: any, res) => {
    try {
      const items = await c.staffNotifications
        .find({ recipientId: req.user.userId })
        .sort({ createdAt: -1 })
        .limit(80)
        .toArray();
      const unreadCount = items.filter(i => !i.read).length;
      res.json({ success: true, notifications: items, unreadCount });
    } catch (err: any) {
      res.status(500).json({ success: false, message: err.message });
    }
  });

  app.patch('/api/admin/collab/notifications/:id/read', adminMiddleware, requirePermission('overview:read'), async (req: any, res) => {
    try {
      const existing = await c.staffNotifications.findOne({ id: req.params.id });
      if (!existing || existing.recipientId !== req.user.userId) {
        return res.status(404).json({ success: false, message: 'Notification not found' });
      }
      await c.staffNotifications.updateOne({ id: existing.id }, { $set: { read: true } });
      res.json({ success: true });
    } catch (err: any) {
      res.status(500).json({ success: false, message: err.message });
    }
  });

  app.post('/api/admin/collab/notifications/read-all', adminMiddleware, requirePermission('overview:read'), async (req: any, res) => {
    try {
      const unread = await c.staffNotifications.find({ recipientId: req.user.userId, read: false }).toArray();
      for (const n of unread) {
        await c.staffNotifications.updateOne({ id: n.id }, { $set: { read: true } });
      }
      res.json({ success: true, updated: unread.length });
    } catch (err: any) {
      res.status(500).json({ success: false, message: err.message });
    }
  });

  // ── 5. Case Detail Collaboration Bundle ────────────────────────────────
  app.get('/api/admin/collab/cases/:entityType/:entityId', adminMiddleware, requirePermission('overview:read'), async (req: any, res) => {
    try {
      const { entityType, entityId } = req.params;
      if (!isValidEntityType(entityType)) {
        return res.status(400).json({ success: false, message: 'Invalid case entity type' });
      }
      const actor = await getActorContext(req);
      const caseMeta = await loadCaseMeta(c, entityType, entityId);
      if (!caseMeta) {
        return res.status(404).json({ success: false, message: 'Case not found' });
      }
      if (!(await assertCaseAccess(c, actor, entityType, entityId, caseMeta))) {
        return res.status(403).json({ success: false, message: 'You do not have permission to access this case type.' });
      }
      if (caseMeta.subjectUserId && (await deps.getHiddenAccountIds(req.staffRole)).has(caseMeta.subjectUserId)) {
        return res.status(404).json({ success: false, message: 'Case not found' });
      }
      const [staff, notes, handovers] = await Promise.all([
        getActiveStaffMembers(c.users),
        c.caseNotes.find({ entityType, entityId }).sort({ createdAt: 1 }).toArray(),
        c.caseHandovers.find({ entityType, entityId }).sort({ createdAt: -1 }).toArray(),
      ]);
      const staffMap = new Map(staff.map(s => [s.id, sanitizeColleagueCard({ ...s, staffRole: resolveStaffRole(s) })]));
      const staffNameMap = new Map(staff.map(s => [s.id, s.name || 'Staff member']));
      const ownerCard = caseMeta.ownerId ? staffMap.get(caseMeta.ownerId) : undefined;
      const canTakeOver = canTakeOverCase({
        actorId: actor.id,
        actorRole: actor.staffRole,
        actorTier: actor.staffTier,
        ownerId: caseMeta.ownerId,
        ownerRole: ownerCard?.staffRole,
        ownerTier: ownerCard?.staffTier,
      });
      const isOwner = Boolean(caseMeta.ownerId && caseMeta.ownerId === actor.id);
      const lockedByOther = Boolean(caseMeta.ownerId && caseMeta.ownerId !== actor.id);
      const subject360 = caseMeta.subjectUserId && canViewSubject360(actor.staffRole)
        ? await buildSubject360(c, caseMeta.subjectUserId, staffNameMap)
        : null;

      res.json({
        success: true,
        caseInfo: {
          entityType: caseMeta.entityType,
          entityId: caseMeta.entityId,
          title: caseMeta.title,
          status: caseMeta.status,
          ownerId: caseMeta.ownerId,
          owner: ownerCard ?? null,
          isOwner,
          lockedByOther,
          canTakeOver,
          isClosed: caseMeta.isClosed,
          escalatedToDepartment: caseMeta.escalatedToDepartment,
          escalatedMinTier: caseMeta.escalatedMinTier,
          escalationReason: caseMeta.escalationReason,
          pendingHandoverId: caseMeta.pendingHandoverId,
          updatedAt: caseMeta.updatedAt,
          href: buildCaseHref(entityType, entityId),
        },
        escalationTargets: getEscalationTargets(entityType),
        notes,
        handovers: handovers.map(h => ({
          ...h,
          fromUserName: staffNameMap.get(h.fromUserId) ?? h.fromUserName ?? 'Staff member',
          toUserName: h.toUserId ? staffNameMap.get(h.toUserId) ?? h.toUserName : undefined,
          toDepartmentLabel: getDepartmentById(h.toDepartment)?.label ?? h.toDepartmentLabel,
          resolvedByName: h.resolvedBy ? staffNameMap.get(h.resolvedBy) ?? h.resolvedByName : undefined,
        })),
        subject360,
      });
    } catch (err: any) {
      res.status(500).json({ success: false, message: err.message });
    }
  });

  // ── 6. Atomic Claim / Release / Manager Take Over ──────────────────────
  app.post('/api/admin/collab/cases/:entityType/:entityId/claim', adminMiddleware, requirePermission('overview:read'), async (req: any, res) => {
    try {
      const { entityType, entityId } = req.params;
      if (!isValidEntityType(entityType)) {
        return res.status(400).json({ success: false, message: 'Invalid case entity type' });
      }
      const actor = await getActorContext(req);
      const caseMeta = await loadCaseMeta(c, entityType, entityId);
      if (!caseMeta) return res.status(404).json({ success: false, message: 'Case not found' });
      if (!(await assertCaseAccess(c, actor, entityType, entityId, caseMeta))) {
        return res.status(403).json({ success: false, message: 'You do not have permission to claim this case.' });
      }
      if (caseMeta.isClosed) {
        return res.status(409).json({ success: false, message: 'Closed cases cannot be claimed' });
      }
      if (caseMeta.ownerId && caseMeta.ownerId !== actor.id) {
        const ownerUser = await c.users.findOne({ id: caseMeta.ownerId });
        const ownerName = ownerUser?.name ?? 'another staff member';
        return res.status(409).json({
          success: false,
          code: 'CASE_ALREADY_OWNED',
          ownerName,
          message: `This case is already claimed by ${ownerName}. Add an internal note, request a handover, or use Manager Take Over with a reason.`,
        });
      }
      const now = new Date();
      const setPayload: Record<string, unknown> = {
        [caseMeta.ownerField]: actor.id,
        updatedAt: entityType === 'ticket' ? now : now.toISOString(),
      };
      if (caseMeta.ownerField === 'claimedBy') setPayload.claimedAt = now.toISOString();
      if (entityType === 'ticket' && caseMeta.status === 'open') setPayload.status = 'in_progress';
      if (entityType === 'dispute' && caseMeta.status === 'open') setPayload.status = 'investigating';
      await caseMeta.collection.updateOne(caseMeta.query, { $set: setPayload });

      await appendCaseTimelineEvent(c.caseNotes, uid, {
        entityType,
        entityId,
        actorId: actor.id,
        actorName: actor.name,
        actorRole: actor.staffRole,
        content: `${actor.name} (${actor.departmentLabel}) claimed ownership of this case.`,
      });
      await c.adminLogs.insertOne({
        id: uid(),
        action: 'collab_case_claimed',
        performedBy: requestActorId(req),
        timestamp: now,
        details: { entityType, entityId },
      });
      emitAdminEvent?.('cases', 'claimed', entityId);
      res.json({ success: true, ownerId: actor.id, ownerName: actor.name });
    } catch (err: any) {
      res.status(500).json({ success: false, message: err.message });
    }
  });

  app.post('/api/admin/collab/cases/:entityType/:entityId/release', adminMiddleware, requirePermission('overview:read'), async (req: any, res) => {
    try {
      const { entityType, entityId } = req.params;
      if (!isValidEntityType(entityType)) {
        return res.status(400).json({ success: false, message: 'Invalid case entity type' });
      }
      const actor = await getActorContext(req);
      const caseMeta = await loadCaseMeta(c, entityType, entityId);
      if (!caseMeta) return res.status(404).json({ success: false, message: 'Case not found' });
      if (!(await assertCaseAccess(c, actor, entityType, entityId, caseMeta))) {
        return res.status(403).json({ success: false, message: 'You do not have permission to release this case.' });
      }
      if (!caseMeta.ownerId) {
        return res.json({ success: true, released: false });
      }
      const ownerUser = await c.users.findOne({ id: caseMeta.ownerId });
      const isOwner = caseMeta.ownerId === actor.id;
      const canForceRelease = canTakeOverCase({
        actorId: actor.id,
        actorRole: actor.staffRole,
        actorTier: actor.staffTier,
        ownerId: caseMeta.ownerId,
        ownerRole: resolveStaffRole(ownerUser),
        ownerTier: getEffectiveStaffTier(resolveStaffRole(ownerUser), ownerUser?.staffTier),
      });
      if (!isOwner && !canForceRelease) {
        return res.status(403).json({ success: false, message: 'Only the owner or a department lead can release this case.' });
      }
      const now = new Date();
      const unset: Record<string, string> = { [caseMeta.ownerField]: '' };
      if (caseMeta.ownerField === 'claimedBy') unset.claimedAt = '';
      await caseMeta.collection.updateOne(caseMeta.query, {
        $set: { updatedAt: entityType === 'ticket' ? now : now.toISOString() },
        $unset: unset,
      });
      await appendCaseTimelineEvent(c.caseNotes, uid, {
        entityType,
        entityId,
        actorId: actor.id,
        actorName: actor.name,
        actorRole: actor.staffRole,
        content: `${actor.name} released this case back to the shared queue.`,
      });
      await c.adminLogs.insertOne({
        id: uid(),
        action: 'collab_case_released',
        performedBy: requestActorId(req),
        timestamp: now,
        details: { entityType, entityId, previousOwnerId: caseMeta.ownerId },
      });
      emitAdminEvent?.('cases', 'released', entityId);
      res.json({ success: true, released: true });
    } catch (err: any) {
      res.status(500).json({ success: false, message: err.message });
    }
  });

  app.post('/api/admin/collab/cases/:entityType/:entityId/takeover', adminMiddleware, requirePermission('overview:read'), async (req: any, res) => {
    try {
      const { entityType, entityId } = req.params;
      if (!isValidEntityType(entityType)) {
        return res.status(400).json({ success: false, message: 'Invalid case entity type' });
      }
      const reason = typeof req.body?.reason === 'string' ? req.body.reason.trim() : '';
      if (reason.length < 10) {
        return res.status(400).json({ success: false, message: 'Provide a takeover reason of at least 10 characters.' });
      }
      const actor = await getActorContext(req);
      const caseMeta = await loadCaseMeta(c, entityType, entityId);
      if (!caseMeta) return res.status(404).json({ success: false, message: 'Case not found' });
      if (!(await assertCaseAccess(c, actor, entityType, entityId, caseMeta))) {
        return res.status(403).json({ success: false, message: 'You do not have permission to take over this case.' });
      }
      if (!caseMeta.ownerId) {
        return res.status(409).json({ success: false, message: 'Case is unassigned — claim it directly instead.' });
      }
      const previousOwner = await c.users.findOne({ id: caseMeta.ownerId });
      const allowed = canTakeOverCase({
        actorId: actor.id,
        actorRole: actor.staffRole,
        actorTier: actor.staffTier,
        ownerId: caseMeta.ownerId,
        ownerRole: resolveStaffRole(previousOwner),
        ownerTier: getEffectiveStaffTier(resolveStaffRole(previousOwner), previousOwner?.staffTier),
      });
      if (!allowed) {
        return res.status(403).json({
          success: false,
          message: 'Only a department lead (Tier 2+) or Super Admin can take over another staff member’s active case.',
        });
      }
      const now = new Date();
      const setPayload: Record<string, unknown> = {
        [caseMeta.ownerField]: actor.id,
        updatedAt: entityType === 'ticket' ? now : now.toISOString(),
      };
      if (caseMeta.ownerField === 'claimedBy') setPayload.claimedAt = now.toISOString();
      await caseMeta.collection.updateOne(caseMeta.query, { $set: setPayload });

      await appendCaseTimelineEvent(c.caseNotes, uid, {
        entityType,
        entityId,
        actorId: actor.id,
        actorName: actor.name,
        actorRole: actor.staffRole,
        content: `${actor.name} took over ownership from ${previousOwner?.name ?? 'previous owner'}. Reason: ${reason}`,
      });
      await notifyStaff(c.staffNotifications, uid, emitAdminEvent, {
        recipientId: caseMeta.ownerId,
        type: 'case_taken_over',
        title: `Case taken over: ${caseMeta.title}`,
        body: `${actor.name} (${actor.departmentLabel}) took over this case. Reason: ${reason}`,
        href: buildCaseHref(entityType, entityId),
        entityType,
        entityId,
      });
      await c.adminLogs.insertOne({
        id: uid(),
        action: 'collab_case_takeover',
        performedBy: requestActorId(req),
        timestamp: now,
        details: { entityType, entityId, previousOwnerId: caseMeta.ownerId, reason: reason.slice(0, 500) },
      });
      emitAdminEvent?.('cases', 'taken_over', entityId);
      res.json({ success: true, ownerId: actor.id, ownerName: actor.name });
    } catch (err: any) {
      res.status(500).json({ success: false, message: err.message });
    }
  });

  // ── 7. Structured Handover & Upward Escalation ─────────────────────────
  app.post('/api/admin/collab/cases/:entityType/:entityId/handover', adminMiddleware, requirePermission('overview:read'), async (req: any, res) => {
    try {
      const { entityType, entityId } = req.params;
      if (!isValidEntityType(entityType)) {
        return res.status(400).json({ success: false, message: 'Invalid case entity type' });
      }
      const { toUserId, toDepartment, reason, summary } = req.body ?? {};
      const cleanReason = typeof reason === 'string' ? reason.trim() : '';
      const cleanSummary = typeof summary === 'string' ? summary.trim() : '';
      if (cleanReason.length < 5) {
        return res.status(400).json({ success: false, message: 'Provide a clear handover reason (min 5 characters).' });
      }
      if (!toUserId && !VALID_DEPT_IDS.includes(toDepartment)) {
        return res.status(400).json({ success: false, message: 'Select a colleague or target department for the handover.' });
      }
      const actor = await getActorContext(req);
      const caseMeta = await loadCaseMeta(c, entityType, entityId);
      if (!caseMeta) return res.status(404).json({ success: false, message: 'Case not found' });
      if (!(await assertCaseAccess(c, actor, entityType, entityId, caseMeta))) {
        return res.status(403).json({ success: false, message: 'You do not have permission to hand over this case.' });
      }
      if (caseMeta.isClosed) {
        return res.status(409).json({ success: false, message: 'Cannot hand over a closed case.' });
      }
      if (caseMeta.ownerId && caseMeta.ownerId !== actor.id && actor.staffTier < 2 && actor.staffRole !== 'superadmin') {
        return res.status(403).json({ success: false, message: 'Only the case owner or a lead can initiate a handover.' });
      }

      let recipientUser: any = null;
      if (typeof toUserId === 'string' && toUserId.trim()) {
        recipientUser = await c.users.findOne({ id: toUserId.trim() });
        if (!recipientUser || !isStaffMember(recipientUser)) {
          return res.status(400).json({ success: false, message: 'Choose an active staff colleague for the handover.' });
        }
        if (recipientUser.id === actor.id) {
          return res.status(400).json({ success: false, message: 'You cannot hand over a case to yourself.' });
        }
      }

      const targetDeptId = recipientUser
        ? getDepartmentForRole(resolveStaffRole(recipientUser)).id
        : (toDepartment as DepartmentId);
      const targetDept = getDepartmentById(targetDeptId);
      const now = new Date().toISOString();

      const handover: CaseHandoverRecord = {
        id: `ho_${uid()}`,
        entityType,
        entityId,
        entityTitle: caseMeta.title,
        kind: 'handover',
        fromUserId: actor.id,
        fromUserName: actor.name,
        fromDepartment: actor.departmentLabel,
        ...(recipientUser ? { toUserId: recipientUser.id, toUserName: recipientUser.name } : {}),
        toDepartment: targetDeptId,
        toDepartmentLabel: targetDept?.label ?? targetDeptId,
        reason: cleanReason.slice(0, 500),
        summary: cleanSummary.slice(0, 2000),
        status: 'pending',
        createdAt: now,
      };
      await c.caseHandovers.insertOne(handover);
      await caseMeta.collection.updateOne(caseMeta.query, { $set: { pendingHandoverId: handover.id } });

      await appendCaseTimelineEvent(c.caseNotes, uid, {
        entityType,
        entityId,
        actorId: actor.id,
        actorName: actor.name,
        actorRole: actor.staffRole,
        content: `${actor.name} requested handover to ${recipientUser?.name ?? targetDept?.label ?? targetDeptId}. Ownership remains with current owner until accepted. Reason: ${cleanReason}`,
      });

      const recipients = recipientUser
        ? [recipientUser]
        : (await getActiveStaffMembers(c.users)).filter(
            m => m.id !== actor.id && getDepartmentForRole(resolveStaffRole(m)).id === targetDeptId,
          );
      for (const r of recipients) {
        await notifyStaff(c.staffNotifications, uid, emitAdminEvent, {
          recipientId: r.id,
          type: 'handover_requested',
          title: `Handover request: ${caseMeta.title}`,
          body: `${actor.name} wants to hand over this case. Reason: ${cleanReason}`,
          href: buildCaseHref(entityType, entityId),
          entityType,
          entityId,
        });
      }

      await c.adminLogs.insertOne({
        id: uid(),
        action: 'collab_handover_requested',
        performedBy: requestActorId(req),
        timestamp: new Date(),
        details: { handoverId: handover.id, entityType, entityId, toUserId: recipientUser?.id, toDepartment: targetDeptId },
      });
      emitAdminEvent?.('handovers', 'requested', handover.id);
      res.status(201).json({ success: true, handover });
    } catch (err: any) {
      res.status(500).json({ success: false, message: err.message });
    }
  });

  app.post('/api/admin/collab/cases/:entityType/:entityId/escalate', adminMiddleware, requirePermission('overview:read'), async (req: any, res) => {
    try {
      const { entityType, entityId } = req.params;
      if (!isValidEntityType(entityType)) {
        return res.status(400).json({ success: false, message: 'Invalid case entity type' });
      }
      const { toDepartment, minTier, toUserId, reason, summary } = req.body ?? {};
      const cleanReason = typeof reason === 'string' ? reason.trim() : '';
      const cleanSummary = typeof summary === 'string' ? summary.trim() : '';
      if (cleanReason.length < 5) {
        return res.status(400).json({ success: false, message: 'Provide a clear escalation reason (min 5 characters).' });
      }
      if (!VALID_DEPT_IDS.includes(toDepartment)) {
        return res.status(400).json({ success: false, message: 'Select a valid escalation department.' });
      }
      const requiredTier: StaffTier = minTier === 1 || minTier === 2 || minTier === 3 ? minTier : 2;
      const actor = await getActorContext(req);
      const caseMeta = await loadCaseMeta(c, entityType, entityId);
      if (!caseMeta) return res.status(404).json({ success: false, message: 'Case not found' });
      if (!(await assertCaseAccess(c, actor, entityType, entityId, caseMeta))) {
        return res.status(403).json({ success: false, message: 'You do not have permission to escalate this case.' });
      }

      const targetDept = getDepartmentById(toDepartment);
      const now = new Date();
      let recipientUser: any = null;
      if (typeof toUserId === 'string' && toUserId.trim()) {
        recipientUser = await c.users.findOne({ id: toUserId.trim() });
      }

      const escalation: CaseHandoverRecord = {
        id: `esc_${uid()}`,
        entityType,
        entityId,
        entityTitle: caseMeta.title,
        kind: 'escalation',
        fromUserId: actor.id,
        fromUserName: actor.name,
        fromDepartment: actor.departmentLabel,
        ...(recipientUser && isStaffMember(recipientUser) ? { toUserId: recipientUser.id, toUserName: recipientUser.name } : {}),
        toDepartment,
        toDepartmentLabel: targetDept?.label ?? toDepartment,
        toMinTier: requiredTier,
        reason: cleanReason.slice(0, 500),
        summary: cleanSummary.slice(0, 2000),
        status: 'pending',
        createdAt: now.toISOString(),
      };
      await c.caseHandovers.insertOne(escalation);

      const entityUpdate: Record<string, unknown> = {
        escalatedToDepartment: toDepartment,
        escalatedMinTier: requiredTier,
        escalationReason: cleanReason.slice(0, 500),
        pendingHandoverId: escalation.id,
        updatedAt: entityType === 'ticket' ? now : now.toISOString(),
      };
      if (entityType === 'ticket' && !caseMeta.isClosed) entityUpdate.status = 'escalated';
      if (entityType === 'dispute' && !caseMeta.isClosed) entityUpdate.status = 'escalated';
      if (entityType === 'listing' && !caseMeta.isClosed) entityUpdate.status = 'flagged';
      await caseMeta.collection.updateOne(caseMeta.query, { $set: entityUpdate });

      await appendCaseTimelineEvent(c.caseNotes, uid, {
        entityType,
        entityId,
        actorId: actor.id,
        actorName: actor.name,
        actorRole: actor.staffRole,
        content: `${actor.name} escalated this case to ${targetDept?.label ?? toDepartment} (Tier ${requiredTier}+). Reason: ${cleanReason}`,
      });

      const allStaff = await getActiveStaffMembers(c.users);
      const notifyTargets = recipientUser && isStaffMember(recipientUser)
        ? [recipientUser]
        : allStaff.filter(m => {
            if (m.id === actor.id) return false;
            const role = resolveStaffRole(m);
            if (role === 'superadmin') return true;
            const deptMatches = getDepartmentForRole(role).id === toDepartment;
            const tierMatches = getEffectiveStaffTier(role, m.staffTier) >= requiredTier;
            return deptMatches && tierMatches;
          });
      for (const r of notifyTargets) {
        await notifyStaff(c.staffNotifications, uid, emitAdminEvent, {
          recipientId: r.id,
          type: 'case_escalated',
          title: `Escalated to ${targetDept?.label ?? toDepartment}: ${caseMeta.title}`,
          body: `${actor.name} escalated this case (Tier ${requiredTier}+). Reason: ${cleanReason}`,
          href: buildCaseHref(entityType, entityId),
          entityType,
          entityId,
        });
      }

      await c.adminLogs.insertOne({
        id: uid(),
        action: 'collab_case_escalated',
        performedBy: requestActorId(req),
        timestamp: now,
        details: { escalationId: escalation.id, entityType, entityId, toDepartment, minTier: requiredTier, reason: cleanReason.slice(0, 500) },
      });
      emitAdminEvent?.('escalations', 'created', escalation.id);
      res.status(201).json({ success: true, escalation });
    } catch (err: any) {
      res.status(500).json({ success: false, message: err.message });
    }
  });

  app.post('/api/admin/collab/handovers/:id/respond', adminMiddleware, requirePermission('overview:read'), async (req: any, res) => {
    try {
      const { decision, note } = req.body ?? {};
      if (decision !== 'accept' && decision !== 'decline') {
        return res.status(400).json({ success: false, message: 'Decision must be accept or decline.' });
      }
      const handover = await c.caseHandovers.findOne({ id: req.params.id });
      if (!handover) return res.status(404).json({ success: false, message: 'Handover or escalation not found.' });
      if (handover.status !== 'pending') {
        return res.status(409).json({ success: false, message: 'This request has already been resolved.' });
      }
      const actor = await getActorContext(req);
      const isDirectRecipient = handover.toUserId === actor.id;
      const isDeptEligible =
        !handover.toUserId &&
        (!handover.toDepartment || handover.toDepartment === actor.department) &&
        (handover.kind === 'handover' || actor.staffTier >= (handover.toMinTier ?? 2));
      const isSuperadmin = actor.staffRole === 'superadmin';
      if (!isDirectRecipient && !isDeptEligible && !isSuperadmin) {
        return res.status(403).json({
          success: false,
          message: 'You are not in the target team or authority tier for this handover/escalation.',
        });
      }

      const now = new Date();
      const cleanNote = typeof note === 'string' ? note.trim().slice(0, 500) : '';
      const nextStatus = decision === 'accept' ? 'accepted' : 'declined';
      await c.caseHandovers.updateOne(
        { id: handover.id },
        {
          $set: {
            status: nextStatus,
            resolvedAt: now.toISOString(),
            resolvedBy: actor.id,
            resolvedByName: actor.name,
            resolutionNote: cleanNote,
          },
        },
      );

      const caseMeta = await loadCaseMeta(c, handover.entityType, handover.entityId);
      if (caseMeta) {
        const unset: Record<string, string> = {};
        if (caseMeta.pendingHandoverId === handover.id) unset.pendingHandoverId = '';
        if (decision === 'accept') {
          const setPayload: Record<string, unknown> = {
            [caseMeta.ownerField]: actor.id,
            updatedAt: handover.entityType === 'ticket' ? now : now.toISOString(),
          };
          if (caseMeta.ownerField === 'claimedBy') setPayload.claimedAt = now.toISOString();
          if (handover.entityType === 'ticket' && caseMeta.status === 'open') setPayload.status = 'in_progress';
          await caseMeta.collection.updateOne(caseMeta.query, {
            $set: setPayload,
            ...(Object.keys(unset).length ? { $unset: unset } : {}),
          });
        } else if (Object.keys(unset).length) {
          await caseMeta.collection.updateOne(caseMeta.query, { $unset: unset });
        }
      }

      await appendCaseTimelineEvent(c.caseNotes, uid, {
        entityType: handover.entityType,
        entityId: handover.entityId,
        actorId: actor.id,
        actorName: actor.name,
        actorRole: actor.staffRole,
        content: `${actor.name} ${decision === 'accept' ? 'accepted' : 'declined'} the ${handover.kind}${cleanNote ? `: ${cleanNote}` : '.'}`,
      });

      await notifyStaff(c.staffNotifications, uid, emitAdminEvent, {
        recipientId: handover.fromUserId,
        type: decision === 'accept' ? 'handover_accepted' : 'handover_declined',
        title: `${handover.kind === 'escalation' ? 'Escalation' : 'Handover'} ${nextStatus}: ${handover.entityTitle}`,
        body: `${actor.name} (${actor.departmentLabel}) ${nextStatus} your request.${cleanNote ? ` Note: ${cleanNote}` : ''}`,
        href: buildCaseHref(handover.entityType, handover.entityId),
        entityType: handover.entityType,
        entityId: handover.entityId,
      });

      await c.adminLogs.insertOne({
        id: uid(),
        action: `collab_${handover.kind}_${nextStatus}`,
        performedBy: requestActorId(req),
        timestamp: now,
        details: { handoverId: handover.id, entityType: handover.entityType, entityId: handover.entityId, note: cleanNote },
      });
      emitAdminEvent?.('handovers', nextStatus, handover.id);
      res.json({ success: true, status: nextStatus });
    } catch (err: any) {
      res.status(500).json({ success: false, message: err.message });
    }
  });

  // ── 8. Threaded Internal Notes with @Mentions ──────────────────────────
  app.post('/api/admin/collab/cases/:entityType/:entityId/notes', adminMiddleware, requirePermission('overview:read'), async (req: any, res) => {
    try {
      const { entityType, entityId } = req.params;
      if (!isValidEntityType(entityType)) {
        return res.status(400).json({ success: false, message: 'Invalid case entity type' });
      }
      const content = typeof req.body?.content === 'string' ? req.body.content.trim() : '';
      if (!content || content.length > 2000) {
        return res.status(400).json({ success: false, message: 'Internal note must be 1 to 2000 characters.' });
      }
      const actor = await getActorContext(req);
      const caseMeta = await loadCaseMeta(c, entityType, entityId);
      if (!caseMeta) return res.status(404).json({ success: false, message: 'Case not found' });
      if (!(await assertCaseAccess(c, actor, entityType, entityId, caseMeta))) {
        return res.status(403).json({ success: false, message: 'You do not have permission to comment on this case.' });
      }

      const tokens = extractMentionTokens(content);
      const staff = await getActiveStaffMembers(c.users);
      const mentionedIds: string[] = [];
      for (const token of tokens) {
        const match = staff.find(m => {
          if (m.id === actor.id) return false;
          const lowerName = String(m.name || '').toLowerCase();
          const firstToken = lowerName.split(/\s+/)[0];
          const compactName = lowerName.replace(/[^a-z0-9._-]/g, '');
          return firstToken === token || compactName === token || m.id.toLowerCase() === token;
        });
        if (match && !mentionedIds.includes(match.id)) {
          mentionedIds.push(match.id);
        }
      }

      const note = await appendCaseTimelineEvent(c.caseNotes, uid, {
        entityType,
        entityId,
        actorId: actor.id,
        actorName: actor.name,
        actorRole: actor.staffRole,
        kind: 'note',
        content,
        mentions: mentionedIds,
      });

      for (const recipientId of mentionedIds) {
        await notifyStaff(c.staffNotifications, uid, emitAdminEvent, {
          recipientId,
          type: 'mention',
          title: `${actor.name} mentioned you on ${caseMeta.title}`,
          body: content.slice(0, 220),
          href: buildCaseHref(entityType, entityId),
          entityType,
          entityId,
        });
      }

      emitAdminEvent?.('cases', 'note_added', entityId);
      res.status(201).json({ success: true, note });
    } catch (err: any) {
      res.status(500).json({ success: false, message: err.message });
    }
  });

  // ── 9. Team Workload & SLA Dashboard (Leads / Superadmin) ──────────────
  app.get('/api/admin/collab/workload', adminMiddleware, requirePermission('overview:read'), async (req: any, res) => {
    try {
      const actor = await getActorContext(req);
      if (actor.staffRole !== 'superadmin' && actor.staffTier < 2) {
        return res.status(403).json({ success: false, message: 'Department leads (Tier 2+) or Super Admin access is required to view team workload.' });
      }
      const [staff, workloadMap, handovers] = await Promise.all([
        getActiveStaffMembers(c.users),
        computeWorkloadByStaffId(c),
        c.caseHandovers.find().toArray(),
      ]);

      const rows = staff
        .filter(m => actor.staffRole === 'superadmin' || getDepartmentForRole(resolveStaffRole(m)).id === actor.department)
        .map(m => {
          const role = resolveStaffRole(m) ?? 'support';
          const dept = getDepartmentForRole(role);
          const load = workloadMap.get(m.id);
          const avgFirst = load && load.firstResponseHours.length > 0
            ? Number((load.firstResponseHours.reduce((s, v) => s + v, 0) / load.firstResponseHours.length).toFixed(1))
            : null;
          const sentBy = handovers.filter(h => h.fromUserId === m.id);
          return {
            id: m.id,
            name: m.name || 'Staff member',
            staffRole: role,
            staffTier: getEffectiveStaffTier(role, m.staffTier),
            department: dept.id,
            departmentLabel: dept.label,
            availability: (m.availabilityStatus as StaffAvailability | undefined) ?? 'online',
            openTickets: load?.openTickets ?? 0,
            openDisputes: load?.openDisputes ?? 0,
            claimedListings: load?.claimedListings ?? 0,
            totalOpen: load?.totalOpen ?? 0,
            slaBreached: load?.slaBreached ?? 0,
            resolvedTickets: load?.resolvedTickets ?? 0,
            avgFirstResponseHours: avgFirst,
            handoversSent: sentBy.filter(h => h.kind === 'handover').length,
            escalationsSent: sentBy.filter(h => h.kind === 'escalation').length,
          };
        })
        .sort((a, b) => b.totalOpen - a.totalOpen || a.name.localeCompare(b.name));

      res.json({ success: true, rows });
    } catch (err: any) {
      res.status(500).json({ success: false, message: err.message });
    }
  });

  // ── 10. Safe Staff Offboarding Preview & Bulk Reassignment ─────────────
  app.get('/api/admin/collab/offboarding/:userId/preview', adminMiddleware, requirePermission('staff:manage'), async (req: any, res) => {
    try {
      const target = await c.users.findOne({ id: req.params.userId });
      if (!target) return res.status(404).json({ success: false, message: 'Staff member not found' });
      const [tickets, disputes, listings, tasks, handovers] = await Promise.all([
        c.supportTickets.find({ assignedTo: target.id }).toArray(),
        c.disputes.find({ assignedTo: target.id }).toArray(),
        c.listings.find({ claimedBy: target.id }).toArray(),
        c.crmTasks.find({ assigneeId: target.id, status: 'open' }).toArray(),
        c.caseHandovers.find({ status: 'pending' }).toArray(),
      ]);
      const openTickets = tickets
        .filter(t => t.status !== 'resolved' && t.status !== 'closed')
        .map(t => ({ id: t.ticketId, title: t.subject, status: t.status }));
      const openDisputes = disputes
        .filter(d => d.status !== 'resolved' && d.status !== 'dismissed')
        .map(d => ({ id: d.id, title: d.listingTitle || `Order ${d.orderId}`, status: d.status }));
      const claimedListings = listings
        .filter(l => l.status === 'pending_review' || l.status === 'flagged')
        .map(l => ({ id: l.id, title: String(l.data?.title ?? l.data?.name ?? l.id), status: l.status }));
      const openCrmTasks = tasks.map(t => ({ id: t.id, title: t.title, userId: t.userId }));
      const pendingHandovers = handovers
        .filter(h => h.toUserId === target.id || h.fromUserId === target.id)
        .map(h => ({ id: h.id, title: h.entityTitle, entityType: h.entityType, entityId: h.entityId }));

      res.json({
        success: true,
        preview: {
          staffId: target.id,
          staffName: target.name || 'Staff member',
          openTickets,
          openDisputes,
          claimedListings,
          openCrmTasks,
          pendingHandovers,
          totalItems:
            openTickets.length +
            openDisputes.length +
            claimedListings.length +
            openCrmTasks.length +
            pendingHandovers.length,
        },
      });
    } catch (err: any) {
      res.status(500).json({ success: false, message: err.message });
    }
  });

  app.post('/api/admin/collab/offboarding/:userId/execute', adminMiddleware, requirePermission('staff:manage'), async (req: any, res) => {
    try {
      const target = await c.users.findOne({ id: req.params.userId });
      if (!target) return res.status(404).json({ success: false, message: 'Staff member not found' });
      const { reassignToUserId, revokeSessions = true } = req.body ?? {};
      let recipient: any = null;
      if (typeof reassignToUserId === 'string' && reassignToUserId.trim()) {
        recipient = await c.users.findOne({ id: reassignToUserId.trim() });
        if (!recipient || !isStaffMember(recipient) || recipient.id === target.id) {
          return res.status(400).json({ success: false, message: 'Choose a valid active staff member to receive the workload.' });
        }
      }

      const now = new Date();
      const [tickets, disputes, listings, tasks, handovers] = await Promise.all([
        c.supportTickets.find({ assignedTo: target.id }).toArray(),
        c.disputes.find({ assignedTo: target.id }).toArray(),
        c.listings.find({ claimedBy: target.id }).toArray(),
        c.crmTasks.find({ assigneeId: target.id, status: 'open' }).toArray(),
        c.caseHandovers.find({ status: 'pending' }).toArray(),
      ]);

      let reassignedCount = 0;
      for (const t of tickets.filter(x => x.status !== 'resolved' && x.status !== 'closed')) {
        await c.supportTickets.updateOne(
          { ticketId: t.ticketId },
          recipient
            ? { $set: { assignedTo: recipient.id, updatedAt: now } }
            : { $set: { updatedAt: now }, $unset: { assignedTo: '' } },
        );
        reassignedCount += 1;
      }
      for (const d of disputes.filter(x => x.status !== 'resolved' && x.status !== 'dismissed')) {
        await c.disputes.updateOne(
          { id: d.id },
          recipient
            ? { $set: { assignedTo: recipient.id, updatedAt: now.toISOString() } }
            : { $set: { updatedAt: now.toISOString() }, $unset: { assignedTo: '' } },
        );
        reassignedCount += 1;
      }
      for (const l of listings.filter(x => x.status === 'pending_review' || x.status === 'flagged')) {
        await c.listings.updateOne(
          { id: l.id },
          recipient
            ? { $set: { claimedBy: recipient.id, claimedAt: now.toISOString() } }
            : { $unset: { claimedBy: '', claimedAt: '' } },
        );
        reassignedCount += 1;
      }
      for (const task of tasks) {
        await c.crmTasks.updateOne(
          { id: task.id },
          recipient
            ? { $set: { assigneeId: recipient.id } }
            : { $unset: { assigneeId: '' } },
        );
        reassignedCount += 1;
      }
      for (const h of handovers.filter(x => x.toUserId === target.id || x.fromUserId === target.id)) {
        if (recipient && h.toUserId === target.id) {
          await c.caseHandovers.updateOne({ id: h.id }, { $set: { toUserId: recipient.id, toUserName: recipient.name } });
        } else {
          await c.caseHandovers.updateOne({ id: h.id }, { $set: { status: 'cancelled', resolvedAt: now.toISOString(), resolvedBy: req.user.userId } });
        }
        reassignedCount += 1;
      }

      if (revokeSessions) {
        await c.users.updateOne({ id: target.id }, { $set: { sessionsRevokedAt: now.toISOString(), availabilityStatus: 'off_shift' } });
      }
      if (recipient && reassignedCount > 0) {
        await notifyStaff(c.staffNotifications, uid, emitAdminEvent, {
          recipientId: recipient.id,
          type: 'offboarding_reassigned',
          title: `Workload reassigned from ${target.name}`,
          body: `${reassignedCount} open item(s) were transferred to you during staff offboarding.`,
          href: '/admin?tab=my-queue',
        });
      }
      await c.adminLogs.insertOne({
        id: uid(),
        action: 'collab_staff_offboarding_reassigned',
        performedBy: requestActorId(req),
        timestamp: now,
        details: { targetUserId: target.id, reassignToUserId: recipient?.id ?? null, reassignedCount, revokeSessions },
      });
      emitAdminEvent?.('staff', 'offboarded', target.id);
      res.json({ success: true, reassignedCount, reassignedTo: recipient?.name ?? 'shared queue' });
    } catch (err: any) {
      res.status(500).json({ success: false, message: err.message });
    }
  });

  // ── 11. Staff Authority Tier Management ────────────────────────────────
  app.patch('/api/admin/staff/:id/tier', adminMiddleware, requirePermission('staff:manage'), async (req: any, res) => {
    try {
      const target = await c.users.findOne({ id: req.params.id });
      if (!target || !isStaffMember(target)) {
        return res.status(404).json({ success: false, message: 'Staff account not found' });
      }
      const tier = Number(req.body?.staffTier);
      if (tier !== 1 && tier !== 2 && tier !== 3) {
        return res.status(400).json({ success: false, message: 'Tier must be 1, 2, or 3.' });
      }
      const updates: Record<string, unknown> = { staffTier: target.staffRole === 'superadmin' ? 3 : tier };
      if (typeof req.body?.staffTitle === 'string') {
        updates.staffTitle = req.body.staffTitle.trim().slice(0, 80);
      }
      await c.users.updateOne({ id: target.id }, { $set: updates });
      await c.adminLogs.insertOne({
        id: uid(),
        action: 'update_staff_tier',
        performedBy: requestActorId(req),
        timestamp: new Date(),
        details: { targetUserId: target.id, ...updates },
      });
      res.json({ success: true, ...updates });
    } catch (err: any) {
      res.status(500).json({ success: false, message: err.message });
    }
  });

  // ── 12. Subject 360° Customer / Seller Summary ─────────────────────────
  app.get('/api/admin/collab/subject-360/:userId', adminMiddleware, requirePermission('overview:read'), async (req: any, res) => {
    try {
      const actor = await getActorContext(req);
      if (!canViewSubject360(actor.staffRole)) {
        return res.status(403).json({ success: false, message: 'You do not have permission to view customer summaries.' });
      }
      if ((await deps.getHiddenAccountIds(req.staffRole)).has(req.params.userId)) {
        return res.status(404).json({ success: false, message: 'User not found' });
      }
      const staff = await getActiveStaffMembers(c.users);
      const staffNameMap = new Map(staff.map(s => [s.id, s.name || 'Staff member']));
      const summary = await buildSubject360(c, req.params.userId, staffNameMap);
      if (!summary) return res.status(404).json({ success: false, message: 'User not found' });
      res.json({ success: true, summary });
    } catch (err: any) {
      res.status(500).json({ success: false, message: err.message });
    }
  });

  // ── 13. Manual SLA Sweep Trigger (Leads / Superadmin) ──────────────────
  app.post('/api/admin/collab/sla-sweep', adminMiddleware, requirePermission('overview:read'), async (req: any, res) => {
    try {
      const actor = await getActorContext(req);
      if (actor.staffRole !== 'superadmin' && actor.staffTier < 2) {
        return res.status(403).json({ success: false, message: 'Department leads (Tier 2+) or Super Admin access is required to run an SLA sweep.' });
      }
      const result = await runSlaEscalationSweep({
        collections: c,
        uid,
        emitAdminEvent,
      });
      res.json({
        success: true,
        result,
        message: `Checked ${result.checked} active tickets: ${result.warningsSent} alert(s) sent, ${result.autoEscalated} auto-escalated.`,
      });
    } catch (err: any) {
      res.status(500).json({ success: false, message: err.message });
    }
  });

  // ── 14. Load-Balanced Auto-Assign for Unassigned Support Tickets ───────
  app.post('/api/admin/collab/tickets/auto-assign', adminMiddleware, requirePermission('support:reply'), async (req: any, res) => {
    try {
      const actor = await getActorContext(req);
      if (actor.staffRole !== 'superadmin' && actor.staffRole !== 'operations' && actor.staffTier < 2) {
        return res.status(403).json({ success: false, message: 'Only Support Leads, Operations, or Super Admin can auto-assign tickets.' });
      }
      const [tickets, staff, workloadMap] = await Promise.all([
        c.supportTickets.find({ status: { $in: ['open', 'in_progress', 'escalated'] } }).toArray(),
        getActiveStaffMembers(c.users),
        computeWorkloadByStaffId(c),
      ]);
      const unassigned = tickets.filter(t => !t.assignedTo);
      const candidates = staff
        .map(m => {
          const role = resolveStaffRole(m);
          if (!role) return null;
          return {
            id: m.id,
            name: m.name || 'Staff member',
            staffRole: role,
            staffTier: getEffectiveStaffTier(role, m.staffTier),
            department: getDepartmentForRole(role).id,
            availability: ((m.availabilityStatus as StaffAvailability | undefined) ?? 'online'),
          };
        })
        .filter((x): x is NonNullable<typeof x> => Boolean(x));

      const runningLoad = new Map<string, number>();
      for (const cand of candidates) {
        runningLoad.set(cand.id, workloadMap.get(cand.id)?.openTickets ?? 0);
      }

      const now = new Date();
      const assignments: Array<{ ticketId: string; assignedTo: string; assignedToName: string }> = [];
      for (const ticket of unassigned) {
        const preferredDept: DepartmentId =
          (ticket.escalatedToDepartment as DepartmentId | undefined) ??
          getSuggestedDepartmentForCategory(ticket.category);
        const picked = pickAutoAssignCandidate(candidates, runningLoad, preferredDept, {
          allowFallbackDepartment: true,
          fallbackRole: 'support',
        });
        if (!picked) continue;

        await c.supportTickets.updateOne(
          { ticketId: ticket.ticketId },
          {
            $set: {
              assignedTo: picked.id,
              status: ticket.status === 'open' ? 'in_progress' : ticket.status,
              updatedAt: now,
            },
          },
        );
        runningLoad.set(picked.id, (runningLoad.get(picked.id) ?? 0) + 1);
        await appendCaseTimelineEvent(c.caseNotes, uid, {
          entityType: 'ticket',
          entityId: ticket.ticketId,
          actorId: actor.id,
          actorName: actor.name,
          actorRole: actor.staffRole,
          content: `Auto-assigned to ${picked.name} (${getDepartmentForRole(picked.staffRole).label}) based on online availability and open load.`,
        });
        await notifyStaff(c.staffNotifications, uid, emitAdminEvent, {
          recipientId: picked.id,
          type: 'handover_accepted',
          title: `Ticket assigned: ${ticket.subject}`,
          body: `Auto-routed to you by ${actor.name} (priority: ${ticket.priority}).`,
          href: buildCaseHref('ticket', ticket.ticketId),
          entityType: 'ticket',
          entityId: ticket.ticketId,
        });
        assignments.push({ ticketId: ticket.ticketId, assignedTo: picked.id, assignedToName: picked.name });
      }

      if (assignments.length > 0) {
        await c.adminLogs.insertOne({
          id: uid(),
          action: 'collab_tickets_auto_assigned',
          performedBy: requestActorId(req),
          timestamp: now,
          details: { count: assignments.length, assignments },
        });
        emitAdminEvent?.('support', 'auto_assigned');
      }

      const unassignedRemaining = Math.max(0, unassigned.length - assignments.length);
      res.json({
        success: true,
        result: { assigned: assignments.length, unassignedRemaining, assignments },
        message: assignments.length > 0
          ? `Assigned ${assignments.length} ticket(s) across online staff.${unassignedRemaining ? ` ${unassignedRemaining} remain unassigned.` : ''}`
          : unassigned.length === 0
            ? 'No unassigned active tickets.'
            : 'No eligible online staff available for auto-assignment.',
      });
    } catch (err: any) {
      res.status(500).json({ success: false, message: err.message });
    }
  });

  // ── 15. Support Canned Replies / Macros ────────────────────────────────
  app.get('/api/admin/collab/canned-replies', adminMiddleware, requirePermission('support:reply'), async (_req: any, res) => {
    res.json({ success: true, macros: SUPPORT_CANNED_MACROS });
  });

  // ── 16. Governance & Collaboration Audit Trail ─────────────────────────
  app.get('/api/admin/collab/audit', adminMiddleware, requirePermission('overview:read'), async (req: any, res) => {
    try {
      const actor = await getActorContext(req);
      if (!canViewGovernanceAudit(actor.staffRole)) {
        return res.status(403).json({ success: false, message: 'Compliance, audit log, or Super Admin access is required.' });
      }
      const categoryFilter = typeof req.query.category === 'string' ? req.query.category : 'all';
      const search = typeof req.query.search === 'string' ? req.query.search.trim().toLowerCase() : '';
      const rawLimit = Number(req.query.limit);
      const limit = Number.isFinite(rawLimit) ? Math.min(200, Math.max(10, Math.floor(rawLimit))) : 100;

      const [logs, staff] = await Promise.all([
        c.adminLogs.find().sort({ timestamp: -1 }).limit(400).toArray(),
        getActiveStaffMembers(c.users),
      ]);
      const staffNames = new Map(staff.map(s => [s.id, s.name || 'Staff member']));

      const classify = (action: string): 'ownership' | 'handover' | 'escalation' | 'approval' | 'sla' | 'offboarding' | 'other' | null => {
        if (action.includes('claim') || action.includes('release') || action.includes('takeover') || action.includes('auto_assigned')) return 'ownership';
        if (action.includes('handover')) return 'handover';
        if (action.includes('escalat')) return 'escalation';
        if (action.includes('approval') || action.includes('break_glass')) return 'approval';
        if (action.includes('sla')) return 'sla';
        if (action.includes('offboard') || action.includes('staff_tier') || action.includes('force_logout') || action.includes('invite') || action.includes('schedule')) return 'offboarding';
        if (action.includes('system_config') || action.includes('toggle_feature') || action.includes('snapshot') || action.includes('webhook') || action.includes('mfa')) return 'other';
        return null;
      };

      const entries = logs
        .map(log => {
          const action = String(log.action ?? '');
          const category = classify(action);
          if (!category) return null;
          const performedBy = String(log.performedBy ?? 'system');
          return {
            id: String(log.id ?? ''),
            action,
            performedBy,
            performedByName: performedBy === 'system' ? 'SLA Automation' : (staffNames.get(performedBy) ?? performedBy),
            timestamp: log.timestamp instanceof Date ? log.timestamp.toISOString() : String(log.timestamp ?? ''),
            category,
            details: (log.details && typeof log.details === 'object') ? log.details : {},
          };
        })
        .filter((e): e is NonNullable<typeof e> => Boolean(e))
        .filter(e => categoryFilter === 'all' || e.category === categoryFilter)
        .filter(e => {
          if (!search) return true;
          return (
            e.action.toLowerCase().includes(search) ||
            (e.performedByName ?? '').toLowerCase().includes(search) ||
            JSON.stringify(e.details).toLowerCase().includes(search)
          );
        })
        .slice(0, limit);

      res.json({ success: true, entries });
    } catch (err: any) {
      res.status(500).json({ success: false, message: err.message });
    }
  });

  // ── 17. System Configuration, Banner, Webhooks & Runtime Health ────────
  const SYSTEM_CONFIG_PATH = path.resolve(process.cwd(), 'data', 'admin_system_config.json');

  interface PlatformSystemConfig {
    maintenanceBanner: {
      enabled: boolean;
      message: string;
      severity: 'info' | 'warning' | 'critical';
      audience: 'all' | 'sellers' | 'staff';
      startsAt?: string;
      endsAt?: string;
    };
    readOnlyMode: boolean;
    alerting: {
      webhookUrl: string;
      alertEmail: string;
      notifyOnSlaBreach: boolean;
      notifyOnBreakGlass: boolean;
      notifyOnApprovalRequest: boolean;
      lastTestAt?: string;
      lastTestStatus?: string;
    };
    security: {
      mfaRequiredRoles: StaffRole[];
      dualControlCriticalFlags: boolean;
      inviteExpiryHours: number;
      ipAllowlistNote: string;
    };
    lastSnapshotAt?: string;
    lastSnapshotBy?: string;
    updatedAt: string;
    updatedBy?: string;
  }

  interface SavedFilterView {
    id: string;
    userId: string;
    module: string;
    name: string;
    params: Record<string, string>;
    createdAt: string;
  }

  interface PersistedAdminState {
    config: PlatformSystemConfig;
    savedViews: SavedFilterView[];
  }

  const DEFAULT_SYSTEM_CONFIG: PlatformSystemConfig = {
    maintenanceBanner: {
      enabled: false,
      message: '',
      severity: 'info',
      audience: 'all',
    },
    readOnlyMode: false,
    alerting: {
      webhookUrl: '',
      alertEmail: '',
      notifyOnSlaBreach: true,
      notifyOnBreakGlass: true,
      notifyOnApprovalRequest: false,
    },
    security: {
      mfaRequiredRoles: ['superadmin', 'compliance', 'it', 'fraud_analyst'],
      dualControlCriticalFlags: true,
      inviteExpiryHours: 72,
      ipAllowlistNote: '',
    },
    updatedAt: new Date().toISOString(),
  };

  let stateCache: PersistedAdminState | null = null;
  const loadAdminState = (): PersistedAdminState => {
    if (stateCache) return stateCache;
    try {
      if (fs.existsSync(SYSTEM_CONFIG_PATH)) {
        const parsed = JSON.parse(fs.readFileSync(SYSTEM_CONFIG_PATH, 'utf8'));
        stateCache = {
          config: {
            ...DEFAULT_SYSTEM_CONFIG,
            ...(parsed?.config ?? {}),
            maintenanceBanner: { ...DEFAULT_SYSTEM_CONFIG.maintenanceBanner, ...(parsed?.config?.maintenanceBanner ?? {}) },
            alerting: { ...DEFAULT_SYSTEM_CONFIG.alerting, ...(parsed?.config?.alerting ?? {}) },
            security: { ...DEFAULT_SYSTEM_CONFIG.security, ...(parsed?.config?.security ?? {}) },
          },
          savedViews: Array.isArray(parsed?.savedViews) ? parsed.savedViews : [],
        };
        return stateCache;
      }
    } catch {
      // Fall back to defaults
    }
    stateCache = { config: { ...DEFAULT_SYSTEM_CONFIG }, savedViews: [] };
    return stateCache;
  };

  const saveAdminState = (next: PersistedAdminState) => {
    stateCache = next;
    try {
      fs.mkdirSync(path.dirname(SYSTEM_CONFIG_PATH), { recursive: true });
      fs.writeFileSync(SYSTEM_CONFIG_PATH, JSON.stringify(next, null, 2), 'utf8');
    } catch (err) {
      console.error('Failed to persist admin system config:', err);
    }
  };

  const maskWebhookUrl = (url: string): string => {
    if (!url) return '';
    try {
      const parsed = new URL(url);
      return `${parsed.protocol}//${parsed.host}/•••`;
    } catch {
      return 'configured';
    }
  };

  const isValidWebhookUrl = (value: string): boolean => {
    if (!value) return true;
    try {
      const parsed = new URL(value);
      return parsed.protocol === 'https:';
    } catch {
      return false;
    }
  };

  app.get('/api/public/banner', (_req, res) => {
    const { maintenanceBanner, readOnlyMode } = loadAdminState().config;
    const nowMs = Date.now();
    const startsOk = !maintenanceBanner.startsAt || Date.parse(maintenanceBanner.startsAt) <= nowMs;
    const endsOk = !maintenanceBanner.endsAt || Date.parse(maintenanceBanner.endsAt) >= nowMs;
    const active = Boolean(maintenanceBanner.enabled && maintenanceBanner.message.trim() && startsOk && endsOk);
    res.json({
      success: true,
      banner: active ? {
        message: maintenanceBanner.message,
        severity: maintenanceBanner.severity,
        audience: maintenanceBanner.audience,
        readOnlyMode,
      } : null,
    });
  });

  app.get('/api/admin/system/config', adminMiddleware, requirePermission('system:flags'), async (req: any, res) => {
    const { config } = loadAdminState();
    const isSuper = req.staffRole === 'superadmin';
    res.json({
      success: true,
      config: {
        ...config,
        alerting: {
          ...config.alerting,
          webhookUrl: isSuper ? config.alerting.webhookUrl : maskWebhookUrl(config.alerting.webhookUrl),
          webhookConfigured: Boolean(config.alerting.webhookUrl),
        },
      },
    });
  });

  app.patch('/api/admin/system/config', adminMiddleware, requirePermission('system:flags'), async (req: any, res) => {
    try {
      const state = loadAdminState();
      const prev = state.config;
      const body = req.body ?? {};
      const next: PlatformSystemConfig = {
        ...prev,
        maintenanceBanner: { ...prev.maintenanceBanner },
        alerting: { ...prev.alerting },
        security: { ...prev.security },
        updatedAt: new Date().toISOString(),
        updatedBy: requestActorId(req),
      };

      if (body.maintenanceBanner && typeof body.maintenanceBanner === 'object') {
        const mb = body.maintenanceBanner;
        if (typeof mb.enabled === 'boolean') next.maintenanceBanner.enabled = mb.enabled;
        if (typeof mb.message === 'string') next.maintenanceBanner.message = mb.message.trim().slice(0, 400);
        if (['info', 'warning', 'critical'].includes(mb.severity)) next.maintenanceBanner.severity = mb.severity;
        if (['all', 'sellers', 'staff'].includes(mb.audience)) next.maintenanceBanner.audience = mb.audience;
        if (mb.startsAt === '' || mb.startsAt === null) delete next.maintenanceBanner.startsAt;
        else if (typeof mb.startsAt === 'string' && !Number.isNaN(Date.parse(mb.startsAt))) next.maintenanceBanner.startsAt = mb.startsAt;
        if (mb.endsAt === '' || mb.endsAt === null) delete next.maintenanceBanner.endsAt;
        else if (typeof mb.endsAt === 'string' && !Number.isNaN(Date.parse(mb.endsAt))) next.maintenanceBanner.endsAt = mb.endsAt;
      }

      if (typeof body.readOnlyMode === 'boolean') next.readOnlyMode = body.readOnlyMode;

      if (body.alerting && typeof body.alerting === 'object') {
        const al = body.alerting;
        if (typeof al.webhookUrl === 'string' && req.staffRole === 'superadmin') {
          const trimmed = al.webhookUrl.trim();
          if (!isValidWebhookUrl(trimmed)) {
            return res.status(400).json({ success: false, message: 'Alert webhook URL must be a valid https:// URL.' });
          }
          next.alerting.webhookUrl = trimmed;
        }
        if (typeof al.alertEmail === 'string') next.alerting.alertEmail = al.alertEmail.trim().slice(0, 160);
        if (typeof al.notifyOnSlaBreach === 'boolean') next.alerting.notifyOnSlaBreach = al.notifyOnSlaBreach;
        if (typeof al.notifyOnBreakGlass === 'boolean') next.alerting.notifyOnBreakGlass = al.notifyOnBreakGlass;
        if (typeof al.notifyOnApprovalRequest === 'boolean') next.alerting.notifyOnApprovalRequest = al.notifyOnApprovalRequest;
      }

      if (body.security && typeof body.security === 'object' && req.staffRole === 'superadmin') {
        const sec = body.security;
        if (Array.isArray(sec.mfaRequiredRoles)) {
          next.security.mfaRequiredRoles = sec.mfaRequiredRoles.filter((r: unknown): r is StaffRole =>
            typeof r === 'string' && (STAFF_ROLES as readonly string[]).includes(r),
          );
        }
        if (typeof sec.dualControlCriticalFlags === 'boolean') next.security.dualControlCriticalFlags = sec.dualControlCriticalFlags;
        if (typeof sec.inviteExpiryHours === 'number' && Number.isFinite(sec.inviteExpiryHours)) {
          next.security.inviteExpiryHours = Math.min(336, Math.max(12, Math.floor(sec.inviteExpiryHours)));
        }
        if (typeof sec.ipAllowlistNote === 'string') next.security.ipAllowlistNote = sec.ipAllowlistNote.trim().slice(0, 500);
      }

      const diff = buildAuditDiff(
        {
          readOnlyMode: prev.readOnlyMode,
          bannerEnabled: prev.maintenanceBanner.enabled,
          bannerSeverity: prev.maintenanceBanner.severity,
          bannerAudience: prev.maintenanceBanner.audience,
          bannerMessage: prev.maintenanceBanner.message,
          notifyOnSlaBreach: prev.alerting.notifyOnSlaBreach,
          notifyOnBreakGlass: prev.alerting.notifyOnBreakGlass,
          notifyOnApprovalRequest: prev.alerting.notifyOnApprovalRequest,
          webhookConfigured: Boolean(prev.alerting.webhookUrl),
          mfaRequiredRoles: prev.security.mfaRequiredRoles,
          dualControlCriticalFlags: prev.security.dualControlCriticalFlags,
          inviteExpiryHours: prev.security.inviteExpiryHours,
        },
        {
          readOnlyMode: next.readOnlyMode,
          bannerEnabled: next.maintenanceBanner.enabled,
          bannerSeverity: next.maintenanceBanner.severity,
          bannerAudience: next.maintenanceBanner.audience,
          bannerMessage: next.maintenanceBanner.message,
          notifyOnSlaBreach: next.alerting.notifyOnSlaBreach,
          notifyOnBreakGlass: next.alerting.notifyOnBreakGlass,
          notifyOnApprovalRequest: next.alerting.notifyOnApprovalRequest,
          webhookConfigured: Boolean(next.alerting.webhookUrl),
          mfaRequiredRoles: next.security.mfaRequiredRoles,
          dualControlCriticalFlags: next.security.dualControlCriticalFlags,
          inviteExpiryHours: next.security.inviteExpiryHours,
        },
      );

      saveAdminState({ ...state, config: next });
      await c.adminLogs.insertOne({
        id: uid(),
        action: 'update_system_config',
        performedBy: requestActorId(req),
        timestamp: new Date(),
        details: { diff },
      });
      emitAdminEvent?.('system', 'config_updated');

      res.json({
        success: true,
        message: 'System configuration updated.',
        config: {
          ...next,
          alerting: {
            ...next.alerting,
            webhookUrl: req.staffRole === 'superadmin' ? next.alerting.webhookUrl : maskWebhookUrl(next.alerting.webhookUrl),
            webhookConfigured: Boolean(next.alerting.webhookUrl),
          },
        },
      });
    } catch (err: any) {
      res.status(500).json({ success: false, message: err.message });
    }
  });

  app.post('/api/admin/system/test-webhook', adminMiddleware, requirePermission('system:flags'), async (req: any, res) => {
    try {
      const state = loadAdminState();
      const url = state.config.alerting.webhookUrl;
      const nowIso = new Date().toISOString();
      let statusLabel = 'Dry-run OK (no webhook URL configured)';
      if (url && isValidWebhookUrl(url)) {
        try {
          const response = await fetch(url, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              event: 'buzzer.admin.test_alert',
              sentAt: nowIso,
              actorId: requestActorId(req),
              message: 'Test alert from Buzzer Operations system configuration.',
            }),
            signal: AbortSignal.timeout(5000),
          });
          statusLabel = response.ok ? `Delivered (${response.status})` : `Failed (${response.status})`;
        } catch {
          statusLabel = 'Delivery failed (endpoint unreachable or timed out)';
        }
      }
      const next = {
        ...state,
        config: {
          ...state.config,
          alerting: { ...state.config.alerting, lastTestAt: nowIso, lastTestStatus: statusLabel },
        },
      };
      saveAdminState(next);
      await c.adminLogs.insertOne({
        id: uid(),
        action: 'test_alert_webhook',
        performedBy: requestActorId(req),
        timestamp: new Date(),
        details: { status: statusLabel, configured: Boolean(url) },
      });
      res.json({ success: true, status: statusLabel, lastTestAt: nowIso });
    } catch (err: any) {
      res.status(500).json({ success: false, message: err.message });
    }
  });

  app.get('/api/admin/system/runtime', adminMiddleware, requirePermission('system:health'), async (_req: any, res) => {
    try {
      const [
        staffList,
        ticketList,
        disputeList,
        listingList,
        reportList,
        auditLogs,
      ] = await Promise.all([
        getActiveStaffMembers(c.users),
        c.supportTickets.find().toArray(),
        c.disputes.find().toArray(),
        c.listings.find().toArray(),
        c.listingReports.find().toArray(),
        c.adminLogs.find().sort({ timestamp: -1 }).limit(100).toArray(),
      ]);
      const state = loadAdminState();
      const mem = process.memoryUsage();
      const lastSlaSweep = auditLogs.find(l => String(l.action ?? '').includes('sla_sweep'));
      const onLeaveCount = staffList.filter(s => isStaffOnLeave(s)).length;

      res.json({
        success: true,
        runtime: {
          nodeVersion: process.version,
          uptimeSeconds: Math.floor(process.uptime()),
          memoryRssMb: Math.round(mem.rss / (1024 * 1024)),
          memoryHeapUsedMb: Math.round(mem.heapUsed / (1024 * 1024)),
          databaseMode: process.env.SUPABASE_URL ? 'supabase' : 'local_json',
          counts: {
            staffActive: staffList.length,
            staffOnLeave: onLeaveCount,
            staffMfaEnrolled: staffList.filter(s => Boolean(s.mfaEnrolled)).length,
            ticketsTotal: ticketList.length,
            disputesTotal: disputeList.length,
            listingsTotal: listingList.length,
            reportsTotal: reportList.length,
          },
          lastSlaSweepAt: lastSlaSweep
            ? (lastSlaSweep.timestamp instanceof Date ? lastSlaSweep.timestamp.toISOString() : String(lastSlaSweep.timestamp))
            : null,
          lastSnapshotAt: state.config.lastSnapshotAt ?? null,
          lastSnapshotBy: state.config.lastSnapshotBy ?? null,
          checkedAt: new Date().toISOString(),
        },
      });
    } catch (err: any) {
      res.status(500).json({ success: false, message: err.message });
    }
  });

  app.post('/api/admin/system/snapshot', adminMiddleware, requirePermission('system:flags'), async (req: any, res) => {
    try {
      if (req.staffRole !== 'superadmin' && req.staffRole !== 'it') {
        return res.status(403).json({ success: false, message: 'Only Super Admin or IT can trigger a runtime snapshot.' });
      }
      const [staffList, tickets, disputes, listings, logs] = await Promise.all([
        getActiveStaffMembers(c.users),
        c.supportTickets.find().toArray(),
        c.disputes.find().toArray(),
        c.listings.find().toArray(),
        c.adminLogs.find().sort({ timestamp: -1 }).limit(200).toArray(),
      ]);
      const nowIso = new Date().toISOString();
      const state = loadAdminState();
      const next = {
        ...state,
        config: {
          ...state.config,
          lastSnapshotAt: nowIso,
          lastSnapshotBy: requestActorId(req),
        },
      };
      saveAdminState(next);
      const snapshot = {
        generatedAt: nowIso,
        generatedBy: requestActorId(req),
        summary: {
          staffCount: staffList.length,
          ticketCount: tickets.length,
          disputeCount: disputes.length,
          listingCount: listings.length,
          recentAuditCount: logs.length,
        },
        systemConfig: {
          readOnlyMode: state.config.readOnlyMode,
          maintenanceBanner: state.config.maintenanceBanner,
          security: state.config.security,
        },
      };
      await c.adminLogs.insertOne({
        id: uid(),
        action: 'create_system_snapshot',
        performedBy: requestActorId(req),
        timestamp: new Date(),
        details: snapshot.summary,
      });
      res.json({ success: true, snapshot, message: 'Operational snapshot recorded.' });
    } catch (err: any) {
      res.status(500).json({ success: false, message: err.message });
    }
  });

  // ── 18. Staff Schedule, Leave Delegation, MFA Status, Invites & Sessions ─
  app.patch('/api/admin/staff/:userId/schedule', adminMiddleware, requirePermission('staff:manage'), async (req: any, res) => {
    try {
      const target = await c.users.findOne({ id: req.params.userId });
      if (!target) return res.status(404).json({ success: false, message: 'Staff member not found.' });

      const before = {
        leaveStart: target.leaveStart ?? null,
        leaveEnd: target.leaveEnd ?? null,
        backupStaffId: target.backupStaffId ?? null,
        shiftNote: target.shiftNote ?? null,
        mfaEnrolled: Boolean(target.mfaEnrolled),
      };
      const updates: Record<string, unknown> = {};
      if (req.body.leaveStart === '' || req.body.leaveStart === null) updates.leaveStart = undefined;
      else if (typeof req.body.leaveStart === 'string' && !Number.isNaN(Date.parse(req.body.leaveStart))) updates.leaveStart = req.body.leaveStart;

      if (req.body.leaveEnd === '' || req.body.leaveEnd === null) updates.leaveEnd = undefined;
      else if (typeof req.body.leaveEnd === 'string' && !Number.isNaN(Date.parse(req.body.leaveEnd))) updates.leaveEnd = req.body.leaveEnd;

      if (req.body.backupStaffId === '' || req.body.backupStaffId === null) updates.backupStaffId = undefined;
      else if (typeof req.body.backupStaffId === 'string' && req.body.backupStaffId !== target.id) updates.backupStaffId = req.body.backupStaffId;

      if (typeof req.body.shiftNote === 'string') updates.shiftNote = req.body.shiftNote.trim().slice(0, 200);
      if (typeof req.body.mfaEnrolled === 'boolean') updates.mfaEnrolled = req.body.mfaEnrolled;

      await c.users.updateOne({ id: target.id }, { $set: updates });
      const after = {
        leaveStart: 'leaveStart' in updates ? (updates.leaveStart ?? null) : before.leaveStart,
        leaveEnd: 'leaveEnd' in updates ? (updates.leaveEnd ?? null) : before.leaveEnd,
        backupStaffId: 'backupStaffId' in updates ? (updates.backupStaffId ?? null) : before.backupStaffId,
        shiftNote: 'shiftNote' in updates ? (updates.shiftNote ?? null) : before.shiftNote,
        mfaEnrolled: 'mfaEnrolled' in updates ? Boolean(updates.mfaEnrolled) : before.mfaEnrolled,
      };
      await c.adminLogs.insertOne({
        id: uid(),
        action: 'update_staff_schedule_mfa',
        performedBy: requestActorId(req),
        timestamp: new Date(),
        details: { targetUserId: target.id, diff: buildAuditDiff(before, after) },
      });
      res.json({ success: true, message: 'Staff schedule & security updated.' });
    } catch (err: any) {
      res.status(500).json({ success: false, message: err.message });
    }
  });

  app.post('/api/admin/staff/:userId/resend-invite', adminMiddleware, requirePermission('staff:manage'), async (req: any, res) => {
    try {
      const target = await c.users.findOne({ id: req.params.userId });
      if (!target) return res.status(404).json({ success: false, message: 'Staff member not found.' });
      if (!target.staffSetupPending) {
        return res.status(409).json({ success: false, message: 'This staff account has already completed setup.' });
      }
      const { inviteExpiryHours } = loadAdminState().config.security;
      const now = new Date();
      const expiresAt = new Date(now.getTime() + inviteExpiryHours * 3_600_000);
      await c.users.updateOne(
        { id: target.id },
        { $set: { inviteSentAt: now.toISOString(), inviteExpiresAt: expiresAt.toISOString() } },
      );
      await c.adminLogs.insertOne({
        id: uid(),
        action: 'resend_staff_invite',
        performedBy: requestActorId(req),
        timestamp: now,
        details: { targetUserId: target.id, inviteExpiresAt: expiresAt.toISOString() },
      });
      res.json({
        success: true,
        inviteSentAt: now.toISOString(),
        inviteExpiresAt: expiresAt.toISOString(),
        message: `Invite window refreshed (expires in ${inviteExpiryHours}h).`,
      });
    } catch (err: any) {
      res.status(500).json({ success: false, message: err.message });
    }
  });

  app.post('/api/admin/staff/:userId/cancel-invite', adminMiddleware, requirePermission('staff:manage'), async (req: any, res) => {
    try {
      const target = await c.users.findOne({ id: req.params.userId });
      if (!target) return res.status(404).json({ success: false, message: 'Staff member not found.' });
      if (!target.staffSetupPending) {
        return res.status(409).json({ success: false, message: 'Only pending invites can be cancelled. Use Revoke for active staff.' });
      }
      const nowIso = new Date().toISOString();
      await c.users.updateOne(
        { id: target.id },
        {
          $set: {
            role: 'user',
            staffRole: undefined,
            staffSetupPending: false,
            inviteExpiresAt: undefined,
            sessionsRevokedAt: nowIso,
          },
        },
      );
      await c.adminLogs.insertOne({
        id: uid(),
        action: 'cancel_staff_invite',
        performedBy: requestActorId(req),
        timestamp: new Date(),
        details: { targetUserId: target.id, email: target.email },
      });
      res.json({ success: true, message: 'Pending staff invite cancelled.' });
    } catch (err: any) {
      res.status(500).json({ success: false, message: err.message });
    }
  });

  app.get('/api/admin/staff/:userId/sessions', adminMiddleware, requirePermission('staff:read'), async (req: any, res) => {
    try {
      const target = await c.users.findOne({ id: req.params.userId });
      if (!target) return res.status(404).json({ success: false, message: 'Staff member not found.' });
      const recentLogs = await c.adminLogs.find().sort({ timestamp: -1 }).limit(200).toArray();
      const targetActions = recentLogs
        .filter(l => String(l.performedBy) === target.id)
        .slice(0, 8)
        .map(l => ({
          id: String(l.id ?? ''),
          action: String(l.action ?? ''),
          timestamp: l.timestamp instanceof Date ? l.timestamp.toISOString() : String(l.timestamp ?? ''),
        }));
      res.json({
        success: true,
        sessionInfo: {
          userId: target.id,
          name: target.name || 'Staff member',
          staffRole: target.staffRole,
          mfaEnrolled: Boolean(target.mfaEnrolled),
          sessionsRevokedAt: target.sessionsRevokedAt ?? null,
          lastSeenAt: target.lastSeenAt ?? null,
          availabilityStatus: target.availabilityStatus ?? 'online',
          recentActivity: targetActions,
        },
      });
    } catch (err: any) {
      res.status(500).json({ success: false, message: err.message });
    }
  });

  // ── 19. Per-Staff Saved Filter Views ───────────────────────────────────
  app.get('/api/admin/collab/saved-views', adminMiddleware, requirePermission('overview:read'), (req: any, res) => {
    const actorId = requestActorId(req);
    const moduleFilter = typeof req.query.module === 'string' ? req.query.module : '';
    const views = loadAdminState().savedViews.filter(
      v => v.userId === actorId && (!moduleFilter || v.module === moduleFilter),
    );
    res.json({ success: true, views });
  });

  app.post('/api/admin/collab/saved-views', adminMiddleware, requirePermission('overview:read'), (req: any, res) => {
    const actorId = requestActorId(req);
    const moduleName = typeof req.body?.module === 'string' ? req.body.module.trim().slice(0, 40) : '';
    const name = typeof req.body?.name === 'string' ? req.body.name.trim().slice(0, 60) : '';
    const rawParams = req.body?.params && typeof req.body.params === 'object' ? req.body.params : {};
    if (!moduleName || !name) {
      return res.status(400).json({ success: false, message: 'Module and view name are required.' });
    }
    const params: Record<string, string> = {};
    for (const [k, v] of Object.entries(rawParams)) {
      if (typeof v === 'string' && v.trim()) params[k.slice(0, 40)] = v.trim().slice(0, 200);
    }
    const state = loadAdminState();
    const view: SavedFilterView = {
      id: uid(),
      userId: actorId,
      module: moduleName,
      name,
      params,
      createdAt: new Date().toISOString(),
    };
    const nextViews = [...state.savedViews.filter(v => !(v.userId === actorId && v.module === moduleName && v.name === name)), view];
    saveAdminState({ ...state, savedViews: nextViews.slice(-200) });
    res.json({ success: true, view });
  });

  app.delete('/api/admin/collab/saved-views/:id', adminMiddleware, requirePermission('overview:read'), (req: any, res) => {
    const actorId = requestActorId(req);
    const state = loadAdminState();
    const target = state.savedViews.find(v => v.id === req.params.id);
    if (!target || target.userId !== actorId) {
      return res.status(404).json({ success: false, message: 'Saved view not found.' });
    }
    saveAdminState({ ...state, savedViews: state.savedViews.filter(v => v.id !== req.params.id) });
    res.json({ success: true });
  });
}

