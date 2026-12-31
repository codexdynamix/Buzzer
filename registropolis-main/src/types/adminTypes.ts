import type { StaffRole } from '@/config/adminAccess';

export interface AdminStats {
  totalUsers: number;
  totalMessages: number;
  totalGroups: number;
  lastUpdated: Date;
}

export interface AdminStaffMember {
  id: string;
  name: string;
  email?: string;
  staffRole: StaffRole;
  staffTier?: 1 | 2 | 3;
  staffTitle?: string;
  availabilityStatus?: 'online' | 'busy' | 'away' | 'off_shift';
  availabilityNote?: string;
  openWorkload?: number;
  createdAt: string;
  setupPending?: boolean;
  moderationVerticals?: string[];
  sessionsRevokedAt?: string;
  mfaEnrolled?: boolean;
  leaveStart?: string;
  leaveEnd?: string;
  backupStaffId?: string;
  shiftNote?: string;
  inviteSentAt?: string;
  inviteExpiresAt?: string;
  lastSeenAt?: string;
}

export interface AdminLog {
  action: string;
  performedBy: string;
  timestamp: Date;
  details: Record<string, unknown>;
}

export interface AdminAction {
  type: 'user_management' | 'content_moderation' | 'system_config';
  status: 'pending' | 'completed' | 'failed';
  createdAt: Date;
  completedAt?: Date;
  performedBy: string;
  details: Record<string, unknown>;
}

export interface FeatureFlag {
  name: string;
  enabled: boolean;
  description: string;
  scope: 'global' | 'user';
  targetUsers?: string[]; // User IDs if scope is 'user'
  lastModified: Date;
  modifiedBy: string;
}

export interface UserActivity {
  userId: string;
  action: string;
  timestamp: Date;
  details: Record<string, unknown>;
  ip?: string;
  userAgent?: string;
}

export interface UserRestriction {
  id: string;
  userId: string;
  userName?: string;
  type: 'ban' | 'suspend' | 'restrict';
  reason: string;
  startDate: Date | string;
  endDate?: Date | string;
  createdBy: string;
  status: 'active' | 'expired' | 'lifted';
  appeal?: {
    id: string;
    reason: string;
    status: 'pending' | 'granted' | 'denied';
    submittedAt: Date | string;
    reviewedAt?: Date | string;
    reviewedBy?: string;
    decisionNote?: string;
  };
}

export interface AdminOrder {
  id: string;
  listingId: string;
  listingTitle: string;
  listingImage?: string;
  sellerId: string;
  sellerName?: string;
  buyerId: string;
  buyerName: string;
  price: number;
  status: 'new' | 'confirmed' | 'fulfilled' | 'cancelled';
  createdAt: string;
  updatedAt: string;
  statusHistory?: Array<{
    status: 'new' | 'confirmed' | 'fulfilled' | 'cancelled';
    changedBy: string;
    changedAt: string;
  }>;
}

export interface AdminDispute {
  id: string;
  orderId: string;
  listingId?: string;
  listingTitle?: string;
  reporterId: string;
  reporterName?: string;
  againstUserId?: string;
  againstUserName?: string;
  reason: 'no_show' | 'item_mismatch' | 'wrong_details' | 'harassment' | 'scam_attempt' | 'other';
  details: string;
  status: 'open' | 'investigating' | 'escalated' | 'resolved' | 'dismissed';
  assignedTo?: string;
  ownerName?: string;
  ownerDepartment?: string;
  escalatedToDepartment?: string;
  resolutionNote?: string;
  createdAt: string;
  updatedAt: string;
}

export interface CategoryAttribute {
  key: string;
  label: string;
  type: 'text' | 'number' | 'select' | 'boolean';
  required: boolean;
  options?: string[];
}

export interface CategoryDefinition {
  id: string;
  vertical: 'marketplace' | 'real-estate' | 'job' | 'transport' | 'service' | 'event';
  slug: string;
  name: string;
  description?: string;
  enabled: boolean;
  autoReviewThreshold?: number;
  prohibitedKeywords: string[];
  attributes: CategoryAttribute[];
  updatedAt: string;
}

