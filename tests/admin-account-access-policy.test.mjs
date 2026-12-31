import test from 'node:test';
import assert from 'node:assert/strict';
import { canEnterAccountView, canUseAccountViewRequest, normalizeAccountViewReason } from '../adminAccountAccessPolicy.ts';
import { createAccountViewToken, verifyAccountViewToken } from '../accountViewToken.ts';

const customer = { id: 'customer-1', role: 'user' };

test('superadmins can enter any active account except their own', () => {
  assert.equal(canEnterAccountView({
    actorId: 'admin-1',
    actorStaffRole: 'superadmin',
    target: customer,
  }), true);
  assert.equal(canEnterAccountView({
    actorId: 'admin-1',
    actorStaffRole: 'superadmin',
    target: { id: 'staff-1', role: 'admin', staffRole: 'operations' },
  }), true);
  assert.equal(canEnterAccountView({
    actorId: 'admin-1',
    actorStaffRole: 'superadmin',
    target: { id: 'admin-1', role: 'admin', staffRole: 'superadmin' },
  }), false);
});

test('staff need an explicit grant and cannot enter staff accounts', () => {
  const grantedAccess = {
    actorId: 'support-1',
    actorStaffRole: 'support',
    actorAccessLevel: 'customers-sellers',
  };
  assert.equal(canEnterAccountView({ ...grantedAccess, target: customer }), true);
  assert.equal(canEnterAccountView({
    ...grantedAccess,
    target: { id: 'seller-1', role: 'user', staffRole: undefined },
  }), true);
  assert.equal(canEnterAccountView({
    ...grantedAccess,
    target: { id: 'staff-1', role: 'admin', staffRole: 'operations' },
  }), false);
  assert.equal(canEnterAccountView({
    ...grantedAccess,
    actorAccessLevel: 'none',
    target: customer,
  }), false);
});

test('account view refuses self, deleted, and pending staff accounts', () => {
  const actor = { actorId: 'staff-1', actorStaffRole: 'superadmin' };
  assert.equal(canEnterAccountView({
    ...actor,
    target: { id: 'staff-1', role: 'admin', staffRole: 'superadmin' },
  }), false);
  assert.equal(canEnterAccountView({
    ...actor,
    target: { id: 'deleted-1', role: 'user', deletedAt: '2026-01-01' },
  }), false);
  assert.equal(canEnterAccountView({
    ...actor,
    target: { id: 'pending-1', role: 'admin', staffSetupPending: true },
  }), false);
});

test('account view reason is normalized and bounded', () => {
  assert.equal(normalizeAccountViewReason('  Customer reported a sign-in issue  '), 'Customer reported a sign-in issue');
  assert.equal(normalizeAccountViewReason('too short'), null);
  assert.equal(normalizeAccountViewReason('x'.repeat(501)), null);
});

test('account view accepts reads and its exit endpoint only', () => {
  assert.equal(canUseAccountViewRequest('GET', '/api/listings'), true);
  assert.equal(canUseAccountViewRequest('HEAD', '/api/profile'), true);
  assert.equal(canUseAccountViewRequest('POST', '/api/account-view/end'), true);
  assert.equal(canUseAccountViewRequest('POST', '/api/messages'), false);
  assert.equal(canUseAccountViewRequest('PATCH', '/api/users/me'), false);
  assert.equal(canUseAccountViewRequest('POST', '/api/account-view/start'), false);
});

test('account-view tokens are signed and expire after fifteen minutes', () => {
  const now = 1_800_000_000_000;
  const issued = createAccountViewToken('server-secret', 'staff-1', 'customer-1', now, 'session-1');
  assert.deepEqual(verifyAccountViewToken(issued.token, 'server-secret', now + 1000), {
    sessionId: 'session-1',
    actorId: 'staff-1',
    targetId: 'customer-1',
    issuedAt: now,
    expiresAt: now + 15 * 60 * 1000,
  });
  assert.equal(verifyAccountViewToken(issued.token, 'wrong-secret', now + 1000), null);
  assert.equal(verifyAccountViewToken(issued.token, 'server-secret', now + 15 * 60 * 1000), null);
  assert.equal(verifyAccountViewToken(`${issued.token}tampered`, 'server-secret', now + 1000), null);
});
