import assert from 'node:assert/strict';
import test from 'node:test';
import {
  canChangeOrderStatus,
  isAllowedAnalyticsAction,
  isAllowedAnalyticsPage,
} from '../adminOperationalPolicy.ts';

test('public analytics accepts only bounded page and action categories', () => {
  assert.equal(isAllowedAnalyticsPage('marketplace'), true);
  assert.equal(isAllowedAnalyticsPage('orders'), true);
  assert.equal(isAllowedAnalyticsPage('/dashboard/orders?email=private@example.com'), false);
  assert.equal(isAllowedAnalyticsAction('listing_view'), true);
  assert.equal(isAllowedAnalyticsAction('unbounded-user-created-key'), false);
});

test('order transitions enforce buyer and seller permissions', () => {
  assert.equal(canChangeOrderStatus('new', 'cancelled', 'buyer'), true);
  assert.equal(canChangeOrderStatus('confirmed', 'cancelled', 'buyer'), false);
  assert.equal(canChangeOrderStatus('new', 'confirmed', 'seller'), true);
  assert.equal(canChangeOrderStatus('confirmed', 'fulfilled', 'seller'), true);
  assert.equal(canChangeOrderStatus('fulfilled', 'cancelled', 'seller'), false);
  assert.equal(canChangeOrderStatus('invalid', 'confirmed', 'seller'), false);
});