export interface RiskRule {
  id: string;
  name: string;
  type: 'keyword' | 'off_platform_contact' | 'price_anomaly' | 'velocity';
  pattern: string;
  severity: 'low' | 'medium' | 'high';
  action: 'flag' | 'hold_review' | 'alert';
  enabled: boolean;
  hitCount: number;
  updatedAt: string;
}

export interface AdCampaign {
  id: string;
  businessId: string;
  businessName?: string;
  slot: 'hero_banner' | 'feed_card' | 'search_top' | 'sidebar_spotlight';
  tag: string;
  headline: string;
  targetVerticals: string[];
  startDate: string;
  endDate: string;
  status: 'draft' | 'pending' | 'active' | 'paused' | 'ended';
  impressions: number;
  clicks: number;
  updatedAt: string;
}

export interface CmsItem {
  id: string;
  type: 'hero_banner' | 'announcement_bar' | 'featured_collection' | 'legal_policy';
  slug: string;
  title: string;
  body: string;
  ctaLabel?: string;
  ctaUrl?: string;
  placement: string;
  active: boolean;
  workflowStatus?: 'draft' | 'pending_review' | 'published';
  version: number;
  updatedBy?: string;
  updatedAt: string;
}

export interface NotificationTemplate {
  key: string;
  channel: 'in_app' | 'email' | 'push';
  subject: string;
  body: string;
  variables: string[];
  updatedAt: string;
}

export interface ApprovalRequest {
  id: string;
  actionType: 'mass_outreach' | 'bulk_delete_listings' | 'permanent_ban' | 'gdpr_erasure' | 'legal_policy_publish';
  summary: string;
  targetId?: string;
  payload?: Record<string, unknown>;
  requestedBy: string;
  requestedByName?: string;
  status: 'pending' | 'approved' | 'rejected';
  reviewedBy?: string;
  reviewedByName?: string;
  reviewNote?: string;
  breakGlass?: boolean;
  createdAt: string;
  reviewedAt?: string;
}

export interface GdprRequest {
  id: string;
  userId: string;
  userName?: string;
  userEmail?: string;
  type: 'export' | 'erasure';
  status: 'pending' | 'in_progress' | 'completed' | 'rejected';
  reason?: string;
  note?: string;
  requestedAt: string;
  processedAt?: string;
  processedBy?: string;
}

export interface BiAnalyticsResponse {
  byVertical: Array<{ vertical: string; total: number; active: number; pending: number; flagged: number }>;
  byListingStatus: Array<{ status: string; count: number }>;
  byOrderStatus: Array<{ status: string; count: number }>;
  funnel: Array<{ stage: string; count: number }>;
  ticketSla: Array<{ bucket: string; count: number }>;
  dailyUsage: Array<{ date: string; pageViews: number; actions: number }>;
  verifications: Array<{ status: string; count: number }>;
  csat?: {
    average: number | null;
    count: number;
    distribution: Array<{ rating: number; count: number }>;
  };
}

export type CaseEntityType = 'ticket' | 'dispute' | 'listing' | 'report' | 'verification' | 'gdpr';

export interface StaffColleague {
  id: string;
  name: string;
  staffRole: StaffRole;
  staffTier: 1 | 2 | 3;
  department: string;
  departmentLabel: string;
  staffTitle?: string;
  availability: 'online' | 'busy' | 'away' | 'off_shift';
  openWorkload?: number;
}

