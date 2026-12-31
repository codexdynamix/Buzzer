import assert from 'node:assert/strict';
import test from 'node:test';
import {
  ADMIN_TAB_PERMISSIONS,
  hasAdminPermission,
  STAFF_ROLES,
} from '../registropolis-main/src/config/adminAccess.ts';

test('only superadmins can manage staff access', () => {
  for (const role of STAFF_ROLES) {
    assert.equal(hasAdminPermission(role, 'staff:manage'), role === 'superadmin');
  }
});

test('the staff directory tab uses the staff management permission', () => {
  assert.equal(ADMIN_TAB_PERMISSIONS.team, 'staff:manage');
});

test('CRM profile access excludes moderators while operations and support can manage relationships', () => {
  assert.equal(hasAdminPermission('superadmin', 'users:crm'), true);
  assert.equal(hasAdminPermission('operations', 'users:crm'), true);
  assert.equal(hasAdminPermission('support', 'users:crm'), true);
  assert.equal(hasAdminPermission('moderator', 'users:crm'), false);
});

test('consent-based outreach is limited to operations and superadmins', () => {
  assert.equal(hasAdminPermission('superadmin', 'users:outreach'), true);
  assert.equal(hasAdminPermission('operations', 'users:outreach'), true);
  assert.equal(hasAdminPermission('support', 'users:outreach'), false);
  assert.equal(hasAdminPermission('moderator', 'users:outreach'), false);
});
