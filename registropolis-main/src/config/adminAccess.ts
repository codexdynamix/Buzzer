export const STAFF_ROLES = ['superadmin', 'operations', 'moderator', 'support', 'it'] as const;

export type StaffRole = (typeof STAFF_ROLES)[number];
export type AccountViewAccessLevel = 'none' | 'customers-sellers';

export type AdminPermission =
  | 'overview:read'
  | 'users:read'
  | 'users:write'
  | 'users:crm'
  | 'users:ban'
  | 'users:pii'
  | 'listings:review'
  | 'listings:delete'
  | 'verification:review'
  | 'ads:manage'
  | 'ads:pricing'
  | 'support:reply'
  | 'support:escalate'
  | 'system:flags'
  | 'system:health'
  | 'system:audit_logs'
  | 'system:export'
  | 'messaging:audit'
  | 'users:outreach'
  | 'users:deactivate'
  | 'staff:read'
  | 'staff:manage';

export const STAFF_ROLE_PERMISSIONS: Record<StaffRole, readonly AdminPermission[]> = {
  superadmin: [
    'overview:read',
    'users:read',
    'users:write',
    'users:crm',
    'users:ban',
    'users:pii',
    'listings:review',
    'listings:delete',
    'verification:review',
    'ads:manage',
    'ads:pricing',
    'support:reply',
    'support:escalate',
    'system:flags',
    'system:health',
    'system:audit_logs',
    'system:export',
    'messaging:audit',
    'users:outreach',
    'users:deactivate',
    'staff:read',
    'staff:manage',
  ],
  operations: ['overview:read', 'users:read', 'users:crm', 'ads:manage', 'ads:pricing'],
  moderator: ['overview:read', 'users:read', 'users:ban', 'listings:review', 'verification:review'],
  support: ['overview:read', 'users:read', 'support:reply', 'support:escalate'],
  it: [
    'overview:read',
    'users:read',
    'users:write',
    'users:crm',
    'users:pii',
    'listings:review',
    'verification:review',
    'ads:manage',
    'ads:pricing',
    'support:reply',
    'support:escalate',
    'system:flags',
    'system:health',
    'system:audit_logs',
    'system:export',
    'messaging:audit',
    'users:outreach',
    'staff:read',
  ],
};

export type StaffOverviewMetric =
  | 'totalUsers'
  | 'activeListings'
  | 'pendingModeration'
  | 'pendingVerifications'
  | 'openTickets'
  | 'ticketsAging24h'
  | 'ticketsAging72h'
  | 'overdueFollowUps'
  | 'sponsoredBusinesses';

export const STAFF_OVERVIEW_METRICS: Record<StaffRole, readonly StaffOverviewMetric[]> = {
  superadmin: [
    'totalUsers',
    'activeListings',
    'pendingModeration',
    'pendingVerifications',
    'openTickets',
    'ticketsAging24h',
    'ticketsAging72h',
    'overdueFollowUps',
    'sponsoredBusinesses',
  ],
  operations: ['totalUsers', 'overdueFollowUps', 'sponsoredBusinesses'],
  moderator: ['totalUsers', 'activeListings', 'pendingModeration', 'pendingVerifications'],
  support: ['openTickets', 'ticketsAging24h', 'ticketsAging72h'],
  it: [
    'totalUsers',
    'activeListings',
    'pendingModeration',
    'pendingVerifications',
    'openTickets',
    'ticketsAging24h',
    'ticketsAging72h',
    'overdueFollowUps',
    'sponsoredBusinesses',
  ],
};

export type AdminTab =
  | 'overview'
  | 'users'
  | 'team'
  | 'moderation'
  | 'reports'
  | 'merchants'
  | 'verification'
  | 'restrictions'
  | 'support'
  | 'features'
  | 'analytics';

export const ADMIN_TAB_PERMISSIONS: Record<AdminTab, AdminPermission> = {
  overview: 'overview:read',
  users: 'users:read',
  team: 'staff:read',
  moderation: 'listings:review',
  reports: 'listings:review',
  merchants: 'ads:manage',
  verification: 'verification:review',
  restrictions: 'users:ban',
  support: 'support:reply',
  features: 'system:flags',
  analytics: 'system:audit_logs',
};

export const STAFF_ROLE_DETAILS: Record<StaffRole, {
  title: string;
  badge: string;
  department: string;
  responsibility: string;
}> = {
  superadmin: {
    title: 'Platform Director & Superadmin',
    badge: 'Super Admin',
    department: 'Executive & Governance',
    responsibility: 'Platform-wide administration, staff access, and governance.',
  },
  operations: {
    title: 'Commercial Operations & Partner CRM',
    badge: 'Ops Manager',
    department: 'Platform Operations & Partnerships',
    responsibility: 'Business relationships, advertising, and operational reporting.',
  },
  moderator: {
    title: 'Trust & Safety Lead Moderator',
    badge: 'Content Moderator',
    department: 'Trust & Safety',
    responsibility: 'Listing reviews, user restrictions, reports, and verification.',
  },
  support: {
    title: 'Customer Experience & Help Desk',
    badge: 'Support Specialist',
    department: 'Customer Experience',
    responsibility: 'Customer account assistance and support tickets.',
  },
  it: {
    title: 'IT Systems Specialist',
    badge: 'IT Department',
    department: 'IT Department',
    responsibility: 'Access to non-superadmin accounts and platform operations, without staff-access management or destructive account and content actions. Work assignments remain self-only or unassigned.',
  },
};

export function hasAdminPermission(role: StaffRole, permission: AdminPermission): boolean {
  return STAFF_ROLE_PERMISSIONS[role].includes(permission);
}

export function isStaffRole(value: unknown): value is StaffRole {
  return typeof value === 'string' && STAFF_ROLES.includes(value as StaffRole);
}
