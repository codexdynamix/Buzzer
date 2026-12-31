import {
  hasAdminPermission,
  type AdminPermission,
  type StaffRole,
} from './registropolis-main/src/config/adminAccess';

export type StaffTier = 1 | 2 | 3;
export type StaffAvailability = 'online' | 'busy' | 'away' | 'off_shift';
export type CaseEntityType = 'ticket' | 'dispute' | 'listing' | 'report' | 'verification' | 'gdpr';
export type TicketPriority = 'low' | 'medium' | 'high' | 'urgent';

export type DepartmentId =
  | 'executive'
  | 'operations'
  | 'trust_safety'
  | 'customer_experience'
  | 'it'
  | 'catalog'
  | 'marketing'
  | 'compliance';

export interface DepartmentDefinition {
  id: DepartmentId;
  label: string;
  roles: readonly StaffRole[];
  defaultEscalationRole: StaffRole;
  defaultEscalationDepartment: DepartmentId;
  description: string;
}

export const DEPARTMENTS: readonly DepartmentDefinition[] = [
  {
    id: 'executive',
    label: 'Executive & Governance',
    roles: ['superadmin'],
    defaultEscalationRole: 'superadmin',
    defaultEscalationDepartment: 'executive',
    description: 'Platform-wide authority, break-glass overrides, and staff governance.',
  },
  {
    id: 'customer_experience',
    label: 'Customer Experience',
    roles: ['support'],
    defaultEscalationRole: 'operations',
    defaultEscalationDepartment: 'operations',
    description: 'Help desk tickets, customer care, and dispute intake.',
  },
  {
    id: 'operations',
    label: 'Platform Operations & Partnerships',
    roles: ['operations'],
    defaultEscalationRole: 'superadmin',
    defaultEscalationDepartment: 'executive',
    description: 'Merchant relationships, order fulfillment oversight, and operational CRM.',
  },
  {
    id: 'trust_safety',
    label: 'Trust & Safety',
    roles: ['moderator', 'fraud_analyst'],
    defaultEscalationRole: 'compliance',
    defaultEscalationDepartment: 'compliance',
    description: 'Listing/UGC moderation, reports, verification, fraud rules, and restrictions.',
  },
  {
    id: 'catalog',
    label: 'Catalog & Editorial',
    roles: ['catalog_manager'],
    defaultEscalationRole: 'operations',
    defaultEscalationDepartment: 'operations',
    description: 'Category schemas, prohibited keywords, and editorial CMS.',
  },
  {
    id: 'marketing',
    label: 'Growth & Marketing',
    roles: ['marketing'],
    defaultEscalationRole: 'operations',
    defaultEscalationDepartment: 'operations',
    description: 'Campaign placements, promotions, and consent-based outreach.',
  },
  {
    id: 'compliance',
    label: 'Legal & Compliance',
    roles: ['compliance'],
    defaultEscalationRole: 'superadmin',
    defaultEscalationDepartment: 'executive',
    description: 'GDPR exports/erasures, legal policies, and four-eyes governance.',
  },
  {
    id: 'it',
    label: 'IT Department',
    roles: ['it'],
    defaultEscalationRole: 'superadmin',
    defaultEscalationDepartment: 'executive',
    description: 'System health, feature flags, and technical audit logs.',
  },
] as const;

export const DEFAULT_TIER_BY_ROLE: Record<StaffRole, StaffTier> = {
  superadmin: 3,
  compliance: 2,
  operations: 2,
  fraud_analyst: 2,
  moderator: 1,
  support: 1,
  catalog_manager: 1,
  marketing: 1,
  it: 1,
};

export function getDepartmentForRole(role: string | undefined): DepartmentDefinition {
  const found = DEPARTMENTS.find(dept => dept.roles.includes(role as StaffRole));
  return found ?? DEPARTMENTS[1];
}

export function getDepartmentById(id: string | undefined): DepartmentDefinition | undefined {
  return DEPARTMENTS.find(dept => dept.id === id);
}

export function getEffectiveStaffTier(role: string | undefined, explicitTier?: number | null): StaffTier {
  if (role === 'superadmin') return 3;
  if (explicitTier === 1 || explicitTier === 2 || explicitTier === 3) return explicitTier;
  return DEFAULT_TIER_BY_ROLE[role as StaffRole] ?? 1;
}

