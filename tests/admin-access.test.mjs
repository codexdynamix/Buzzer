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
  canModifyStaffAccount,
  canViewStaffAccount,
  filterVisibleAccounts,
  filterVisibleStaffOptions,
} from '../adminStaffVisibilityPolicy.ts';

test('only superadmins can manage staff access', () => {
  for (const role of STAFF_ROLES) {
    assert.equal(hasAdminPermission(role, 'staff:manage'), role === 'superadmin');
    assert.equal(hasAdminPermission(role, 'users:deactivate'), role === 'superadmin');
    assert.equal(
      hasAdminPermission(role, 'staff:read'),
      role === 'superadmin' || role === 'it' || role === 'compliance',
    );
    assert.equal(hasAdminPermission(role, 'system:health'), role === 'superadmin' || role === 'it');
  }
});

test('the staff directory tab uses the staff read permission', () => {
  assert.equal(ADMIN_TAB_PERMISSIONS.team, 'staff:read');
});

test('CRM profile access is limited to superadmins, operations, and support', () => {
  assert.equal(hasAdminPermission('superadmin', 'users:crm'), true);
  assert.equal(hasAdminPermission('operations', 'users:crm'), true);
  assert.equal(hasAdminPermission('support', 'users:crm'), true);
  assert.equal(hasAdminPermission('moderator', 'users:crm'), false);
  assert.equal(hasAdminPermission('it', 'users:crm'), false);
});

test('operations retain CRM, orders, advertising, and escalated support handling without outreach or export', () => {
  assert.equal(hasAdminPermission('operations', 'users:crm'), true);
  assert.equal(hasAdminPermission('operations', 'orders:manage'), true);
  assert.equal(hasAdminPermission('operations', 'ads:manage'), true);
  assert.equal(hasAdminPermission('operations', 'ads:pricing'), true);
  assert.equal(hasAdminPermission('operations', 'support:reply'), true);
  assert.equal(hasAdminPermission('operations', 'support:escalate'), true);
  assert.equal(hasAdminPermission('operations', 'users:outreach'), false);
  assert.equal(hasAdminPermission('operations', 'system:export'), false);
});

test('moderators can review listings, UGC, and flagged chats and restrict users but cannot delete listings', () => {
  assert.equal(hasAdminPermission('moderator', 'listings:review'), true);
  assert.equal(hasAdminPermission('moderator', 'ugc:moderate'), true);
  assert.equal(hasAdminPermission('moderator', 'verification:review'), true);
  assert.equal(hasAdminPermission('moderator', 'users:ban'), true);
  assert.equal(hasAdminPermission('moderator', 'messaging:audit'), true);
  assert.equal(hasAdminPermission('moderator', 'listings:delete'), false);
});

test('support handles accounts, CRM context, listing inspection, orders, and tickets', () => {
  assert.equal(hasAdminPermission('support', 'users:read'), true);
  assert.equal(hasAdminPermission('support', 'users:crm'), true);
  assert.equal(hasAdminPermission('support', 'listings:review'), true);
  assert.equal(hasAdminPermission('support', 'orders:manage'), true);
  assert.equal(hasAdminPermission('support', 'support:reply'), true);
  assert.equal(hasAdminPermission('support', 'support:escalate'), true);
});

test('IT is scoped strictly to technical health, flags, logs, and non-superadmin staff read', () => {
  assert.equal(STAFF_ROLES.includes('it'), true);
  assert.equal(hasAdminPermission('it', 'overview:read'), true);
  assert.equal(hasAdminPermission('it', 'system:health'), true);
  assert.equal(hasAdminPermission('it', 'system:flags'), true);
  assert.equal(hasAdminPermission('it', 'system:audit_logs'), true);
  assert.equal(hasAdminPermission('it', 'staff:read'), true);
  assert.equal(hasAdminPermission('it', 'users:pii'), false);
  assert.equal(hasAdminPermission('it', 'users:crm'), false);
  assert.equal(hasAdminPermission('it', 'users:write'), false);
  assert.equal(hasAdminPermission('it', 'users:outreach'), false);
  assert.equal(hasAdminPermission('it', 'messaging:audit'), false);
  assert.equal(hasAdminPermission('it', 'system:export'), false);
  assert.equal(hasAdminPermission('it', 'staff:manage'), false);
  assert.equal(hasAdminPermission('it', 'users:deactivate'), false);
  assert.equal(hasAdminPermission('it', 'users:ban'), false);
  assert.equal(hasAdminPermission('it', 'listings:delete'), false);
});

