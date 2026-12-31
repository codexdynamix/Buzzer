export type ProfileVisibility = 'everyone' | 'contacts' | 'nobody';
export type GroupPermission = 'everyone' | 'contacts' | 'nobody';

export interface AccountPrivacySettings {
  profileVisibility: ProfileVisibility;
  lastSeen: boolean;
  readReceipts: boolean;
  onlineStatus: boolean;
  groupsPermission: GroupPermission;
}

export const DEFAULT_ACCOUNT_PRIVACY_SETTINGS: AccountPrivacySettings = {
  profileVisibility: 'everyone',
  lastSeen: true,
  readReceipts: true,
  onlineStatus: true,
  groupsPermission: 'everyone',
};

export function parseAccountPrivacySettings(value: unknown): AccountPrivacySettings | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;

  const settings = value as Record<string, unknown>;
  if (
    (settings.profileVisibility !== 'everyone' &&
      settings.profileVisibility !== 'contacts' &&
      settings.profileVisibility !== 'nobody') ||
    typeof settings.lastSeen !== 'boolean' ||
    typeof settings.readReceipts !== 'boolean' ||
    typeof settings.onlineStatus !== 'boolean' ||
    (settings.groupsPermission !== 'everyone' &&
      settings.groupsPermission !== 'contacts' &&
      settings.groupsPermission !== 'nobody')
  ) {
    return null;
  }

  return {
    profileVisibility: settings.profileVisibility,
    lastSeen: settings.lastSeen,
    readReceipts: settings.readReceipts,
    onlineStatus: settings.onlineStatus,
    groupsPermission: settings.groupsPermission,
  };
}

export function canViewProfileDetails(visibility: ProfileVisibility, isContact: boolean): boolean {
  return visibility === 'everyone' || (visibility === 'contacts' && isContact);
}

export function canBeAddedToGroup(permission: GroupPermission, isContact: boolean): boolean {
  return permission === 'everyone' || (permission === 'contacts' && isContact);
}