export function getTierLabel(tier: StaffTier): string {
  if (tier === 3) return 'Tier 3 · Director';
  if (tier === 2) return 'Tier 2 · Lead';
  return 'Tier 1 · Specialist';
}

export function canTakeOverCase(params: {
  actorId: string;
  actorRole: string | undefined;
  actorTier: StaffTier;
  ownerId?: string;
  ownerRole?: string;
  ownerTier?: StaffTier;
}): boolean {
  if (!params.actorId || !params.ownerId) return false;
  if (params.actorId === params.ownerId) return false;
  if (params.actorRole === 'superadmin') return true;
  if (params.actorTier >= 3 && (params.ownerTier === undefined || params.actorTier > params.ownerTier)) {
    return true;
  }
  if (params.actorTier < 2) return false;
  const actorDept = getDepartmentForRole(params.actorRole).id;
  const ownerDept = getDepartmentForRole(params.ownerRole).id;
  // Tier 2 department leads can only take over cases inside their own department
  return actorDept === ownerDept;
}

export function buildAuditDiff(
  before: Record<string, unknown>,
  after: Record<string, unknown>,
): Array<{ field: string; before: unknown; after: unknown }> {
  const keys = Array.from(new Set([...Object.keys(before), ...Object.keys(after)]));
  const diff: Array<{ field: string; before: unknown; after: unknown }> = [];
  for (const key of keys) {
    const prev = before[key];
    const next = after[key];
    if (JSON.stringify(prev) !== JSON.stringify(next)) {
      diff.push({ field: key, before: prev ?? null, after: next ?? null });
    }
  }
  return diff;
}

export function isStaffOnLeave(
  member: { leaveStart?: string; leaveEnd?: string; availabilityStatus?: string },
  now: Date = new Date(),
): boolean {
  if (!member.leaveStart && !member.leaveEnd) return false;
  const t = now.getTime();
  const start = member.leaveStart ? Date.parse(member.leaveStart) : -Infinity;
  const end = member.leaveEnd ? Date.parse(member.leaveEnd) : Infinity;
  if (Number.isNaN(start) || Number.isNaN(end)) return false;
  return t >= start && t <= end;
}

export function canPubliclyActOnOwnedCase(params: {
  actorId: string;
  actorRole: string | undefined;
  ownerId?: string;
  allowSuperadminBypass?: boolean;
}): { allowed: boolean; reason?: string } {
  if (!params.ownerId) return { allowed: true };
  if (params.ownerId === params.actorId) return { allowed: true };
  if (params.allowSuperadminBypass && params.actorRole === 'superadmin') return { allowed: true };
  return {
    allowed: false,
    reason: 'This item is actively owned by another staff member. Add an internal note, request a handover, or use Manager Take Over with a reason.',
  };
}

export function hasOptimisticConflict(expectedUpdatedAt: unknown, actualUpdatedAt: unknown): boolean {
  if (typeof expectedUpdatedAt !== 'string' || !expectedUpdatedAt.trim()) return false;
  if (!actualUpdatedAt) return false;
  const expectedMs = Date.parse(expectedUpdatedAt);
  const actualMs = Date.parse(String(actualUpdatedAt));
  if (!Number.isFinite(expectedMs) || !Number.isFinite(actualMs)) return false;
  return actualMs > expectedMs;
}

export interface SlaTargets {
  firstResponseHours: number;
  resolutionHours: number;
  atRiskPercent: number;
}

export const SLA_TARGETS_BY_PRIORITY: Record<TicketPriority, SlaTargets> = {
  urgent: { firstResponseHours: 1, resolutionHours: 4, atRiskPercent: 70 },
  high: { firstResponseHours: 4, resolutionHours: 24, atRiskPercent: 75 },
  medium: { firstResponseHours: 12, resolutionHours: 48, atRiskPercent: 75 },
  low: { firstResponseHours: 24, resolutionHours: 72, atRiskPercent: 80 },
};

export type SlaState = 'ok' | 'at_risk' | 'breached' | 'paused' | 'met';

export interface SlaEvaluation {
  state: SlaState;
  priority: TicketPriority;
  ageHours: number;
  firstResponseHoursTarget: number;
  resolutionHoursTarget: number;
  firstResponseDueAt: string;
  resolutionDueAt: string;
  percentElapsed: number;
  label: string;
}

