export type AdminAccountCategory = 'staff' | 'sellers' | 'customers' | 'needs-attention' | 'deactivated' | 'other';
export type AdminAccountFilter = 'all' | 'exceptions' | AdminAccountCategory;
export type AdminAccountSort = 'newest' | 'oldest' | 'name';
export const CRM_SEGMENTS = ['unassigned', 'new', 'active', 'vip', 'at-risk', 'inactive'] as const;
export type CrmSegment = (typeof CRM_SEGMENTS)[number];
export type CrmConsent = 'unknown' | 'opted-in' | 'opted-out';

export type AdminCrmProfile = {
  userId: string;
  segment?: CrmSegment;
  tags?: string[];
  assignedTo?: string;
  marketingConsent?: CrmConsent;
  consentEvidence?: string;
};

export type AdminAccountRecord = {
  id: string;
  name?: string;
  email?: string;
  phoneNumber?: string;
  role?: string;
  staffRole?: string;
  sellerModeEnabled?: boolean;
  createdAt?: string;
  deletedAt?: string;
};

export function normalizeCrmTags(value: unknown): string[] | null {
  if (!Array.isArray(value) || value.length > 12 || value.some(tag => typeof tag !== 'string')) return null;
  const normalized = value.map(tag => tag.trim().replace(/\s+/g, ' '));
  if (normalized.some(tag => tag.length > 32)) return null;
  const tags = [...new Set(normalized.map(tag => tag.toLocaleLowerCase()).filter(Boolean))];
  return tags;
}

export function buildAdminAccountMatches<T extends AdminAccountRecord>(
  accounts: T[],
  query: Record<string, unknown>,
  sellerIds: ReadonlySet<string> = new Set(),
  profiles: ReadonlyMap<string, AdminCrmProfile> = new Map(),
) {
  const requestedFilter = getString(query.filter) as AdminAccountFilter;
  const filter: AdminAccountFilter = requestedFilter === 'all' || requestedFilter === 'exceptions' ||
    ACCOUNT_CATEGORIES.includes(requestedFilter as AdminAccountCategory)
    ? requestedFilter
    : 'all';
  const search = getString(query.search).trim().slice(0, 80).toLocaleLowerCase();
  const requestedSegment = getString(query.segment);
  const segment = CRM_SEGMENTS.includes(requestedSegment as CrmSegment) ? requestedSegment as CrmSegment : '';
  const tag = getString(query.tag).trim().slice(0, 32).toLocaleLowerCase();
  const assignedTo = getString(query.assignedTo).trim();
  const joinedFrom = Date.parse(getString(query.joinedFrom));
  const joinedTo = Date.parse(getString(query.joinedTo));
  const counts: Record<AdminAccountCategory, number> = {
    staff: 0,
    sellers: 0,
    customers: 0,
    'needs-attention': 0,
    deactivated: 0,
    other: 0,
  };

  for (const account of accounts) {
    const category = getAdminAccountCategory(account, sellerIds);
    if (category !== 'customers') counts[category] += 1;
    if (!account.deletedAt && (account.role === 'user' || account.role === 'seller')) {
      counts.customers += 1;
    }
  }

  const matching = accounts.filter(account => {
    const category = getAdminAccountCategory(account, sellerIds);
    if (filter === 'exceptions') {
      if (!['needs-attention', 'deactivated', 'other'].includes(category)) return false;
    } else if (filter === 'customers') {
      if (account.deletedAt || (account.role !== 'user' && account.role !== 'seller')) return false;
    } else if (filter !== 'all' && category !== filter) {
      return false;
    }

    const profile = profiles.get(account.id);
    if (segment && (profile?.segment ?? 'unassigned') !== segment) return false;
    if (tag && !profile?.tags?.some(value => value.toLocaleLowerCase() === tag)) return false;
    if (assignedTo === 'unassigned' && profile?.assignedTo) return false;
    if (assignedTo && assignedTo !== 'unassigned' && profile?.assignedTo !== assignedTo) return false;

    const createdAt = Date.parse(account.createdAt ?? '');
    if (Number.isFinite(joinedFrom) && (!Number.isFinite(createdAt) || createdAt < joinedFrom)) return false;
    if (Number.isFinite(joinedTo) && (!Number.isFinite(createdAt) || createdAt > joinedTo + 24 * 60 * 60 * 1000 - 1)) return false;

    if (!search) return true;
    return [account.name, account.email, account.phoneNumber, ...(profile?.tags ?? [])]
      .some(value => value?.toLocaleLowerCase().includes(search));
  });

  const requestedSort = getString(query.sort);
  const sort: AdminAccountSort = requestedSort === 'oldest' || requestedSort === 'name'
    ? requestedSort
    : 'newest';
  matching.sort((first, second) => {
    if (sort === 'name') {
      return (first.name ?? '').localeCompare(second.name ?? '') || first.id.localeCompare(second.id);
    }
    const firstDate = Date.parse(first.createdAt ?? '');
    const secondDate = Date.parse(second.createdAt ?? '');
    const firstTime = Number.isNaN(firstDate) ? 0 : firstDate;
    const secondTime = Number.isNaN(secondDate) ? 0 : secondDate;
    const dateOrder = sort === 'newest' ? secondTime - firstTime : firstTime - secondTime;
    return dateOrder || first.id.localeCompare(second.id);
  });
  return { matching, counts };
}

