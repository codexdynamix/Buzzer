export type RateLimitResult = {
  allowed: boolean;
  retryAfterSeconds: number;
};

/**
 * Decodes the `iat` (issued at) claim of a JWT without verifying the signature.
 * Callers must ONLY use this AFTER the token has already been verified by auth.
 */
export function decodeJwtIssuedAtMs(token: string): number | null {
  if (typeof token !== 'string') return null;
  const parts = token.split('.');
  if (parts.length !== 3) return null;
  try {
    const base64 = parts[1].replace(/-/g, '+').replace(/_/g, '/');
    const padded = base64 + '='.repeat((4 - (base64.length % 4)) % 4);
    const json = Buffer.from(padded, 'base64').toString('utf8');
    const payload = JSON.parse(json) as { iat?: unknown };
    if (typeof payload.iat !== 'number' || !Number.isFinite(payload.iat)) return null;
    return payload.iat * 1000;
  } catch {
    return null;
  }
}

/**
 * Returns true if a verified token was issued before the user's `sessionsRevokedAt` timestamp.
 */
export function isTokenRevokedByTimestamp(token: string, sessionsRevokedAt?: string): boolean {
  if (!sessionsRevokedAt) return false;
  const revokedMs = Date.parse(sessionsRevokedAt);
  if (!Number.isFinite(revokedMs)) return false;
  const issuedAtMs = decodeJwtIssuedAtMs(token);
  if (issuedAtMs === null) return false;
  // Allow 1-second skew protection so a session created immediately after revocation is not falsely blocked.
  return issuedAtMs + 1000 < revokedMs;
}

/**
 * Checks whether a staff member may moderate or view items in the given vertical.
 * Superadmins and staff with an empty/unset `moderationVerticals` list can access all verticals.
 */
export function isVerticalAllowedForStaff(
  staffRole: string | undefined,
  moderationVerticals: string[] | undefined,
  vertical: string,
): boolean {
  if (staffRole === 'superadmin') return true;
  if (!Array.isArray(moderationVerticals) || moderationVerticals.length === 0) return true;
  return moderationVerticals.includes(vertical);
}

/**
 * Safely renders `{{variable}}` placeholders in a notification template.
 */
export function renderNotificationTemplate(
  template: string,
  variables: Record<string, string | number | undefined>,
): string {
  return template.replace(/\{\{\s*([a-zA-Z0-9_]+)\s*\}\}/g, (_match, key: string) => {
    const value = variables[key];
    return value === undefined || value === null ? '' : String(value);
  });
}

/**
 * Validates that a URL is either an http(s) URL or a single-slash relative path.
 */
export function isSafeHttpUrl(url: string): boolean {
  if (!url) return true;
  if (url.startsWith('/')) return !url.startsWith('//');
  try {
    const parsed = new URL(url);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

/**
 * Neutralizes spreadsheet formula injection and properly escapes CSV cells.
 */
export function sanitizeCsvCell(value: unknown): string {
  const raw = value === null || value === undefined ? '' : String(value);
  const safe = /^[=+\-@\t\r]/.test(raw) ? `'${raw}` : raw;
  return `"${safe.replace(/"/g, '""')}"`;
}

/**
 * Paginates an array safely with bounded page/limit values.
 */
export function paginateItems<T>(
  items: T[],
  pageRaw: unknown,
  limitRaw: unknown,
  defaultLimit = 100,
  maxLimit = 500,
): { items: T[]; total: number; page: number; limit: number; pageCount: number } {
  const limitNum = Number(limitRaw);
  const limit = Number.isFinite(limitNum) && limitNum > 0
    ? Math.min(maxLimit, Math.floor(limitNum))
    : defaultLimit;
  const total = items.length;
  const pageCount = Math.max(1, Math.ceil(total / limit));
  const pageNum = Number(pageRaw);
  const page = Number.isFinite(pageNum) && pageNum >= 1
    ? Math.min(pageCount, Math.floor(pageNum))
    : 1;
  const start = (page - 1) * limit;
  return {
    items: items.slice(start, start + limit),
    total,
    page,
    limit,
    pageCount,
  };
}

/**
 * Lightweight in-memory sliding-window rate limiter keyed by an arbitrary string.
 */
export function createSlidingWindowRateLimiter(options: { max: number; windowMs: number }) {
  const buckets = new Map<string, number[]>();

  return {
    check(key: string, now = Date.now()): RateLimitResult {
      const cutoff = now - options.windowMs;
      const timestamps = (buckets.get(key) ?? []).filter(ts => ts > cutoff);
      if (timestamps.length >= options.max) {
        const retryAfterSeconds = Math.max(1, Math.ceil((timestamps[0] + options.windowMs - now) / 1000));
        buckets.set(key, timestamps);
        return { allowed: false, retryAfterSeconds };
      }
      timestamps.push(now);
      buckets.set(key, timestamps);
      // Opportunistic pruning if map grows large.
      if (buckets.size > 5000) {
        for (const [k, list] of buckets.entries()) {
          if (list.every(ts => ts <= cutoff)) buckets.delete(k);
        }
      }
      return { allowed: true, retryAfterSeconds: 0 };
    },
    middleware(prefix: string) {
      return (req: any, res: any, next: any) => {
        const key = `${prefix}:${req.actorUserId || req.user?.userId || req.ip || 'anon'}`;
        const result = this.check(key);
        if (!result.allowed) {
          res.setHeader('Retry-After', String(result.retryAfterSeconds));
          return res.status(429).json({
            success: false,
            message: `Too many requests. Try again in ${result.retryAfterSeconds}s.`,
          });
        }
        next();
      };
    },
  };
}
