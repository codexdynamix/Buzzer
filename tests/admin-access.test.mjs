import assert from 'node:assert/strict';
import test from 'node:test';
import {
  ADMIN_TAB_PERMISSIONS,
  hasAdminPermission,
  STAFF_OVERVIEW_METRICS,
  STAFF_ROLES,
} from '../registropolis-main/src/config/adminAccess.ts';

test('only superadmins can manage staff access', () => {
  for (const role of STAFF_ROLES) {
    assert.equal(hasAdminPermission(role, 'staff:manage'), role === 'superadmin');
    assert.equal(hasAdminPermission(role, 'system:health'), role === 'superadmin');
  }
});

test('the staff directory tab uses the staff management permission', () => {
  assert.equal(ADMIN_TAB_PERMISSIONS.team, 'staff:manage');
});

test('CRM profile access is limited to operations and superadmins', () => {
  assert.equal(hasAdminPermission('superadmin', 'users:crm'), true);
  assert.equal(hasAdminPermission('operations', 'users:crm'), true);
  assert.equal(hasAdminPermission('support', 'users:crm'), false);
  assert.equal(hasAdminPermission('moderator', 'users:crm'), false);
});

test('operations retain CRM and advertising but not outreach or export', () => {
  assert.equal(hasAdminPermission('operations', 'users:crm'), true);
  assert.equal(hasAdminPermission('operations', 'ads:manage'), true);
  assert.equal(hasAdminPermission('operations', 'ads:pricing'), true);
  assert.equal(hasAdminPermission('operations', 'users:outreach'), false);
  assert.equal(hasAdminPermission('operations', 'system:export'), false);
});

test('moderators can review and restrict but cannot delete listings', () => {
  assert.equal(hasAdminPermission('moderator', 'listings:review'), true);
  assert.equal(hasAdminPermission('moderator', 'verification:review'), true);
  assert.equal(hasAdminPermission('moderator', 'users:ban'), true);
  assert.equal(hasAdminPermission('moderator', 'listings:delete'), false);
});

test('support retains basic account lookup and ticket handling without CRM access', () => {
  assert.equal(hasAdminPermission('support', 'users:read'), true);
  assert.equal(hasAdminPermission('support', 'support:reply'), true);
  assert.equal(hasAdminPermission('support', 'support:escalate'), true);
  assert.equal(hasAdminPermission('support', 'users:crm'), false);
});

test('consent-based outreach is limited to superadmins', () => {
  assert.equal(hasAdminPermission('superadmin', 'users:outreach'), true);
  assert.equal(hasAdminPermission('operations', 'users:outreach'), false);
  assert.equal(hasAdminPermission('support', 'users:outreach'), false);
  assert.equal(hasAdminPermission('moderator', 'users:outreach'), false);
});

test('overview metrics are scoped to each staff role', () => {
  assert.deepEqual(STAFF_OVERVIEW_METRICS.superadmin, [
    'totalUsers',
    'activeListings',
    'pendingModeration',
    'pendingVerifications',
    'openTickets',
    'ticketsAging24h',
    'ticketsAging72h',
    'overdueFollowUps',
    'sponsoredBusinesses',
  ]);
  assert.deepEqual(STAFF_OVERVIEW_METRICS.operations, ['totalUsers', 'overdueFollowUps', 'sponsoredBusinesses']);
  assert.deepEqual(STAFF_OVERVIEW_METRICS.moderator, ['totalUsers', 'activeListings', 'pendingModeration', 'pendingVerifications']);
  assert.deepEqual(STAFF_OVERVIEW_METRICS.support, ['openTickets', 'ticketsAging24h', 'ticketsAging72h']);
});
