import assert from 'node:assert/strict';
import test from 'node:test';
import { buildAdminAccountPage, getAdminAccountCategory, maskAdminAccountPii } from '../adminCrmPolicy.ts';

const accounts = [
  { id: 'staff-1', name: 'Zoe Staff', role: 'admin', staffRole: 'operations', createdAt: '2026-03-01' },
  { id: 'legacy-mod', name: 'Milo Mod', role: 'moderator', createdAt: '2026-02-01' },
  { id: 'customer-1', name: 'Ava Customer', role: 'user', email: 'ava@example.com', createdAt: '2026-04-01' },
  { id: 'unassigned', name: 'Admin Setup', role: 'admin', createdAt: '2026-01-01' },
  { id: 'deleted', name: 'Deleted User', role: 'user', deletedAt: '2026-05-01', createdAt: '2026-05-01' },
  { id: 'seller-1', name: 'Sam Seller', role: 'user', createdAt: '2026-03-15' },
  { id: 'legacy-role', name: 'Legacy Role', role: 'guest', createdAt: '2026-02-15' },
];

test('account categories reconcile and include legacy moderators and deactivated users', () => {
  const sellerIds = new Set(['seller-1']);
  assert.equal(getAdminAccountCategory(accounts[1]), 'staff');
  assert.equal(getAdminAccountCategory(accounts[3]), 'needs-attention');
  assert.equal(getAdminAccountCategory(accounts[4]), 'deactivated');
  assert.equal(getAdminAccountCategory(accounts[5], sellerIds), 'sellers');
  assert.equal(getAdminAccountCategory(accounts[6]), 'other');

  const result = buildAdminAccountPage(accounts, {}, sellerIds);
  assert.equal(Object.values(result.counts).reduce((sum, count) => sum + count, 0), result.total);
  assert.deepEqual(result.counts, {
    staff: 2,
    sellers: 1,
    customers: 1,
    'needs-attention': 1,
    deactivated: 1,
    other: 1,
  });

  const sellerPage = buildAdminAccountPage(accounts, { filter: 'sellers' }, sellerIds);
  const customerPage = buildAdminAccountPage(accounts, { filter: 'customers' }, sellerIds);
  assert.deepEqual(sellerPage.data.map(account => account.id), ['seller-1']);
  assert.deepEqual(customerPage.data.map(account => account.id), ['customer-1']);
  const exceptionsPage = buildAdminAccountPage(accounts, { filter: 'exceptions' }, sellerIds);
  assert.deepEqual(
    exceptionsPage.data.map(account => account.id).sort(),
    ['deleted', 'legacy-role', 'unassigned'],
  );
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
