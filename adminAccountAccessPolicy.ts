import type { AccountViewAccessLevel } from './registropolis-main/src/config/adminAccess';

export type { AccountViewAccessLevel };

export type AccountViewTarget = {
  id: string;
  role?: string;
  staffRole?: string;
  deletedAt?: string;
  staffSetupPending?: boolean;
};

export function canEnterAccountView({
  actorId,
  actorStaffRole,
  actorAccessLevel,
  target,
}: {
  actorId: string;
  actorStaffRole: string;
  actorAccessLevel?: AccountViewAccessLevel;
  target: AccountViewTarget;
}): boolean {
  if (
    !actorId ||
    actorId === target.id ||
    target.deletedAt ||
    target.staffSetupPending
  ) {
    return false;
  }

  const isStaff = target.role === 'admin' || target.role === 'moderator' || Boolean(target.staffRole);
  if (actorStaffRole === 'superadmin') return true;
  return !isStaff && actorAccessLevel === 'customers-sellers';
}

export function normalizeAccountViewReason(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const reason = value.trim().replace(/\s+/g, ' ');
  return reason.length >= 10 && reason.length <= 500 ? reason : null;
}

export function canUseAccountViewRequest(method: string, path: string): boolean {
  return method === 'GET' || method === 'HEAD' ||
    (method === 'POST' && path === '/api/account-view/end');
}
