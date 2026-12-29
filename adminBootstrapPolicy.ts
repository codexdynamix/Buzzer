export type FirstAdminBootstrapBlockReason =
  | 'setup_disabled'
  | 'email_unverified'
  | 'email_not_authorized'
  | 'already_configured'
  | 'already_claimed'
  | 'account_not_eligible';

export type FirstAdminBootstrapRequest = {
  configuredEmail: string;
  authenticatedEmail: string;
  emailConfirmed: boolean;
  profileRole: string;
  hasSuperadmin: boolean;
  claimantUserId?: string;
  userId: string;
};

export function getFirstAdminBootstrapBlockReason(
  request: FirstAdminBootstrapRequest,
): FirstAdminBootstrapBlockReason | null {
  if (!request.configuredEmail) return 'setup_disabled';
  if (!request.emailConfirmed) return 'email_unverified';
  if (request.authenticatedEmail.trim().toLowerCase() !== request.configuredEmail.trim().toLowerCase()) {
    return 'email_not_authorized';
  }
  if (request.hasSuperadmin) return 'already_configured';
  if (request.claimantUserId && request.claimantUserId !== request.userId) return 'already_claimed';
  if (request.profileRole !== 'user') return 'account_not_eligible';
  return null;
}
