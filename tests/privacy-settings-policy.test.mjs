import assert from 'node:assert/strict';
import test from 'node:test';
import {
  canBeAddedToGroup,
  canViewProfileDetails,
  DEFAULT_ACCOUNT_PRIVACY_SETTINGS,
  parseAccountPrivacySettings,
} from '../registropolis-main/src/types/privacySettings.ts';

test('privacy settings default to visible profiles and open group permissions', () => {
  assert.deepEqual(DEFAULT_ACCOUNT_PRIVACY_SETTINGS, {
    profileVisibility: 'everyone',
    lastSeen: true,
    readReceipts: true,
    onlineStatus: true,
    groupsPermission: 'everyone',
  });
});

test('privacy settings parser accepts only valid complete settings', () => {
  assert.deepEqual(parseAccountPrivacySettings(DEFAULT_ACCOUNT_PRIVACY_SETTINGS), DEFAULT_ACCOUNT_PRIVACY_SETTINGS);
  assert.equal(parseAccountPrivacySettings({ ...DEFAULT_ACCOUNT_PRIVACY_SETTINGS, readReceipts: 'yes' }), null);
  assert.equal(parseAccountPrivacySettings({ profileVisibility: 'everyone' }), null);
});

test('profile visibility and group permission respect contact-only and nobody choices', () => {
  assert.equal(canViewProfileDetails('contacts', true), true);
  assert.equal(canViewProfileDetails('contacts', false), false);
  assert.equal(canViewProfileDetails('nobody', true), false);
  assert.equal(canBeAddedToGroup('contacts', true), true);
  assert.equal(canBeAddedToGroup('contacts', false), false);
  assert.equal(canBeAddedToGroup('nobody', true), false);
});