test('specialized roles get least-privilege access to their domains', () => {
  assert.equal(hasAdminPermission('fraud_analyst', 'risk:manage'), true);
  assert.equal(hasAdminPermission('fraud_analyst', 'messaging:audit'), true);
  assert.equal(hasAdminPermission('fraud_analyst', 'approvals:review'), true);
  assert.equal(hasAdminPermission('fraud_analyst', 'system:export'), true);
  assert.equal(hasAdminPermission('fraud_analyst', 'cms:manage'), false);
  assert.equal(hasAdminPermission('catalog_manager', 'catalog:manage'), true);
  assert.equal(hasAdminPermission('catalog_manager', 'cms:manage'), true);
  assert.equal(hasAdminPermission('catalog_manager', 'users:pii'), false);
  assert.equal(hasAdminPermission('marketing', 'users:read'), true);
  assert.equal(hasAdminPermission('marketing', 'ads:manage'), true);
  assert.equal(hasAdminPermission('marketing', 'cms:manage'), true);
  assert.equal(hasAdminPermission('marketing', 'users:outreach'), true);
  assert.equal(hasAdminPermission('marketing', 'users:pii'), false);
  assert.equal(hasAdminPermission('compliance', 'compliance:manage'), true);
  assert.equal(hasAdminPermission('compliance', 'approvals:review'), true);
  assert.equal(hasAdminPermission('compliance', 'system:export'), true);
  assert.equal(hasAdminPermission('compliance', 'staff:read'), true);
});

test('consent-based outreach is limited to superadmins and marketing', () => {
  assert.equal(hasAdminPermission('superadmin', 'users:outreach'), true);
  assert.equal(hasAdminPermission('marketing', 'users:outreach'), true);
  assert.equal(hasAdminPermission('operations', 'users:outreach'), false);
  assert.equal(hasAdminPermission('support', 'users:outreach'), false);
  assert.equal(hasAdminPermission('moderator', 'users:outreach'), false);
  assert.equal(hasAdminPermission('it', 'users:outreach'), false);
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
  assert.deepEqual(STAFF_OVERVIEW_METRICS.it, ['totalUsers', 'activeListings', 'openTickets']);
  assert.deepEqual(STAFF_OVERVIEW_METRICS.fraud_analyst, ['totalUsers', 'pendingModeration', 'pendingVerifications']);
  assert.deepEqual(STAFF_OVERVIEW_METRICS.catalog_manager, ['activeListings', 'pendingModeration']);
  assert.deepEqual(STAFF_OVERVIEW_METRICS.marketing, ['totalUsers', 'sponsoredBusinesses']);
  assert.deepEqual(STAFF_OVERVIEW_METRICS.compliance, ['totalUsers', 'pendingVerifications']);
});

test('staff visibility follows role while non-superadmin assignment options stay restricted', () => {
  const accounts = [
    { id: 'customer-1', role: 'customer' },
    { id: 'ops-1', role: 'admin', staffRole: 'operations' },
    { id: 'support-1', role: 'admin', staffRole: 'support' },
    { id: 'it-1', role: 'admin', staffRole: 'it' },
    { id: 'legacy-mod', role: 'moderator' },
    { id: 'superadmin-1', role: 'admin', staffRole: 'superadmin' },
    { id: 'legacy-admin', role: 'admin' },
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
  assert.deepEqual(
    filterVisibleAccounts('it', accounts).map(account => account.id),
    ['customer-1', 'ops-1', 'support-1', 'it-1', 'legacy-mod'],
  );
  assert.equal(canViewStaffAccount('it', accounts[1]), true);
  assert.equal(canViewStaffAccount('it', accounts[5]), false);
  assert.equal(canViewStaffAccount('it', accounts[6]), false);
  assert.equal(canModifyStaffAccount('it', accounts[1]), false);
  assert.equal(canModifyStaffAccount('it', accounts[0]), true);
  assert.equal(canModifyStaffAccount('superadmin', accounts[1]), true);
});

test('non-superadmins may only assign work to themselves or leave it unassigned', () => {
  assert.equal(canAssignToStaff('operations', 'ops-1', 'ops-1'), true);
  assert.equal(canAssignToStaff('operations', 'ops-1', null), true);
  assert.equal(canAssignToStaff('operations', 'ops-1', 'support-1'), false);
  assert.equal(canAssignToStaff('it', 'it-1', 'support-1'), false);
  assert.equal(canAssignToStaff('superadmin', 'admin-1', 'support-1'), true);
});
