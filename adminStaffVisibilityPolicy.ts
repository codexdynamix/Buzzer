type StaffAccount = {
  id?: string;
  role?: string;
  staffRole?: string;
};

export function isStaffAccount(account: StaffAccount) {
  return account.role === 'admin' || account.role === 'moderator' || Boolean(account.staffRole);
}

export function canViewStaffAccount(actorRole: string | undefined, account: StaffAccount) {
  return actorRole === 'superadmin' || !isStaffAccount(account);
}

export function filterVisibleAccounts<T extends StaffAccount>(actorRole: string | undefined, accounts: readonly T[]) {
  return accounts.filter(account => canViewStaffAccount(actorRole, account));
}

export function filterVisibleStaffOptions<T extends { id: string }>(
  actorRole: string | undefined,
  actorId: string,
  staff: readonly T[],
) {
  return actorRole === 'superadmin' ? [...staff] : staff.filter(member => member.id === actorId);
}

export function canAssignToStaff(actorRole: string | undefined, actorId: string, assigneeId: string | null) {
  return actorRole === 'superadmin' || assigneeId === null || assigneeId === actorId;
}
