import assert from 'node:assert/strict';
import test from 'node:test';
import { buildAdminAccountPage, getAdminAccountCategory, maskAdminAccountPii, normalizeCrmTags } from '../adminCrmPolicy.ts';

const accounts = [
  { id: 'staff-1', name: 'Zoe Staff', role: 'admin', staffRole: 'operations', createdAt: '2026-03-01' },
  { id: 'legacy-mod', name: 'Milo Mod', role: 'moderator', createdAt: '2026-02-01' },
  { id: 'customer-1', name: 'Ava Customer', role: 'user', email: 'ava@example.com', createdAt: '2026-04-01' },
  { id: 'unassigned', name: 'Admin Setup', role: 'admin', createdAt: '2026-01-01' },
  { id: 'deleted', name: 'Deleted User', role: 'user', deletedAt: '2026-05-01', createdAt: '2026-05-01' },
  { id: 'seller-1', name: 'Sam Seller', role: 'user', createdAt: '2026-03-15' },
  { id: 'dual-seller', name: 'Dee Seller', role: 'user', sellerModeEnabled: true, createdAt: '2026-03-20' },
  { id: 'legacy-role', name: 'Legacy Role', role: 'guest', createdAt: '2026-02-15' },
];

test('seller-capable accounts remain customers and legacy moderators are classified', () => {
  const sellerIds = new Set(['seller-1']);
  assert.equal(getAdminAccountCategory(accounts[1]), 'staff');
  assert.equal(getAdminAccountCategory(accounts[3]), 'needs-attention');
  assert.equal(getAdminAccountCategory(accounts[4]), 'deactivated');
  assert.equal(getAdminAccountCategory(accounts[5], sellerIds), 'sellers');
  assert.equal(getAdminAccountCategory(accounts[7]), 'other');

  const result = buildAdminAccountPage(accounts, {}, sellerIds);
  assert.deepEqual(result.counts, {
    staff: 2,
    sellers: 2,
    customers: 3,
    'needs-attention': 1,
    deactivated: 1,
    other: 1,
  });

  const sellerPage = buildAdminAccountPage(accounts, { filter: 'sellers' }, sellerIds);
  const customerPage = buildAdminAccountPage(accounts, { filter: 'customers' }, sellerIds);
  assert.deepEqual(sellerPage.data.map(account => account.id), ['dual-seller', 'seller-1']);
  assert.deepEqual(customerPage.data.map(account => account.id), ['customer-1', 'dual-seller', 'seller-1']);
  const exceptionsPage = buildAdminAccountPage(accounts, { filter: 'exceptions' }, sellerIds);
  assert.deepEqual(
    exceptionsPage.data.map(account => account.id).sort(),
    ['deleted', 'legacy-role', 'unassigned'],
  );
});

test('explicitly disabling seller mode removes seller classification but preserves customer classification', () => {
  const seller = { id: 'seller-1', name: 'Sam Seller', role: 'user', sellerModeEnabled: false };
  const page = buildAdminAccountPage([seller], { filter: 'customers' }, new Set(['seller-1']));
  assert.equal(getAdminAccountCategory(seller, new Set(['seller-1'])), 'customers');
  assert.deepEqual(page.data.map(account => account.id), ['seller-1']);
  assert.equal(page.counts.customers, 1);
  assert.equal(page.counts.sellers, 0);
});

test('account paging filters and clamps the requested page', () => {
  const result = buildAdminAccountPage(accounts, {
    page: '99',
    pageSize: '10',
    filter: 'staff',
    search: 'milo',
    sort: 'name',
  });

  assert.equal(result.page, 1);
  assert.equal(result.filteredTotal, 1);
  assert.deepEqual(result.data.map(account => account.id), ['legacy-mod']);
});

test('PII is masked unless the request explicitly enables it', () => {
  const account = { email: 'person@example.com', phoneNumber: '+1 555 0100' };
  assert.deepEqual(maskAdminAccountPii(account, false), {
    email: 'p••••@example.com',
    phoneNumber: '••••••',
  });
  assert.equal(maskAdminAccountPii(account, true), account);
});

test('CRM filters can combine segments, tags, owners, and joined dates', () => {
  const sellerIds = new Set(['seller-1']);
  const profiles = new Map([
    ['customer-1', { userId: 'customer-1', segment: 'vip', tags: ['repeat buyer'], assignedTo: 'staff-1' }],
    ['seller-1', { userId: 'seller-1', segment: 'active', tags: ['priority'], assignedTo: 'staff-1' }],
  ]);
  const result = buildAdminAccountPage(accounts, {
    filter: 'customers',
    segment: 'vip',
    tag: 'repeat buyer',
    assignedTo: 'staff-1',
    joinedFrom: '2026-04-01',
    joinedTo: '2026-04-30',
  }, sellerIds, profiles);

  assert.deepEqual(result.data.map(account => account.id), ['customer-1']);
  assert.equal(result.filteredTotal, 1);
});

test('CRM tags normalize case and spacing while rejecting oversized input', () => {
  assert.deepEqual(normalizeCrmTags([' VIP ', 'vip', 'repeat   buyer']), ['vip', 'repeat buyer']);
  assert.equal(normalizeCrmTags(Array.from({ length: 13 }, (_, index) => `tag${index}`)), null);
});
