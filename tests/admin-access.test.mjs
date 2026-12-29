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
