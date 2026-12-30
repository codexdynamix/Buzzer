export type AdminAccountCategory = 'staff' | 'sellers' | 'customers' | 'needs-attention' | 'deactivated' | 'other';
export type AdminAccountFilter = 'all' | 'exceptions' | AdminAccountCategory;
export type AdminAccountSort = 'newest' | 'oldest' | 'name';

export type AdminAccountRecord = {
  id: string;
  name?: string;
  email?: string;
  phoneNumber?: string;
  role?: string;
  staffRole?: string;
  createdAt?: string;
  deletedAt?: string;
};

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
  if (user.role === 'seller' || sellerIds.has(user.id)) return 'sellers';
  if (!user.role || user.role === 'user') return 'customers';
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
) {
  const requestedPage = getPositiveInteger(query.page, 1);
  const requestedSize = getPositiveInteger(query.pageSize, 25);
  const pageSize = [10, 25, 50].includes(requestedSize) ? requestedSize : 25;
  const requestedFilter = getString(query.filter) as AdminAccountFilter;
  const filter: AdminAccountFilter = requestedFilter === 'all' || requestedFilter === 'exceptions' ||
    ACCOUNT_CATEGORIES.includes(requestedFilter as AdminAccountCategory)
    ? requestedFilter
    : 'all';
  const requestedSort = getString(query.sort);
  const sort: AdminAccountSort = requestedSort === 'oldest' || requestedSort === 'name'
    ? requestedSort
    : 'newest';
  const search = getString(query.search).trim().slice(0, 80).toLocaleLowerCase();
  const counts: Record<AdminAccountCategory, number> = {
    staff: 0,
    sellers: 0,
    customers: 0,
    'needs-attention': 0,
    deactivated: 0,
    other: 0,
  };

  for (const account of accounts) counts[getAdminAccountCategory(account, sellerIds)] += 1;

  const matching = accounts.filter(account => {
    const category = getAdminAccountCategory(account, sellerIds);
    if (filter === 'exceptions') {
      return category === 'needs-attention' || category === 'deactivated' || category === 'other';
    }
    if (filter !== 'all' && category !== filter) return false;
    if (!search) return true;
    return [account.name, account.email, account.phoneNumber]
      .some(value => value?.toLocaleLowerCase().includes(search));
  });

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
