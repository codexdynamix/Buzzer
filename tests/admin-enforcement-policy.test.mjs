import assert from 'node:assert/strict';
import test from 'node:test';
import {
  createSlidingWindowRateLimiter,
  decodeJwtIssuedAtMs,
  isSafeHttpUrl,
  isTokenRevokedByTimestamp,
  isVerticalAllowedForStaff,
  paginateItems,
  renderNotificationTemplate,
  sanitizeCsvCell,
} from '../adminEnforcementPolicy.ts';

function makeUnsignedJwt(payload) {
  const header = Buffer.from(JSON.stringify({ alg: 'none', typ: 'JWT' })).toString('base64url');
  const body = Buffer.from(JSON.stringify(payload)).toString('base64url');
  return `${header}.${body}.sig`;
}

test('decodeJwtIssuedAtMs parses valid iat and rejects malformed tokens', () => {
  const nowSec = 1_750_000_000;
  const token = makeUnsignedJwt({ sub: 'u1', iat: nowSec });
  assert.equal(decodeJwtIssuedAtMs(token), nowSec * 1000);
  assert.equal(decodeJwtIssuedAtMs('not-a-jwt'), null);
  assert.equal(decodeJwtIssuedAtMs(makeUnsignedJwt({ sub: 'u1' })), null);
  assert.equal(decodeJwtIssuedAtMs('a.!!!.c'), null);
});

test('isTokenRevokedByTimestamp enforces revocation with 1-second skew protection', () => {
  const revokedAtSec = 1_750_000_100;
  const revokedAtIso = new Date(revokedAtSec * 1000).toISOString();

  const oldToken = makeUnsignedJwt({ iat: revokedAtSec - 5 });
  const boundaryToken = makeUnsignedJwt({ iat: revokedAtSec - 1 });
  const freshToken = makeUnsignedJwt({ iat: revokedAtSec + 2 });

  assert.equal(isTokenRevokedByTimestamp(oldToken, revokedAtIso), true);
  assert.equal(isTokenRevokedByTimestamp(boundaryToken, revokedAtIso), false);
  assert.equal(isTokenRevokedByTimestamp(freshToken, revokedAtIso), false);
  assert.equal(isTokenRevokedByTimestamp(oldToken, undefined), false);
  assert.equal(isTokenRevokedByTimestamp('invalid', revokedAtIso), false);
});

test('isVerticalAllowedForStaff enforces scoped moderation verticals and superadmin bypass', () => {
  assert.equal(isVerticalAllowedForStaff('superadmin', ['marketplace'], 'real-estate'), true);
  assert.equal(isVerticalAllowedForStaff('moderator', undefined, 'job'), true);
  assert.equal(isVerticalAllowedForStaff('moderator', [], 'event'), true);
  assert.equal(isVerticalAllowedForStaff('moderator', ['marketplace', 'service'], 'marketplace'), true);
  assert.equal(isVerticalAllowedForStaff('moderator', ['marketplace', 'service'], 'real-estate'), false);
});

test('renderNotificationTemplate interpolates placeholders safely', () => {
  const rendered = renderNotificationTemplate('Case {{caseId}} for {{ name }} — note: {{missing}}', {
    caseId: 'DSP-42',
    name: 'Alex',
  });
  assert.equal(rendered, 'Case DSP-42 for Alex — note: ');
});

test('isSafeHttpUrl allows http(s) and relative paths while blocking dangerous schemes', () => {
  assert.equal(isSafeHttpUrl('https://buzzer.example/promo'), true);
  assert.equal(isSafeHttpUrl('http://localhost:3000/items'), true);
  assert.equal(isSafeHttpUrl('/marketplace?featured=1'), true);
  assert.equal(isSafeHttpUrl(''), true);
  assert.equal(isSafeHttpUrl('//evil.example/phish'), false);
  assert.equal(isSafeHttpUrl('javascript:alert(1)'), false);
  assert.equal(isSafeHttpUrl('data:text/html,<script>alert(1)</script>'), false);
});

test('sanitizeCsvCell neutralizes spreadsheet formula injection and escapes quotes', () => {
  assert.equal(sanitizeCsvCell('=SUM(A1:A2)'), `"'=SUM(A1:A2)"`);
  assert.equal(sanitizeCsvCell('+cmd'), `"'+cmd"`);
  assert.equal(sanitizeCsvCell('-1+2'), `"'-1+2"`);
  assert.equal(sanitizeCsvCell('@mention'), `"'@mention"`);
  assert.equal(sanitizeCsvCell('\tcell'), `"'\tcell"`);
  assert.equal(sanitizeCsvCell('He said "hi"'), `"He said ""hi"""`);
  assert.equal(sanitizeCsvCell(null), `""`);
});

test('paginateItems bounds page and limit cleanly', () => {
  const data = Array.from({ length: 25 }, (_, i) => i + 1);
  const p2 = paginateItems(data, 2, 10, 10, 50);
  assert.deepEqual(p2.items, [11, 12, 13, 14, 15, 16, 17, 18, 19, 20]);
  assert.equal(p2.total, 25);
  assert.equal(p2.page, 2);
  assert.equal(p2.pageCount, 3);

  const clamped = paginateItems(data, 99, 500, 10, 20);
  assert.equal(clamped.limit, 20);
  assert.equal(clamped.page, 2);
  assert.equal(clamped.items.length, 5);
});

test('createSlidingWindowRateLimiter allows up to max and recovers after window', () => {
  const limiter = createSlidingWindowRateLimiter({ max: 2, windowMs: 1000 });
  assert.equal(limiter.check('admin:1', 1000).allowed, true);
  assert.equal(limiter.check('admin:1', 1200).allowed, true);
  const blocked = limiter.check('admin:1', 1400);
  assert.equal(blocked.allowed, false);
  assert.equal(blocked.retryAfterSeconds, 1);

  assert.equal(limiter.check('admin:2', 1400).allowed, true);
  assert.equal(limiter.check('admin:1', 2001).allowed, true);
});
