export const STAFF_ROLES = [
  'superadmin',
  'operations',
  'moderator',
  'support',
  'it',
  'fraud_analyst',
  'catalog_manager',
  'marketing',
  'compliance',
] as const;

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
  | 'orders:manage'
  | 'catalog:manage'
  | 'ugc:moderate'
  | 'risk:manage'
  | 'cms:manage'
  | 'compliance:manage'
  | 'approvals:review'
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
    'orders:manage',
    'catalog:manage',
    'ugc:moderate',
    'risk:manage',
    'cms:manage',
    'compliance:manage',
    'approvals:review',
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
  operations: ['overview:read', 'users:read', 'users:crm', 'orders:manage', 'ads:manage', 'ads:pricing'],
  moderator: ['overview:read', 'users:read', 'users:ban', 'listings:review', 'ugc:moderate', 'verification:review'],
  support: ['overview:read', 'users:read', 'orders:manage', 'support:reply', 'support:escalate'],
  it: [
    'overview:read',
    'system:flags',
    'system:health',
    'system:audit_logs',
    'staff:read',
  ],
  fraud_analyst: [
    'overview:read',
    'users:read',
    'users:ban',
    'listings:review',
    'ugc:moderate',
    'verification:review',
    'risk:manage',
    'messaging:audit',
  ],
  catalog_manager: [
    'overview:read',
    'listings:review',
    'catalog:manage',
    'cms:manage',
    'ugc:moderate',
  ],
  marketing: [
    'overview:read',
    'ads:manage',
    'cms:manage',
    'users:outreach',
  ],
  compliance: [
    'overview:read',
    'users:read',
    'users:pii',
    'compliance:manage',
    'approvals:review',
    'system:audit_logs',
    'system:export',
    'messaging:audit',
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
  it: ['totalUsers', 'activeListings', 'openTickets'],
  fraud_analyst: ['totalUsers', 'pendingModeration', 'pendingVerifications'],
  catalog_manager: ['activeListings', 'pendingModeration'],
  marketing: ['totalUsers', 'sponsoredBusinesses'],
  compliance: ['totalUsers', 'pendingVerifications'],
};

export type AdminTab =
  | 'overview'
  | 'users'
  | 'orders'
  | 'catalog'
  | 'moderation'
  | 'categories'
  | 'ugc'
  | 'reports'
  | 'merchants'
  | 'cms'
  | 'verification'
  | 'risk'
  | 'messaging'
  | 'restrictions'
  | 'approvals'
  | 'compliance'
  | 'support'
  | 'team'
  | 'features'
  | 'analytics';

export const ADMIN_TAB_PERMISSIONS: Record<AdminTab, AdminPermission> = {
  overview: 'overview:read',
  users: 'users:read',
  orders: 'orders:manage',
  catalog: 'listings:review',
  moderation: 'listings:review',
  categories: 'catalog:manage',
  ugc: 'ugc:moderate',
  reports: 'listings:review',
  merchants: 'ads:manage',
  cms: 'cms:manage',
  verification: 'verification:review',
  risk: 'risk:manage',
  messaging: 'messaging:audit',
  restrictions: 'users:ban',
  approvals: 'approvals:review',
  compliance: 'compliance:manage',
  support: 'support:reply',
  team: 'staff:read',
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
    responsibility: 'Platform-wide administration, staff access, approvals, and governance.',
  },
  operations: {
    title: 'Commercial Operations & Partner CRM',
    badge: 'Ops Manager',
    department: 'Platform Operations & Partnerships',
    responsibility: 'Partner relationships, non-payment campaigns, order oversight, and operational CRM.',
  },
  moderator: {
    title: 'Trust & Safety Lead Moderator',
    badge: 'Content Moderator',
    department: 'Trust & Safety',
    responsibility: 'Listing, reels/stories/reviews moderation, user restrictions, reports, and verification.',
  },
  support: {
    title: 'Customer Experience & Help Desk',
    badge: 'Support Specialist',
    department: 'Customer Experience',
    responsibility: 'Customer assistance, order dispute intake, and support tickets.',
  },
  it: {
    title: 'IT Systems & Reliability Engineer',
    badge: 'IT Department',
    department: 'IT Department',
    responsibility: 'System health, feature flags, and non-PII technical logs only. No customer PII, CRM, outreach, or message access.',
  },
  fraud_analyst: {
    title: 'Fraud & Risk Analyst',
    badge: 'Fraud Analyst',
    department: 'Trust & Safety',
    responsibility: 'Automated risk rules, duplicate/velocity signals, scam chat review, verification escalations, and account restrictions.',
  },
  catalog_manager: {
    title: 'Catalog & Content Manager',
    badge: 'Catalog Manager',
    department: 'Catalog & Editorial',
    responsibility: 'Category trees, attribute schemas, prohibited keywords, homepage banners, CMS, and UGC oversight.',
  },
  marketing: {
    title: 'Growth & Campaign Manager',
    badge: 'Marketing',
    department: 'Growth & Marketing',
    responsibility: 'Sponsored placement campaigns, homepage announcements, promo copy, and consent-based outreach.',
  },
  compliance: {
    title: 'Legal, Privacy & Compliance Officer',
    badge: 'Compliance / DPO',
    department: 'Legal & Compliance',
    responsibility: 'Data exports, erasure requests, four-eyes approvals, audit logs, and regulated message audits.',
  },
};

export function hasAdminPermission(role: StaffRole, permission: AdminPermission): boolean {
  return STAFF_ROLE_PERMISSIONS[role].includes(permission);
}

export function isStaffRole(value: unknown): value is StaffRole {
  return typeof value === 'string' && STAFF_ROLES.includes(value as StaffRole);
}
