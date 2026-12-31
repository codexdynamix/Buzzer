import { createClient, type User as SupabaseUser } from '@supabase/supabase-js';
import { getSupabaseAnonKey, getSupabaseClient, getSupabaseUrl } from '@/lib/supabase';
import type { AccountViewAccessLevel, StaffRole } from '@/config/adminAccess';
import { ApiRequestError } from './apiErrors';

const API_BASE = '/api';
export const PENDING_EMAIL_CONFIRMATION_KEY = 'buzzer-pending-email-confirmation';

export type AuthUser = {
  id: string;
  phoneNumber?: string;
  name: string;
  profileImageUrl?: string;
  email?: string;
  role?: string;
  staffRole?: StaffRole;
  accountViewAccess?: AccountViewAccessLevel;
  sellerModeEnabled?: boolean;
  staffTitle?: string;
  bio?: string;
  location?: string;
  contactPhone?: string;
  whatsapp?: boolean;
  viber?: boolean;
  telegram?: boolean;
  signal?: boolean;
  messenger?: boolean;
  storeName?: string;
  storeSlug?: string;
  storeTagline?: string;
  storeDescription?: string;
  storeLogoUrl?: string;
  storeBannerUrl?: string;
  storeWebsite?: string;
  storeContactPhone?: string;
  storeEmail?: string;
};

function mapAuthUser(user: SupabaseUser): AuthUser {
  const metadata = user.user_metadata ?? {};
  return {
    id: user.id,
    email: user.email,
    name: typeof metadata.name === 'string' && metadata.name.trim()
      ? metadata.name
      : user.email?.split('@')[0] ?? 'Buzzer user',
    role: 'user',
    profileImageUrl: typeof metadata.profileImageUrl === 'string' ? metadata.profileImageUrl : undefined,
  };
}

async function apiCall<T>(path: string, method: string, body?: unknown, token?: string): Promise<T> {
  const accessToken = token ?? localStorage.getItem('auth_token');
  const response = await fetch(`${API_BASE}${path}`, {
    method,
    headers: {
      'Content-Type': 'application/json',
      ...(accessToken ? { Authorization: `Bearer ${accessToken}` } : {}),
    },
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  const contentType = response.headers.get('content-type') || '';
  const data = contentType.includes('application/json') ? await response.json() : null;
  if (!response.ok) {
    throw new ApiRequestError(data?.message || `Request failed (${response.status})`, data?.code, response.status);
  }
  if (!data) throw new Error('The server returned an invalid response');
  return data as T;
}

export const realAuthAPI = {
  async emailSignup(email: string, password: string, name: string, emailRedirectTo?: string) {
    const normalizedEmail = email.trim().toLowerCase();
    const { data, error } = await getSupabaseClient().auth.signUp({
      email: normalizedEmail,
      password,
      options: {
        data: { name: name.trim() },
        emailRedirectTo: emailRedirectTo ?? `${window.location.origin}/auth?email_verified=1`,
      },
    });
    if (error) throw error;
    if (!data.user) throw new Error('Supabase did not return a user after signup');
    if (data.session) {
      localStorage.removeItem(PENDING_EMAIL_CONFIRMATION_KEY);
    } else {
      localStorage.setItem(PENDING_EMAIL_CONFIRMATION_KEY, normalizedEmail);
    }
    return {
      token: data.session?.access_token ?? null,
      user: mapAuthUser(data.user),
      requiresEmailConfirmation: !data.session,
    };
  },

  async verifySignupOtp(email: string, token: string) {
    const verificationClient = createClient(getSupabaseUrl(), getSupabaseAnonKey(), {
      auth: { autoRefreshToken: false, persistSession: false, detectSessionInUrl: false },
    });
    const { data, error } = await verificationClient.auth.verifyOtp({
      email: email.trim().toLowerCase(),
      token: token.trim(),
      type: 'signup',
    });
    if (error) throw error;
    if (!data.user) throw new Error('Buzzer did not return a confirmed account');
    return { user: mapAuthUser(data.user) };
  },

  async resendSignupVerification(email: string) {
    const { error } = await getSupabaseClient().auth.resend({
      type: 'signup',
      email: email.trim().toLowerCase(),
      options: {
        emailRedirectTo: `${window.location.origin}/auth?email_verified=1`,
      },
    });
    if (error) throw error;
  },

  async emailLogin(email: string, password: string) {
    const normalizedEmail = email.trim().toLowerCase();
    const { data, error } = await getSupabaseClient().auth.signInWithPassword({
      email: normalizedEmail,
      password,
    });
    if (error) throw error;
    if (!data.user || !data.session) throw new Error('Supabase did not return an authenticated session');
    if (localStorage.getItem(PENDING_EMAIL_CONFIRMATION_KEY) === normalizedEmail) {
      localStorage.removeItem(PENDING_EMAIL_CONFIRMATION_KEY);
    }
    return {
      token: data.session.access_token,
      user: mapAuthUser(data.user),
      requiresEmailConfirmation: false,
    };
  },

  async getCurrentUser(accessToken?: string) {
    const token = accessToken ?? (await getSupabaseClient().auth.getSession()).data.session?.access_token;
    if (!token) throw new Error('No active Supabase session');
    return apiCall<{ success: boolean; user: AuthUser }>('/auth/me', 'GET', undefined, token);
  },

  async logout() {
    const { error } = await getSupabaseClient().auth.signOut();
    if (error) throw error;
  },

  endAccountView: (token: string) =>
    apiCall<{ success: boolean }>('/account-view/end', 'POST', {}, token),

  async sendPasswordReset(email: string) {
    const { error } = await getSupabaseClient().auth.resetPasswordForEmail(email.trim().toLowerCase(), {
      redirectTo: `${window.location.origin}/auth/reset-password`,
    });
    if (error) throw error;
  },

  async resetPassword(_token: string, newPassword: string) {
    const client = getSupabaseClient();
    const { error } = await client.auth.updateUser({ password: newPassword });
    if (error) throw error;
    const { error: signOutError } = await client.auth.signOut();
    if (signOutError) throw signOutError;
  },

  updateProfile: (updates: Record<string, unknown>) =>
    apiCall<{ success: boolean; user: AuthUser }>('/users/me', 'PATCH', updates),

  updateSellerMode: (enabled: boolean) =>
    apiCall<{ success: boolean; user: AuthUser }>('/users/me/seller-mode', 'PATCH', { enabled }),

  async changePassword(currentPassword: string, newPassword: string) {
    const client = getSupabaseClient();
    const { data: { user }, error: userError } = await client.auth.getUser();
    if (userError) throw userError;
    if (!user?.email) throw new Error('The current Supabase user has no email address');

    const { error: signInError } = await client.auth.signInWithPassword({
      email: user.email,
      password: currentPassword,
    });
    if (signInError) throw signInError;

    const { error } = await client.auth.updateUser({ password: newPassword });
    if (error) throw error;
  },
};

export { mapAuthUser };