export function evaluateTicketSla(input: {
  createdAt: Date | string;
  priority?: string;
  status: string;
  firstResponseAt?: Date | string;
  nowMs?: number;
}): SlaEvaluation {
  const priority: TicketPriority =
    input.priority === 'urgent' || input.priority === 'high' || input.priority === 'low'
      ? input.priority
      : 'medium';
  const targets = SLA_TARGETS_BY_PRIORITY[priority];
  const createdMs = Date.parse(String(input.createdAt));
  const nowMs = input.nowMs ?? Date.now();
  const safeCreatedMs = Number.isFinite(createdMs) ? createdMs : nowMs;
  const ageHours = Math.max(0, (nowMs - safeCreatedMs) / 3_600_000);
  const firstResponseDueAt = new Date(safeCreatedMs + targets.firstResponseHours * 3_600_000).toISOString();
  const resolutionDueAt = new Date(safeCreatedMs + targets.resolutionHours * 3_600_000).toISOString();

  if (input.status === 'resolved' || input.status === 'closed') {
    return {
      state: 'met',
      priority,
      ageHours,
      firstResponseHoursTarget: targets.firstResponseHours,
      resolutionHoursTarget: targets.resolutionHours,
      firstResponseDueAt,
      resolutionDueAt,
      percentElapsed: 100,
      label: 'Closed',
    };
  }

  if (input.status === 'waiting_user') {
    return {
      state: 'paused',
      priority,
      ageHours,
      firstResponseHoursTarget: targets.firstResponseHours,
      resolutionHoursTarget: targets.resolutionHours,
      firstResponseDueAt,
      resolutionDueAt,
      percentElapsed: Math.min(100, Math.round((ageHours / targets.resolutionHours) * 100)),
      label: 'SLA paused (waiting on user)',
    };
  }

  const awaitingFirstResponse = !input.firstResponseAt;
  const activeTargetHours = awaitingFirstResponse ? targets.firstResponseHours : targets.resolutionHours;
  const percentElapsed = Math.round((ageHours / activeTargetHours) * 100);

  let state: SlaState = 'ok';
  if (ageHours >= activeTargetHours) state = 'breached';
  else if (percentElapsed >= targets.atRiskPercent) state = 'at_risk';

  const formatAge = (h: number) => (h >= 48 ? `${Math.floor(h / 24)}d` : `${Math.max(1, Math.floor(h))}h`);
  const phase = awaitingFirstResponse ? '1st reply' : 'resolve';
  const label = state === 'breached'
    ? `${formatAge(ageHours)} · SLA breach (${phase} ${activeTargetHours}h)`
    : state === 'at_risk'
      ? `${formatAge(ageHours)} · At risk (${phase} ${activeTargetHours}h)`
      : `${formatAge(ageHours)} · Target ${activeTargetHours}h`;

  return {
    state,
    priority,
    ageHours,
    firstResponseHoursTarget: targets.firstResponseHours,
    resolutionHoursTarget: targets.resolutionHours,
    firstResponseDueAt,
    resolutionDueAt,
    percentElapsed: Math.min(100, percentElapsed),
    label,
  };
}

export const APPROVAL_ACTION_REQUESTER_ROLES: Record<string, readonly StaffRole[]> = {
  permanent_ban: ['superadmin', 'moderator', 'fraud_analyst', 'compliance'],
  bulk_delete_listings: ['superadmin', 'moderator', 'fraud_analyst', 'catalog_manager'],
  mass_outreach: ['superadmin', 'marketing', 'operations'],
  gdpr_erasure: ['superadmin', 'compliance', 'support'],
  legal_policy_publish: ['superadmin', 'compliance', 'catalog_manager', 'marketing'],
};

export function canRequestApprovalAction(role: string | undefined, actionType: string): boolean {
  const allowed = APPROVAL_ACTION_REQUESTER_ROLES[actionType];
  if (!allowed || !role) return false;
  return allowed.includes(role as StaffRole);
}

