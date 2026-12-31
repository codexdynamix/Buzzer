import test from 'node:test';
import assert from 'node:assert/strict';
import {
  analyzeMessageSafety,
  computeSellerResponsiveness,
} from '../chatSafetyPolicy.ts';

test('analyzeMessageSafety returns empty array for normal marketplace chat', () => {
  assert.deepEqual(analyzeMessageSafety('Is this still available? Can we meet at the cafe at 3pm?'), []);
  assert.deepEqual(analyzeMessageSafety('   '), []);
});

test('analyzeMessageSafety flags gift cards, advance transfers, OTP codes, and links', () => {
  const gift = analyzeMessageSafety('Please buy me an Apple gift card first');
  assert.equal(gift.some(n => n.code === 'gift_card_request' && n.severity === 'warning'), true);

  const transfer = analyzeMessageSafety('Send deposit first via Western Union or Zelle');
  assert.equal(transfer.some(n => n.code === 'advance_transfer' && n.severity === 'warning'), true);

  const otp = analyzeMessageSafety('Can you send me the 6-digit code / OTP you just got?');
  assert.equal(otp.some(n => n.code === 'verification_code' && n.severity === 'warning'), true);

  const link = analyzeMessageSafety('Check this out https://bit.ly/deal123');
  assert.equal(link.some(n => n.code === 'off_platform_link' && n.severity === 'info'), true);
});

test('computeSellerResponsiveness returns New seller when there are no incoming inquiries', () => {
  assert.deepEqual(computeSellerResponsiveness([], 'seller-1'), {
    medianMinutes: null,
    responseRate: null,
    sampleSize: 0,
    label: 'New seller',
  });
  assert.deepEqual(
    computeSellerResponsiveness(
      [{ senderId: 'seller-1', receiverId: 'buyer-1', timestamp: '2026-06-01T10:00:00Z' }],
      'seller-1',
    ),
    {
      medianMinutes: null,
      responseRate: null,
      sampleSize: 0,
      label: 'New seller',
    },
  );
});

test('computeSellerResponsiveness computes median reply time and response rate across threads', () => {
  const messages = [
    // Thread 1: replied in 10 minutes
    { senderId: 'buyer-1', receiverId: 'seller-1', timestamp: '2026-06-01T10:00:00Z' },
    { senderId: 'seller-1', receiverId: 'buyer-1', timestamp: '2026-06-01T10:10:00Z' },
    // Thread 2: replied in 20 minutes
    { senderId: 'buyer-2', receiverId: 'seller-1', timestamp: '2026-06-01T11:00:00Z' },
    { senderId: 'seller-1', receiverId: 'buyer-2', timestamp: '2026-06-01T11:20:00Z' },
    // Thread 3: unanswered
    { senderId: 'buyer-3', receiverId: 'seller-1', timestamp: '2026-06-01T12:00:00Z' },
    // Unrelated thread
    { senderId: 'buyer-9', receiverId: 'other-seller', timestamp: '2026-06-01T12:00:00Z' },
  ];

  const result = computeSellerResponsiveness(messages, 'seller-1');
  assert.equal(result.sampleSize, 3);
  assert.equal(result.medianMinutes, 15);
  assert.equal(result.responseRate, 67);
  assert.equal(result.label, 'Usually replies in ~15m');
});

test('computeSellerResponsiveness formats longer reply windows accurately', () => {
  const hourMessages = [
    { senderId: 'buyer-1', receiverId: 'seller-1', timestamp: '2026-06-01T10:00:00Z' },
    { senderId: 'seller-1', receiverId: 'buyer-1', timestamp: '2026-06-01T10:45:00Z' },
  ];
  assert.equal(computeSellerResponsiveness(hourMessages, 'seller-1').label, 'Usually replies within 1h');

  const multiHourMessages = [
    { senderId: 'buyer-1', receiverId: 'seller-1', timestamp: '2026-06-01T10:00:00Z' },
    { senderId: 'seller-1', receiverId: 'buyer-1', timestamp: '2026-06-01T12:00:00Z' },
  ];
  assert.equal(computeSellerResponsiveness(multiHourMessages, 'seller-1').label, 'Usually replies in ~2h');

  const dayMessages = [
    { senderId: 'buyer-1', receiverId: 'seller-1', timestamp: '2026-06-01T10:00:00Z' },
    { senderId: 'seller-1', receiverId: 'buyer-1', timestamp: '2026-06-01T18:00:00Z' },
  ];
  assert.equal(computeSellerResponsiveness(dayMessages, 'seller-1').label, 'Usually replies within a day');
});