const STAFF_ROLES = new Set(['superadmin', 'operations', 'moderator', 'support']);
const ACCOUNT_CATEGORIES: AdminAccountCategory[] = [
  'staff',
  'sellers',
  'customers',
  'needs-attention',
  'deactivated',
  'other',
];

export function getAdminAccountCategory(
  user: AdminAccountRecord,
  sellerIds: ReadonlySet<string> = new Set(),
): AdminAccountCategory {
  if (user.deletedAt) return 'deactivated';
  if (STAFF_ROLES.has(user.staffRole ?? '') || user.role === 'moderator') return 'staff';
  if (user.role === 'admin') return 'needs-attention';
  const isSeller = user.sellerModeEnabled === true ||
    (user.sellerModeEnabled !== false && (user.role === 'seller' || sellerIds.has(user.id)));
  if (isSeller) return 'sellers';
  if (!user.role || user.role === 'user' || user.role === 'seller') return 'customers';
  return 'other';
}

function getString(value: unknown): string {
  return typeof value === 'string' ? value : '';
}

function getPositiveInteger(value: unknown, fallback: number): number {
  const parsed = Number.parseInt(getString(value), 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback;
}

export function buildAdminAccountPage<T extends AdminAccountRecord>(
  accounts: T[],
  query: Record<string, unknown>,
  sellerIds: ReadonlySet<string> = new Set(),
  profiles: ReadonlyMap<string, AdminCrmProfile> = new Map(),
  exportAll = false,
) {
  const requestedPage = getPositiveInteger(query.page, 1);
  const requestedSize = getPositiveInteger(query.pageSize, 25);
  const { matching, counts } = buildAdminAccountMatches(accounts, query, sellerIds, profiles);
  const pageSize = exportAll
    ? Math.max(1, Math.min(matching.length, 10000))
    : [10, 25, 50].includes(requestedSize) ? requestedSize : 25;

  const pageCount = Math.max(1, Math.ceil(matching.length / pageSize));
  const page = Math.min(requestedPage, pageCount);

  return {
    data: matching.slice((page - 1) * pageSize, page * pageSize),
    page,
    pageSize,
    total: accounts.length,
    filteredTotal: matching.length,
    pageCount,
    counts,
  };
}

function maskEmail(email?: string): string | undefined {
  if (!email) return undefined;
  const separator = email.lastIndexOf('@');
  if (separator <= 0 || separator === email.length - 1) return '••••';
  return `${email.slice(0, 1)}••••${email.slice(separator)}`;
}

export function maskAdminAccountPii<T extends { email?: string; phoneNumber?: string }>(
  account: T,
  includePii: boolean,
): T {
  if (includePii) return account;
  return {
    ...account,
    email: maskEmail(account.email),
    phoneNumber: account.phoneNumber ? '••••••' : undefined,
  };
}