export function evaluateApprovalDecision(params: {
  actionType: string;
  requestedBy: string;
  actorId: string;
  actorRole: string | undefined;
  breakGlass?: boolean;
  note?: string;
}): { allowed: boolean; isBreakGlass: boolean; error?: string; status?: number } {
  if (params.requestedBy !== params.actorId) {
    return { allowed: true, isBreakGlass: false };
  }
  if (params.actorRole !== 'superadmin') {
    return {
      allowed: false,
      isBreakGlass: false,
      status: 403,
      error: 'Four-eyes policy forbids approving your own request.',
    };
  }
  const cleanNote = typeof params.note === 'string' ? params.note.trim() : '';
  if (!params.breakGlass || cleanNote.length < 20) {
    return {
      allowed: false,
      isBreakGlass: false,
      status: 409,
      error: 'Self-approval is blocked by default. Have another reviewer decide, or enable break-glass override with a 20+ character justification.',
    };
  }
  return { allowed: true, isBreakGlass: true };
}

export function canPublishLegalPolicy(role: string | undefined): boolean {
  return role === 'superadmin' || role === 'compliance';
}

export function getSuggestedDepartmentForCategory(category: string | undefined): DepartmentId {
  switch (category) {
    case 'technical':
      return 'it';
    case 'report':
      return 'trust_safety';
    case 'billing':
      return 'operations';
    case 'complaint':
      return 'customer_experience';
    case 'feature_request':
      return 'catalog';
    default:
      return 'customer_experience';
  }
}

export function getEscalationTargets(entityType: CaseEntityType): Array<{
  department: DepartmentId;
  minTier: StaffTier;
  label: string;
}> {
  const base: Array<{ department: DepartmentId; minTier: StaffTier; label: string }> = [
    { department: 'trust_safety', minTier: 2, label: 'Trust & Safety Lead / Fraud Analyst' },
    { department: 'operations', minTier: 2, label: 'Operations Lead' },
    { department: 'compliance', minTier: 2, label: 'Compliance / DPO' },
    { department: 'it', minTier: 1, label: 'IT Department (Technical)' },
    { department: 'executive', minTier: 3, label: 'Super Admin / Director' },
  ];
  if (entityType === 'listing' || entityType === 'report' || entityType === 'verification') {
    return [base[0], base[2], base[4], base[1]];
  }
  if (entityType === 'gdpr') {
    return [base[2], base[4]];
  }
  return base;
}

export function extractMentionTokens(content: string): string[] {
  const matches = content.match(/@([a-zA-Z0-9._-]{2,40})/g) ?? [];
  return [...new Set(matches.map(m => m.slice(1).toLowerCase()))];
}

export interface SafeColleagueCard {
  id: string;
  name: string;
  staffRole: StaffRole;
  staffTier: StaffTier;
  department: DepartmentId;
  departmentLabel: string;
  staffTitle?: string;
  availability: StaffAvailability;
  openWorkload?: number;
}

export function sanitizeColleagueCard(user: {
  id: string;
  name?: string;
  staffRole?: string;
  staffTier?: number;
  staffTitle?: string;
  availabilityStatus?: string;
}, openWorkload?: number): SafeColleagueCard {
  const staffRole = (user.staffRole ?? 'moderator') as StaffRole;
  const dept = getDepartmentForRole(staffRole);
  const avail = user.availabilityStatus;
  const availability: StaffAvailability =
    avail === 'busy' || avail === 'away' || avail === 'off_shift' ? avail : 'online';
  return {
    id: user.id,
    name: user.name || 'Staff member',
    staffRole,
    staffTier: getEffectiveStaffTier(staffRole, user.staffTier),
    department: dept.id,
    departmentLabel: dept.label,
    ...(user.staffTitle ? { staffTitle: user.staffTitle } : {}),
    availability,
    ...(openWorkload !== undefined ? { openWorkload } : {}),
  };
}

export const CASE_ENTITY_PERMISSIONS: Record<CaseEntityType, readonly AdminPermission[]> = {
  ticket: ['support:reply', 'support:escalate'],
  dispute: ['orders:manage'],
  listing: ['listings:review'],
  report: ['listings:review'],
  verification: ['verification:review'],
  gdpr: ['compliance:manage'],
};

export const SUBJECT_360_PERMISSIONS: readonly AdminPermission[] = [
  'users:crm',
  'support:reply',
  'orders:manage',
  'listings:review',
  'compliance:manage',
  'verification:review',
  'risk:manage',
];

