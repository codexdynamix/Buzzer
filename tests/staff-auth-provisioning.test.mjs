import assert from 'node:assert/strict';
import test from 'node:test';
import {
  getStaffPasswordValidationError,
  provisionStaffAuthAccount,
} from '../staffAuthProvisioning.ts';

function makeAuthAdmin() {
  const calls = [];
  const result = { data: { user: { id: 'auth-user-id' } }, error: null };
  return {
    calls,
    authAdmin: {
      inviteUserByEmail: async (...args) => {
        calls.push(['inviteUserByEmail', ...args]);
        return result;
      },
      createUser: async (...args) => {
        calls.push(['createUser', ...args]);
        return result;
      },
      updateUserById: async (...args) => {
        calls.push(['updateUserById', ...args]);
        return result;
      },
    },
  };
}

test('direct staff provisioning creates a confirmed account without inviting', async () => {
  const { authAdmin, calls } = makeAuthAdmin();
  await provisionStaffAuthAccount(authAdmin, {
    mode: 'password',
    email: 'tom@example.com',
    name: 'Tom Reed',
    password: 'a-strong-initial-password',
  });

  assert.equal(calls.length, 1);
  assert.deepEqual(calls[0], [
    'createUser',
    {
      email: 'tom@example.com',
      password: 'a-strong-initial-password',
      email_confirm: true,
      user_metadata: { name: 'Tom Reed' },
    },
  ]);
});

test('direct provisioning sets a password on an existing pending account without inviting', async () => {
  const { authAdmin, calls } = makeAuthAdmin();
  await provisionStaffAuthAccount(authAdmin, {
    mode: 'password',
    email: 'tom@example.com',
    name: 'Tom Reed',
    password: 'a-strong-initial-password',
    existingUserId: 'pending-auth-user-id',
  });

  assert.equal(calls.length, 1);
  assert.deepEqual(calls[0], [
    'updateUserById',
    'pending-auth-user-id',
    {
      password: 'a-strong-initial-password',
      email_confirm: true,
      user_metadata: { name: 'Tom Reed' },
    },
  ]);
});

test('invitation mode keeps using the trusted redirect and email invite', async () => {
  const { authAdmin, calls } = makeAuthAdmin();
  await provisionStaffAuthAccount(authAdmin, {
    mode: 'invite',
    email: 'tom@example.com',
    name: 'Tom Reed',
    redirectTo: 'https://buzzer.example/auth/reset-password',
  });

  assert.equal(calls.length, 1);
  assert.deepEqual(calls[0], [
    'inviteUserByEmail',
    'tom@example.com',
    {
      data: { name: 'Tom Reed' },
      redirectTo: 'https://buzzer.example/auth/reset-password',
    },
  ]);
});

test('initial password validation aligns with Buzzer and Auth limits', () => {
  assert.equal(getStaffPasswordValidationError('1234567'), 'Set an initial password with at least 8 characters');
  assert.equal(getStaffPasswordValidationError('12345678'), null);
  assert.equal(getStaffPasswordValidationError('é'.repeat(37)), 'Initial passwords must be 72 bytes or fewer');
});
