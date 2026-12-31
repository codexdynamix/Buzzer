import assert from 'node:assert/strict';
import test from 'node:test';
import {
  ADMIN_TAB_PERMISSIONS,
  hasAdminPermission,
  STAFF_OVERVIEW_METRICS,
  STAFF_ROLES,
} from '../registropolis-main/src/config/adminAccess.ts';
import {
  canAssignToStaff,
  canViewStaffAccount,
  filterVisibleAccounts,
  filterVisibleStaffOptions,
} from '../adminStaffVisibilityPolicy.ts';

test('only superadmins can manage staff access', () => {
  for (const role of STAFF_ROLES) {
    assert.equal(hasAdminPermission(role, 'staff:manage'), role === 'superadmin');
    assert.equal(hasAdminPermission(role, 'system:health'), role === 'superadmin' || role === 'it');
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

test('IT department receives system operations access without account or staff management', () => {
  assert.equal(STAFF_ROLES.includes('it'), true);
  assert.equal(hasAdminPermission('it', 'overview:read'), true);
  assert.equal(hasAdminPermission('it', 'system:health'), true);
  assert.equal(hasAdminPermission('it', 'system:flags'), true);
  assert.equal(hasAdminPermission('it', 'system:audit_logs'), true);
  assert.equal(hasAdminPermission('it', 'users:read'), false);
  assert.equal(hasAdminPermission('it', 'staff:manage'), false);
  assert.equal(hasAdminPermission('it', 'users:write'), false);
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

test('non-superadmins cannot discover staff accounts or other staff options', () => {
  const accounts = [
    { id: 'customer-1', role: 'customer' },
    { id: 'ops-1', role: 'admin', staffRole: 'operations' },
    { id: 'support-1', role: 'admin', staffRole: 'support' },
    { id: 'it-1', role: 'admin', staffRole: 'it' },
    { id: 'legacy-mod', role: 'moderator' },
  ];
  assert.deepEqual(filterVisibleAccounts('support', accounts).map(account => account.id), ['customer-1']);
  assert.equal(canViewStaffAccount('support', accounts[1]), false);
  assert.deepEqual(
    filterVisibleStaffOptions('support', 'support-1', accounts.filter(account => account.role !== 'customer')),
    [accounts[2]],
  );
  assert.deepEqual(
    filterVisibleStaffOptions('superadmin', 'support-1', accounts.filter(account => account.role !== 'customer')),
    accounts.slice(1),
  );
});

test('non-superadmins may only assign work to themselves or leave it unassigned', () => {
  assert.equal(canAssignToStaff('operations', 'ops-1', 'ops-1'), true);
  assert.equal(canAssignToStaff('operations', 'ops-1', null), true);
  assert.equal(canAssignToStaff('operations', 'ops-1', 'support-1'), false);
  assert.equal(canAssignToStaff('superadmin', 'admin-1', 'support-1'), true);
});