export function canAccessCaseEntity(
  role: string | undefined,
  entityType: CaseEntityType,
  options?: {
    isOwner?: boolean;
    hasTargetedHandover?: boolean;
    isEscalatedToScope?: boolean;
  },
): boolean {
  if (!role) return false;
  if (role === 'superadmin') return true;
  if (options?.isOwner || options?.hasTargetedHandover || options?.isEscalatedToScope) {
    return true;
  }
  const required = CASE_ENTITY_PERMISSIONS[entityType];
  if (!required) return false;
  return required.some(permission => hasAdminPermission(role as StaffRole, permission));
}

export function canViewSubject360(role: string | undefined): boolean {
  if (!role) return false;
  if (role === 'superadmin') return true;
  return SUBJECT_360_PERMISSIONS.some(permission => hasAdminPermission(role as StaffRole, permission));
}

export function canViewGovernanceAudit(role: string | undefined): boolean {
  if (!role) return false;
  if (role === 'superadmin' || role === 'compliance') return true;
  return hasAdminPermission(role as StaffRole, 'approvals:review') ||
    hasAdminPermission(role as StaffRole, 'system:audit_logs');
}

export interface AutoAssignCandidate {
  id: string;
  name: string;
  staffRole: StaffRole;
  staffTier: StaffTier;
  department: DepartmentId;
  availability: StaffAvailability;
}

export function pickAutoAssignCandidate(
  candidates: readonly AutoAssignCandidate[],
  workloadMap: ReadonlyMap<string, number>,
  preferredDepartment: DepartmentId,
  options?: { allowFallbackDepartment?: boolean; fallbackRole?: StaffRole },
): AutoAssignCandidate | null {
  const online = candidates.filter(c => c.availability === 'online');
  if (online.length === 0) return null;

  const sortByLoad = (list: AutoAssignCandidate[]) =>
    [...list].sort((a, b) => {
      const loadDiff = (workloadMap.get(a.id) ?? 0) - (workloadMap.get(b.id) ?? 0);
      if (loadDiff !== 0) return loadDiff;
      return a.name.localeCompare(b.name);
    });

  const deptPool = online.filter(c => c.department === preferredDepartment);
  if (deptPool.length > 0) return sortByLoad(deptPool)[0];

  if (options?.allowFallbackDepartment) {
    const fallbackPool = options.fallbackRole
      ? online.filter(c => c.staffRole === options.fallbackRole || c.staffRole === 'support')
      : online.filter(c => c.staffRole === 'support' || c.staffRole === 'operations');
    if (fallbackPool.length > 0) return sortByLoad(fallbackPool)[0];
  }

  return null;
}

export interface SupportMacro {
  id: string;
  title: string;
  category: string;
  body: string;
  nextStatus?: 'in_progress' | 'waiting_user' | 'resolved';
}

export const SUPPORT_CANNED_MACROS: readonly SupportMacro[] = [
  {
    id: 'ack-reviewing',
    title: 'Acknowledge & reviewing',
    category: 'General',
    body: 'Thank you for contacting Buzzer Support. We are reviewing your request and will update you shortly.',
    nextStatus: 'in_progress',
  },
  {
    id: 'request-evidence',
    title: 'Request listing ID / screenshot',
    category: 'Investigation',
    body: 'Could you share the listing ID or a screenshot so we can investigate this further? We will pause the clock while waiting for your reply.',
    nextStatus: 'waiting_user',
  },
  {
    id: 'p2p-reminder',
    title: 'Peer-to-peer payment reminder',
    category: 'Safety',
    body: 'Reminder: Buzzer connects buyers and sellers directly and does not process peer-to-peer payments. Please never send advance deposits or gift cards to unverified parties.',
  },
  {
    id: 'scam-escalated',
    title: 'Report escalated to Trust & Safety',
    category: 'Safety',
    body: 'Thank you for flagging this. We have escalated your report to our Trust & Safety team for review and will follow up once action has been taken.',
    nextStatus: 'in_progress',
  },
  {
    id: 'resolved-close',
    title: 'Issue resolved',
    category: 'Closing',
    body: 'This issue has been resolved. Please let us know if you need any further help.',
    nextStatus: 'resolved',
  },
];

