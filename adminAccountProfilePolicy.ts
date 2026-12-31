export type AdminAccountProfileUpdates = Partial<Record<
  | 'name'
  | 'staffTitle'
  | 'bio'
  | 'location'
  | 'contactPhone'
  | 'profileImageUrl'
  | 'storeName'
  | 'storeSlug'
  | 'storeTagline'
  | 'storeDescription'
  | 'storeLogoUrl'
  | 'storeBannerUrl'
  | 'storeWebsite'
  | 'storeContactPhone'
  | 'storeEmail',
  string
>>;

const FIELD_LIMITS: Record<keyof AdminAccountProfileUpdates, number> = {
  name: 100,
  staffTitle: 100,
  bio: 2000,
  location: 300,
  contactPhone: 300,
  profileImageUrl: 2048,
  storeName: 300,
  storeSlug: 32,
  storeTagline: 300,
  storeDescription: 2000,
  storeLogoUrl: 2048,
  storeBannerUrl: 2048,
  storeWebsite: 300,
  storeContactPhone: 300,
  storeEmail: 300,
};

const URL_FIELDS = new Set<keyof AdminAccountProfileUpdates>([
  'profileImageUrl',
  'storeLogoUrl',
  'storeBannerUrl',
  'storeWebsite',
]);

export function validateAdminAccountProfileUpdate(input: unknown): {
  updates?: AdminAccountProfileUpdates;
  error?: string;
} {
  if (!input || typeof input !== 'object' || Array.isArray(input)) {
    return { error: 'Provide profile fields to update' };
  }

  const entries = Object.entries(input);
  if (!entries.length) return { error: 'Provide at least one profile field to update' };
  const updates: AdminAccountProfileUpdates = {};

  for (const [rawKey, rawValue] of entries) {
    if (!Object.hasOwn(FIELD_LIMITS, rawKey)) {
      return { error: `Profile field "${rawKey}" cannot be updated here` };
    }
    if (typeof rawValue !== 'string') {
      return { error: `${rawKey} must be text` };
    }

    const key = rawKey as keyof AdminAccountProfileUpdates;
    const value = rawValue.trim();
    if (value.length > FIELD_LIMITS[key]) return { error: `${rawKey} is too long` };
    if (key === 'name' && value.length < 2) return { error: 'Name must be at least 2 characters' };
    if (key === 'storeSlug' && value && !/^[a-z0-9](?:[a-z0-9-]{1,30}[a-z0-9])?$/.test(value)) {
      return { error: 'Store URL must be 3–32 lowercase letters, numbers, or hyphens' };
    }
    if (key === 'storeEmail' && value && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value)) {
      return { error: 'Store email must be valid' };
    }
    if (URL_FIELDS.has(key) && value) {
      try {
        const url = new URL(value);
        if (url.protocol !== 'https:' && url.protocol !== 'http:') {
          return { error: `${rawKey} must use http or https` };
        }
      } catch {
        return { error: `${rawKey} must be a valid URL` };
      }
    }
    updates[key] = value;
  }

  return { updates };
}