export interface CaseNoteItem {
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

export interface CaseHandoverItem {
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
  toMinTier?: 1 | 2 | 3;
  reason: string;
  summary: string;
  status: 'pending' | 'accepted' | 'declined' | 'cancelled';
  createdAt: string;
  resolvedAt?: string;
  resolvedBy?: string;
  resolvedByName?: string;
  resolutionNote?: string;
}

export interface StaffNotificationItem {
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

export interface MyQueueItem {
  entityType: CaseEntityType;
  entityId: string;
  title: string;
  subtitle?: string;
  status: string;
  priority?: string;
  slaState?: string;
  slaLabel?: string;
  ownerId?: string;
  ownerName?: string;
  ownerDepartment?: string;
  escalatedToDepartment?: string;
  href: string;
  updatedAt: string;
}

export interface MyQueueResponse {
  assignedToMe: MyQueueItem[];
  pendingHandoversForMe: CaseHandoverItem[];
  pendingHandoversByMe: CaseHandoverItem[];
  escalationsForMyScope: CaseHandoverItem[];
  unassignedInMyDept: MyQueueItem[];
  slaAtRisk: MyQueueItem[];
  summary: {
    assignedToMe: number;
    pendingHandoversForMe: number;
    escalationsForMyScope: number;
    unassignedInMyDept: number;
    slaAtRisk: number;
    unreadNotifications: number;
  };
}

export interface WorkloadStaffRow {
  id: string;
  name: string;
  staffRole: StaffRole;
  staffTier: 1 | 2 | 3;
  department: string;
  departmentLabel: string;
  availability: 'online' | 'busy' | 'away' | 'off_shift';
  openTickets: number;
  openDisputes: number;
  claimedListings: number;
  totalOpen: number;
  slaBreached: number;
  resolvedTickets: number;
  avgFirstResponseHours: number | null;
  handoversSent: number;
  escalationsSent: number;
}

export interface OffboardingPreview {
  staffId: string;
  staffName: string;
  openTickets: Array<{ id: string; title: string; status: string }>;
  openDisputes: Array<{ id: string; title: string; status: string }>;
  claimedListings: Array<{ id: string; title: string; status: string }>;
  openCrmTasks: Array<{ id: string; title: string; userId: string }>;
  pendingHandovers: Array<{ id: string; title: string; entityType: string; entityId: string }>;
  totalItems: number;
}

export interface Subject360Summary {
  user: { id: string; name: string; role: string; createdAt?: string; deletedAt?: string };
  tickets: Array<{ id: string; subject: string; status: string; priority: string; ownerName?: string; createdAt: string }>;
  disputes: Array<{ id: string; orderId: string; reason: string; status: string; ownerName?: string; updatedAt: string }>;
  reports: Array<{ id: string; listingId: string; reason: string; status: string; createdAt: string }>;
  restrictions: Array<{ id: string; type: string; reason: string; status: string }>;
  listingsCount: number;
  flaggedListingsCount: number;
  verifications: Array<{ id: string; vertical: string; status: string }>;
}

export interface GovernanceAuditEntry {
  id: string;
  action: string;
  performedBy: string;
  performedByName?: string;
  timestamp: string;
  category: 'ownership' | 'handover' | 'escalation' | 'approval' | 'sla' | 'offboarding' | 'other';
  details: Record<string, unknown>;
}

export interface SlaSweepResult {
  checked: number;
  warningsSent: number;
  autoEscalated: number;
  breachedCount: number;
  atRiskCount: number;
}

export interface AutoAssignResult {
  assigned: number;
  unassignedRemaining: number;
  assignments: Array<{ ticketId: string; assignedTo: string; assignedToName: string }>;
}

export interface SupportMacroItem {
  id: string;
  title: string;
  category: string;
  body: string;
  nextStatus?: 'in_progress' | 'waiting_user' | 'resolved';
}

export interface PlatformSystemConfig {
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
    webhookConfigured?: boolean;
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

export interface SystemRuntimeInfo {
  nodeVersion: string;
  uptimeSeconds: number;
  memoryRssMb: number;
  memoryHeapUsedMb: number;
  databaseMode: 'supabase' | 'local_json';
  counts: {
    staffActive: number;
    staffOnLeave: number;
    staffMfaEnrolled: number;
    ticketsTotal: number;
    disputesTotal: number;
    listingsTotal: number;
    reportsTotal: number;
  };
  lastSlaSweepAt: string | null;
  lastSnapshotAt: string | null;
  lastSnapshotBy: string | null;
  checkedAt: string;
}

export interface StaffSessionInfo {
  userId: string;
  name: string;
  staffRole: StaffRole;
  mfaEnrolled: boolean;
  sessionsRevokedAt: string | null;
  lastSeenAt: string | null;
  availabilityStatus: 'online' | 'busy' | 'away' | 'off_shift';
  recentActivity: Array<{ id: string; action: string; timestamp: string }>;
}

export interface SavedFilterView {
  id: string;
  userId: string;
  module: string;
  name: string;
  params: Record<string, string>;
  createdAt: string;
}


