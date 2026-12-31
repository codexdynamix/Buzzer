import test from 'node:test';
import assert from 'node:assert/strict';
import { validateAdminAccountProfileUpdate } from '../adminAccountProfilePolicy.ts';

test('normalizes editable profile text before saving', () => {
  assert.deepEqual(
    validateAdminAccountProfileUpdate({ name: '  Ada Lovelace  ', bio: '  Platform lead  ' }),
    { updates: { name: 'Ada Lovelace', bio: 'Platform lead' } },
  );
});

test('rejects identity and access fields from profile edits', () => {
  assert.match(
    validateAdminAccountProfileUpdate({ email: 'new@example.com' }).error,
    /cannot be updated here/,
  );
  assert.match(
    validateAdminAccountProfileUpdate({ role: 'admin' }).error,
    /cannot be updated here/,
  );
});

test('validates seller URLs and contact email', () => {
  assert.match(
    validateAdminAccountProfileUpdate({ storeWebsite: 'javascript:alert(1)' }).error,
    /must use http or https/,
  );
  assert.match(
    validateAdminAccountProfileUpdate({ storeEmail: 'not-an-email' }).error,
    /must be valid/,
  );
  assert.deepEqual(
    validateAdminAccountProfileUpdate({ storeWebsite: 'https://example.com' }),
    { updates: { storeWebsite: 'https://example.com' } },
  );
});
