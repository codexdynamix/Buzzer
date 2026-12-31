type StaffAuthUser = { id: string } | null;
type StaffAuthError = {
  code?: string | null;
  status?: number | null;
  message: string;
} | null;
type StaffAuthResult = {
  data: { user: StaffAuthUser };
  error: StaffAuthError;
};

type StaffAuthAdmin = {
  inviteUserByEmail(
    email: string,
    options: { data: { name: string }; redirectTo: string },
  ): Promise<StaffAuthResult>;
  createUser(attributes: {
    email: string;
    password: string;
    email_confirm: true;
    user_metadata: { name: string };
  }): Promise<StaffAuthResult>;
  updateUserById(
    id: string,
    attributes: {
      password: string;
      email_confirm: true;
      user_metadata: { name: string };
    },
  ): Promise<StaffAuthResult>;
};

type StaffAuthProvisioning =
  | {
      mode: 'invite';
      email: string;
      name: string;
      redirectTo: string;
    }
  | {
      mode: 'password';
      email: string;
      name: string;
      password: string;
      existingUserId?: string;
    };

export function getStaffPasswordValidationError(password: unknown): string | null {
  if (typeof password !== 'string' || password.length < 8) {
    return 'Set an initial password with at least 8 characters';
  }
  if (Buffer.byteLength(password, 'utf8') > 72) {
    return 'Initial passwords must be 72 bytes or fewer';
  }
  return null;
}

export function provisionStaffAuthAccount(
  authAdmin: StaffAuthAdmin,
  provisioning: StaffAuthProvisioning,
): Promise<StaffAuthResult> {
  if (provisioning.mode === 'invite') {
    return authAdmin.inviteUserByEmail(provisioning.email, {
      data: { name: provisioning.name },
      redirectTo: provisioning.redirectTo,
    });
  }

  const attributes = {
    password: provisioning.password,
    email_confirm: true as const,
    user_metadata: { name: provisioning.name },
  };
  return provisioning.existingUserId
    ? authAdmin.updateUserById(provisioning.existingUserId, attributes)
    : authAdmin.createUser({
        email: provisioning.email,
        ...attributes,
      });
}
