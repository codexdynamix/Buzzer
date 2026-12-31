import React, { createContext, useContext, useState, useEffect, ReactNode, useMemo, useCallback } from 'react';
import { toast } from 'sonner';
import { realAuthAPI } from '@/services/authService';
import { adminAPI, authAPI } from '@/services/apiService';
import { ApiRequestError } from '@/services/apiErrors';
import { getSupabaseClient, isSupabaseConfigured } from '@/lib/supabase';
import { isStaffRole, type AccountViewAccessLevel, type StaffRole } from '@/config/adminAccess';

const ACCOUNT_VIEW_TOKEN_KEY = 'buzzer-account-view-token';
const ACCOUNT_VIEW_ACTOR_KEY = 'buzzer-account-view-actor';
const ACCOUNT_VIEW_RETURN_PATH_KEY = 'buzzer-account-view-return-path';
const ACCOUNT_VIEW_EXPIRES_AT_KEY = 'buzzer-account-view-expires-at';

function clearAccountViewStorage() {
  sessionStorage.removeItem(ACCOUNT_VIEW_TOKEN_KEY);
  sessionStorage.removeItem(ACCOUNT_VIEW_ACTOR_KEY);
  sessionStorage.removeItem(ACCOUNT_VIEW_RETURN_PATH_KEY);
  sessionStorage.removeItem(ACCOUNT_VIEW_EXPIRES_AT_KEY);
}

