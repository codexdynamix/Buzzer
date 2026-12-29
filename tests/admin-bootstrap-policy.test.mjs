import assert from 'node:assert/strict';
import test from 'node:test';
import { getFirstAdminBootstrapBlockReason } from '../adminBootstrapPolicy.ts';

const eligibleRequest = {
  configuredEmail: 'owner@example.com',
  authenticatedEmail: 'owner@example.com',
  emailConfirmed: true,
  profileRole: 'user',
  hasSuperadmin: false,
  userId: 'user-1',
};

test('permits only the verified account explicitly authorized for first-admin setup', () => {
  assert.equal(getFirstAdminBootstrapBlockReason(eligibleRequest), null);
  assert.equal(
    getFirstAdminBootstrapBlockReason({ ...eligibleRequest, authenticatedEmail: 'other@example.com' }),
    'email_not_authorized',
  );
  assert.equal(
    getFirstAdminBootstrapBlockReason({ ...eligibleRequest, emailConfirmed: false }),
    'email_unverified',
  );
});

test('blocks repeat claims by another account and refuses setup after an admin exists', () => {
  assert.equal(
    getFirstAdminBootstrapBlockReason({ ...eligibleRequest, claimantUserId: 'user-2' }),
    'already_claimed',
  );
  assert.equal(
    getFirstAdminBootstrapBlockReason({ ...eligibleRequest, hasSuperadmin: true }),
    'already_configured',
  );
  assert.equal(
    getFirstAdminBootstrapBlockReason({ ...eligibleRequest, configuredEmail: '' }),
    'setup_disabled',
  );
});

test('allows the authorized account to retry its own incomplete claim', () => {
  assert.equal(
    getFirstAdminBootstrapBlockReason({ ...eligibleRequest, claimantUserId: 'user-1' }),
    null,
  );
  assert.equal(
    getFirstAdminBootstrapBlockReason({ ...eligibleRequest, profileRole: 'operations' }),
    'account_not_eligible',
  );
});
