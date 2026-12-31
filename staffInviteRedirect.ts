type StaffInviteRedirectOptions = {
  configuredAppUrl?: string;
  requestOrigin?: string;
  requestHost?: string;
  allowedOrigins: string[];
  production: boolean;
};

export function resolveStaffInviteRedirectTo({
  configuredAppUrl,
  requestOrigin,
  requestHost,
  allowedOrigins,
  production,
}: StaffInviteRedirectOptions): string | null {
  const configuredOrigin = configuredAppUrl?.trim();
  const requestedOrigin = requestOrigin?.trim();
  const candidate = configuredOrigin || requestedOrigin;
  if (!candidate) return null;

  try {
    const url = new URL(candidate);
    if (
      !['https:', 'http:'].includes(url.protocol) ||
      url.username ||
      url.password ||
      url.pathname !== '/' ||
      url.search ||
      url.hash ||
      (production && url.protocol !== 'https:')
    ) {
      return null;
    }

    if (!configuredOrigin) {
      const requestHostMatches = Boolean(
        requestedOrigin &&
        requestHost &&
        new URL(requestedOrigin).host.toLowerCase() === requestHost.toLowerCase(),
      );
      const isAllowedOrigin = allowedOrigins.some((allowedOrigin) => {
        try {
          return new URL(allowedOrigin).origin === url.origin;
        } catch {
          return false;
        }
      });
      if (!requestHostMatches && !isAllowedOrigin) return null;
    }

    return new URL('/auth/reset-password', url.origin).toString();
  } catch {
    return null;
  }
}
