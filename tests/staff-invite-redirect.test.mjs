import assert from 'node:assert/strict';
import test from 'node:test';
import { resolveStaffInviteRedirectTo } from '../staffInviteRedirect.ts';

test('uses the same-origin public app for staff password setup', () => {
  assert.equal(
    resolveStaffInviteRedirectTo({
      requestOrigin: 'https://buzzer.example',
      requestHost: 'buzzer.example',
      allowedOrigins: [],
      production: true,
    }),
    'https://buzzer.example/auth/reset-password',
  );
});

test('accepts a configured public app URL and an allowlisted frontend origin', () => {
  assert.equal(
    resolveStaffInviteRedirectTo({
      configuredAppUrl: 'https://buzzer.example/',
      allowedOrigins: [],
      production: true,
    }),
    'https://buzzer.example/auth/reset-password',
  );
  assert.equal(
    resolveStaffInviteRedirectTo({
      requestOrigin: 'https://buzzer.example',
      requestHost: 'api.example',
      allowedOrigins: ['https://buzzer.example/'],
      production: true,
    }),
    'https://buzzer.example/auth/reset-password',
  );
});

test('rejects untrusted, malformed, and insecure production origins', () => {
  for (const options of [
    { requestOrigin: 'https://attacker.example', requestHost: 'buzzer.example' },
    { requestOrigin: 'http://buzzer.example', requestHost: 'buzzer.example' },
    { configuredAppUrl: 'not-a-url' },
    { configuredAppUrl: 'http://buzzer.example', production: true },
  ]) {
    assert.equal(
      resolveStaffInviteRedirectTo({
        allowedOrigins: [],
        production: true,
        ...options,
      }),
      null,
    );
  }
});