type User = {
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

interface AuthContextType {
  user: User | null;
  isLoading: boolean;
  isAuthenticated: boolean;
  isAdmin: boolean;
  signIn: (user: User) => void;
  signOut: () => void;
  refreshUser: () => Promise<void>;
  addAdmin: (email: string, staffRole: StaffRole) => Promise<void>;
  updateUser: (updates: Partial<User>) => void;
  isAccountView: boolean;
  accountViewActor: User | null;
  accountViewExpiresAt: string | null;
  startAccountView: (targetUserId: string, reason: string, returnPath: string) => Promise<void>;
  stopAccountView: (expired?: boolean) => Promise<string | null>;
}

const defaultAuthContext: AuthContextType = {
  user: null,
  isLoading: true,
  isAuthenticated: false,
  isAdmin: false,
  signIn: () => {},
  signOut: () => {},
  refreshUser: async () => {},
  addAdmin: async () => {},
  updateUser: () => {},
  isAccountView: false,
  accountViewActor: null,
  accountViewExpiresAt: null,
  startAccountView: async () => {},
  stopAccountView: async () => null,
};

const AuthContext = createContext<AuthContextType>(defaultAuthContext);

export const useAuth = () => useContext(AuthContext);

export const AuthProvider: React.FC<{ children: ReactNode }> = ({ children }) => {
  const [user, setUser] = useState<User | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isAccountView, setIsAccountView] = useState(() => Boolean(sessionStorage.getItem(ACCOUNT_VIEW_TOKEN_KEY)));
  const [accountViewActor, setAccountViewActor] = useState<User | null>(() => {
    try {
      const savedActor = sessionStorage.getItem(ACCOUNT_VIEW_ACTOR_KEY);
      return savedActor ? JSON.parse(savedActor) as User : null;
    } catch {
      return null;
    }
  });
  const [accountViewExpiresAt, setAccountViewExpiresAt] = useState<string | null>(
    () => sessionStorage.getItem(ACCOUNT_VIEW_EXPIRES_AT_KEY),
  );

  const handleDeactivatedAccount = useCallback((error: unknown) => {
    if (!(error instanceof ApiRequestError) || error.code !== 'account_deactivated') return false;
    localStorage.removeItem('auth_token');
    localStorage.removeItem('user');
    setUser(null);
    toast.error(error.message);
    void getSupabaseClient().auth.signOut({ scope: 'local' });
    return true;
  }, []);

  useEffect(() => {
    if (!isSupabaseConfigured()) {
      localStorage.removeItem('auth_token');
      localStorage.removeItem('user');
      clearAccountViewStorage();
      setIsLoading(false);
      return;
    }

    let active = true;
    const client = getSupabaseClient();
    const { data: { subscription } } = client.auth.onAuthStateChange((_event, session) => {
      if (!active) return;
      if (!session) {
        localStorage.removeItem('auth_token');
        localStorage.removeItem('user');
        clearAccountViewStorage();
        setUser(null);
        setIsAccountView(false);
        setAccountViewActor(null);
        setAccountViewExpiresAt(null);
        setIsLoading(false);
        return;
      }

      const accountViewToken = sessionStorage.getItem(ACCOUNT_VIEW_TOKEN_KEY);
      if (accountViewToken) {
        localStorage.setItem('auth_token', accountViewToken);
        setIsAccountView(true);
        setAccountViewExpiresAt(sessionStorage.getItem(ACCOUNT_VIEW_EXPIRES_AT_KEY));
        try {
          const savedActor = sessionStorage.getItem(ACCOUNT_VIEW_ACTOR_KEY);
          setAccountViewActor(savedActor ? JSON.parse(savedActor) as User : null);
        } catch {
          setAccountViewActor(null);
        }
        setIsLoading(true);
        void realAuthAPI.getCurrentUser(accountViewToken)
          .then(response => {
            if (!active || !response.user) return;
            setUser(response.user);
          })
          .catch(async error => {
            if (!active) return;
            console.error('Could not restore the account-view session:', error);
            clearAccountViewStorage();
            localStorage.setItem('auth_token', session.access_token);
            setIsAccountView(false);
            setAccountViewActor(null);
            setAccountViewExpiresAt(null);
            try {
              const response = await realAuthAPI.getCurrentUser(session.access_token);
              if (active && response.user) setUser(response.user);
            } catch (restoreError) {
              console.error('Could not restore the staff account after account view:', restoreError);
              if (active) setUser(null);
            }
            toast.error('Account view could not be restored; your staff session is active again.');
          })
          .finally(() => {
            if (active) setIsLoading(false);
          });
        return;
      }

      localStorage.setItem('auth_token', session.access_token);
      const sessionUser = {
        id: session.user.id,
        email: session.user.email,
        name: typeof session.user.user_metadata.name === 'string'
          ? session.user.user_metadata.name
          : session.user.email?.split('@')[0] ?? 'Buzzer user',
        role: 'user',
      };
      setUser(sessionUser);
      setIsLoading(true);

      void realAuthAPI.getCurrentUser(session.access_token)
        .then(response => {
          if (!active || !response.user) return;
          setUser(response.user);
          localStorage.setItem('user', JSON.stringify(response.user));
        })
        .catch(error => {
          if (handleDeactivatedAccount(error)) return;
          console.error('Unable to load the Supabase user profile:', error);
        })
        .finally(() => {
          if (active) setIsLoading(false);
        });
    });

    return () => {
      active = false;
      subscription.unsubscribe();
    };
  }, [handleDeactivatedAccount]);

  const signIn = useCallback((userData: User) => {
    localStorage.setItem('user', JSON.stringify(userData));
    setUser(userData);
    toast.success(`Welcome, ${userData.name}!`);
  }, []);

  const startAccountView = useCallback(async (targetUserId: string, reason: string, returnPath: string) => {
    if (!user || isAccountView) throw new Error('A staff session is required to start account view');
    const accountView = await adminAPI.startAccountView(targetUserId, reason);
    sessionStorage.setItem(ACCOUNT_VIEW_TOKEN_KEY, accountView.token);
    sessionStorage.setItem(ACCOUNT_VIEW_ACTOR_KEY, JSON.stringify(user));
    sessionStorage.setItem(ACCOUNT_VIEW_RETURN_PATH_KEY, returnPath);
    sessionStorage.setItem(ACCOUNT_VIEW_EXPIRES_AT_KEY, accountView.expiresAt);
    localStorage.setItem('auth_token', accountView.token);
    localStorage.removeItem('user');
    setAccountViewActor(user);
    setAccountViewExpiresAt(accountView.expiresAt);
    setIsAccountView(true);
    setUser(accountView.user);
  }, [isAccountView, user]);

  const stopAccountView = useCallback(async (expired = false) => {
    if (!isAccountView) return null;
    const token = sessionStorage.getItem(ACCOUNT_VIEW_TOKEN_KEY);
    const expiresAt = sessionStorage.getItem(ACCOUNT_VIEW_EXPIRES_AT_KEY);
    const returnPath = sessionStorage.getItem(ACCOUNT_VIEW_RETURN_PATH_KEY);
    const hasExpired = expired || (expiresAt !== null && Date.parse(expiresAt) <= Date.now());
    let auditFailed = false;
    if (token && !hasExpired) {
      try {
        await realAuthAPI.endAccountView(token);
      } catch (error) {
        console.error('Could not record account-view exit:', error);
        auditFailed = true;
      }
    }

    clearAccountViewStorage();
    try {
      const { data, error } = await getSupabaseClient().auth.getSession();
      if (error) throw error;
      const session = data.session;
      if (session) {
        localStorage.setItem('auth_token', session.access_token);
        const response = await realAuthAPI.getCurrentUser(session.access_token);
        setUser(response.user);
        localStorage.setItem('user', JSON.stringify(response.user));
      } else {
        localStorage.removeItem('auth_token');
        localStorage.removeItem('user');
        setUser(null);
      }
    } catch (error) {
      console.error('Could not restore the staff session after account view:', error);
      localStorage.removeItem('auth_token');
      localStorage.removeItem('user');
      setUser(null);
      toast.error('Account view ended, but your staff session could not be restored. Sign in again.');
    } finally {
      setIsAccountView(false);
      setAccountViewActor(null);
      setAccountViewExpiresAt(null);
    }

    if (hasExpired) {
      toast.info('The account-view session expired; returned to your staff account.');
    } else if (auditFailed) {
      toast.error('Account view ended, but the exit could not be added to the audit log.');
    } else {
      toast.success('Returned to your staff account');
    }
    return returnPath;
  }, [isAccountView]);

  useEffect(() => {
    if (!isAccountView) return;
    const expiresAt = accountViewExpiresAt ? Date.parse(accountViewExpiresAt) : Number.NaN;
    const delay = Number.isFinite(expiresAt) ? Math.max(0, expiresAt - Date.now()) : 0;
    const timer = window.setTimeout(() => {
      void stopAccountView(true).then(returnPath => {
        window.location.replace(returnPath || '/admin');
      });
    }, delay);
    return () => window.clearTimeout(timer);
  }, [accountViewExpiresAt, isAccountView, stopAccountView]);

  const updateUser = useCallback((updates: Partial<User>) => {
    setUser(prev => {
      if (!prev) return prev;
      const updated = { ...prev, ...updates };
      if (!isAccountView) localStorage.setItem('user', JSON.stringify(updated));
      return updated;
    });
  }, [isAccountView]);

  const signOut = useCallback(async () => {
    if (isAccountView) {
      const returnPath = await stopAccountView();
      if (returnPath) window.location.replace(returnPath);
      return;
    }
    try {
      await realAuthAPI.logout();
      localStorage.removeItem('user');
      localStorage.removeItem('auth_token');
      localStorage.removeItem('mock_user');
      setUser(null);
      toast.success('Signed out successfully');
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Unable to sign out');
    }
  }, [isAccountView, stopAccountView]);

  const refreshUser = useCallback(async () => {
    try {
      const accountViewToken = sessionStorage.getItem(ACCOUNT_VIEW_TOKEN_KEY);
      const response = await realAuthAPI.getCurrentUser(accountViewToken ?? undefined);
      if (response?.user) {
        setUser(response.user);
        if (!accountViewToken) localStorage.setItem('user', JSON.stringify(response.user));
      }
    } catch (error) {
      if (!handleDeactivatedAccount(error)) {
        console.error('Unable to refresh the authenticated user profile:', error);
      }
    }
  }, [handleDeactivatedAccount]);

  const addAdmin = useCallback(async (email: string, staffRole: StaffRole) => {
    const result = await authAPI.addAdmin(email, staffRole);
    toast.success(
      result.invitationSent
        ? `Invitation sent to ${email}`
        : result.setupPending
          ? `Staff access prepared for ${email}; access will link when they sign in`
          : `${email} is now an admin`,
    );
  }, []);

  const isAdmin = useMemo(
    () => user?.role === 'admin' && isStaffRole(user.staffRole),
    [user]
  );

  const value = useMemo(
    () => ({
      user,
      isLoading,
      isAuthenticated: !!user,
      isAdmin,
      signIn,
      signOut,
      refreshUser,
      addAdmin,
      updateUser,
      isAccountView,
      accountViewActor,
      accountViewExpiresAt,
      startAccountView,
      stopAccountView,
    }),
    [
      user,
      isLoading,
      isAdmin,
      signIn,
      signOut,
      refreshUser,
      addAdmin,
      updateUser,
      isAccountView,
      accountViewActor,
      accountViewExpiresAt,
      startAccountView,
      stopAccountView,
    ]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
};
