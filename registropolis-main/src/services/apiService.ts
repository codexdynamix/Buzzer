import { toast } from 'sonner';
import type { CreateReelPayload, ReelComment, ReelRecord, UploadedReelMedia } from '@/types/reelTypes';
import type { AdminStaffMember, UserRestriction } from '@/types/adminTypes';
import type { AccountViewAccessLevel, StaffRole } from '@/config/adminAccess';
import type { AuthUser } from './authService';
import { getSupabaseClient } from '@/lib/supabase';
import { ApiRequestError } from './apiErrors';
import type { AccountPrivacySettings } from '@/types/privacySettings';

type ApiSuccessResponse<T> = {
  success: boolean;
  message: string;
  invitationSent?: boolean;
  passwordSet?: boolean;
  setupPending?: boolean;
  total?: number;
  filteredTotal?: number;
  page?: number;
  pageCount?: number;
  counts?: Record<'staff' | 'sellers' | 'customers' | 'needs-attention' | 'deactivated' | 'other', number>;
  data?: T;
  settings?: T;
  contacts?: T[];
  blockedContacts?: T[];
  blockedContact?: T;
  businesses?: T;
  advertisements?: T;
  kpis?: {
    totalUsers: number;
    activeListings: number;
    pendingModeration: number;
    pendingVerifications: number;
    openTickets: number;
    sponsoredBusinesses: number;
    ticketsAging24h: number;
    ticketsAging72h: number;
    overdueFollowUps: number;
    health: {
      status: 'healthy' | 'degraded';
      database: 'supabase' | 'local';
      authConfigured: boolean;
      sockets: string;
      uptimeSeconds: number;
      checkedAt: string;
    };
    dailyUsage: Array<{ date: string; pageViews: number; actions: number }>;
  };
  analytics?: unknown;
  orders?: unknown;
  order?: unknown;
  store?: unknown;
  listings?: unknown;
  promotionEndAt?: unknown;
  results?: Array<{ type: string; id: string; label: string; detail?: string; href: string }>;
  items?: unknown;
  merchants?: unknown;
  requests?: unknown;
  modifiedCount?: number;
  modifiedIds?: string[];
  failedIds?: string[];
  tagLimitIds?: string[];
  sentIds?: string[];
  skippedIds?: string[];
  consent?: 'unknown' | 'opted-in' | 'opted-out';
  isSponsored?: boolean;
  account?: { id: string; name: string; email?: string; role: string; createdAt: string };
  timeline?: Array<{ id: string; type: string; timestamp: string; summary: string; status: string }>;
  user?: any;
  token?: string;
  expiresAt?: string;
  messages?: any[];
  groups?: any[];
  stories?: any[];
  reels?: ReelRecord[];
  reel?: ReelRecord;
  customers?: Array<{ id: string; name: string; profileImageUrl?: string; createdAt: string }>;
  media?: UploadedReelMedia;
  upload?: UploadedReelMedia;
  comments?: ReelComment[];
  comment?: ReelComment;
  liked?: boolean;
  saved?: boolean;
  likes?: number;
  application?: any;
  applications?: any[];
  stats?: any;
  staff?: AdminStaffMember[];
  restrictions?: UserRestriction[];
  profile?: T;
  notes?: unknown[];
  tasks?: unknown[];
  summary?: Record<string, number>;
  insights?: {
    newAccounts30d: number;
    activeAccounts30d: number;
    repeatBuyers: number;
    inquiryToOrderRate: number | null;
    openFollowUps: number;
    overdueFollowUps: number;
    optedInAccounts: number;
    segmentCounts: Record<string, number>;
    monthlyRegistrations: Array<{ month: string; count: number }>;
  };
};

const getAuthHeader = (): Record<string, string> => {
  const token = localStorage.getItem('auth_token');
  return token ? { Authorization: `Bearer ${token}` } : {};
};

export const apiRequest = async <T = any>(
  endpoint: string,
  method: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE' = 'GET',
  data?: any,
  requiresAuth: boolean = true,
  signal?: AbortSignal
): Promise<ApiSuccessResponse<T>> => {
  if (requiresAuth && !localStorage.getItem('auth_token')) {
    throw new Error('Authentication required');
  }
  try {
    const response = await fetch(`/api${endpoint}`, {
      method,
      headers: { 'Content-Type': 'application/json', ...getAuthHeader() },
      body: data !== undefined ? JSON.stringify(data) : undefined,
      signal,
    });
    const json = await response.json();
    if (!response.ok) {
      throw new ApiRequestError(json.message || `HTTP ${response.status}`, json.code, response.status);
    }
    return json;
  } catch (error) {
    if (error instanceof Error && error.message !== 'Authentication required') {
      toast.error(error.message);
    }
    throw error;
  }
};

export const authAPI = {
  getCurrentUser: () => apiRequest('/auth/me'),
  refreshToken: () => apiRequest('/auth/refresh-token', 'POST'),
  logout: () => apiRequest('/auth/logout', 'POST'),
  addAdmin: (email: string, staffRole?: string) =>
    apiRequest('/admin/users/add-admin', 'POST', {
      email,
      name: email.split('@')[0],
      role: 'admin',
      staffRole,
    }),
};

export type AdminAccountProfileUpdate = Partial<Record<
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

export type AdminAccountProfileData = {
  account: {
    id: string;
    name: string;
    email?: string;
    phoneNumber?: string;
    role: string;
    sellerModeEnabled?: boolean;
    staffRole?: string;
    accountViewAccess?: AccountViewAccessLevel;
    staffTitle?: string;
    staffSetupPending?: boolean;
    createdAt?: string;
    deletedAt?: string;
    profileImageUrl?: string;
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
  accountType: 'staff' | 'seller' | 'customer';
  summary: {
    listings: number;
    buyerOrders: number;
    sellerOrders: number;
    supportTickets: number;
    activeRestrictions: number;
  };
  listings: Array<{ id: string; section: string; title: string; status: string; createdAt?: string }>;
  businesses: Array<{
    id: string;
    name: string;
    category?: string;
    location?: string;
    description?: string;
    phone?: string;
    email?: string;
    website?: string;
    image?: string;
    verified?: boolean;
    isSponsored?: boolean;
    createdAt?: string;
  }>;
  restrictions: Array<{
    id: string;
    type: string;
    reason: string;
    status: string;
    startDate?: string;
    endDate?: string;
  }>;
};

export const adminAPI = {
  async startAccountView(userId: string, reason: string) {
    const response = await apiRequest<{ user: AuthUser }>(
      `/admin/users/${encodeURIComponent(userId)}/account-view`,
      'POST',
      { reason },
    );
    if (
      typeof response.token !== 'string' ||
      typeof response.expiresAt !== 'string' ||
      !response.user ||
      typeof response.user.id !== 'string'
    ) {
      throw new Error('The server returned an invalid account-view session');
    }
    return {
      token: response.token,
      expiresAt: response.expiresAt,
      user: response.user,
    };
  },
  updateAccountViewAccess: (userId: string, accessLevel: AccountViewAccessLevel) =>
    apiRequest(`/admin/users/${encodeURIComponent(userId)}/account-view-access`, 'PATCH', { accessLevel }),
  updateSellerMode: (userId: string, enabled: boolean) =>
    apiRequest<{ success: boolean; user: AuthUser }>(
      `/admin/users/${encodeURIComponent(userId)}/seller-mode`,
      'PATCH',
      { enabled },
    ),
  async getAccountProfile(userId: string, includePii = false): Promise<AdminAccountProfileData> {
    const response = await apiRequest<AdminAccountProfileData>(
      `/admin/users/${encodeURIComponent(userId)}/profile${includePii ? '?includePii=true' : ''}`,
    );
    if (!response.profile) throw new Error('The server returned an invalid account profile');
    return response.profile;
  },
  updateAccountProfile: (userId: string, update: AdminAccountProfileUpdate) =>
    apiRequest(`/admin/users/${encodeURIComponent(userId)}/profile`, 'PATCH', update),
  getUsers: (query: {
    page: number;
    pageSize: number;
    search: string;
    filter: string;
    sort: string;
    segment?: string;
    tag?: string;
    assignedTo?: string;
    joinedFrom?: string;
    joinedTo?: string;
    includePii: boolean;
  }) => {
    const params = new URLSearchParams({
      page: String(query.page),
      pageSize: String(query.pageSize),
      search: query.search,
      filter: query.filter,
      sort: query.sort,
      segment: query.segment ?? '',
      tag: query.tag ?? '',
      assignedTo: query.assignedTo ?? '',
      joinedFrom: query.joinedFrom ?? '',
      joinedTo: query.joinedTo ?? '',
    });
    if (query.includePii) params.set('includePii', 'true');
    return apiRequest(`/admin/users?${params.toString()}`);
  },
  getCrmInsights: () => apiRequest('/admin/crm/insights'),
  getCrmProfile: (userId: string, includePii = false) =>
    apiRequest(`/admin/users/${encodeURIComponent(userId)}/crm-profile${includePii ? '?includePii=true' : ''}`),
  updateCrmProfile: (userId: string, update: {
    segment?: string;
    tags?: string[];
    assignedTo?: string | null;
    marketingConsent?: 'unknown' | 'opted-in' | 'opted-out';
    consentEvidence?: string;
  }) => apiRequest(`/admin/users/${encodeURIComponent(userId)}/crm-profile`, 'PATCH', update),
  addCrmNote: (userId: string, content: string) =>
    apiRequest(`/admin/users/${encodeURIComponent(userId)}/crm-notes`, 'POST', { content }),
  createCrmTask: (task: {
    userId: string;
    title: string;
    description?: string;
    dueAt: string;
    assignedTo?: string | null;
  }) => apiRequest('/admin/crm/tasks', 'POST', task),
  updateCrmTask: (taskId: string, update: { status?: 'open' | 'completed' | 'canceled'; dueAt?: string }) =>
    apiRequest(`/admin/crm/tasks/${encodeURIComponent(taskId)}`, 'PATCH', update),
  bulkUpdateCrmProfiles: (update: {
    userIds: string[];
    segment?: string;
    tag?: string;
    tagAction?: 'add' | 'remove';
    assignedTo?: string | null;
  }) => apiRequest('/admin/crm/profiles/bulk', 'PATCH', update),
  sendCrmOutreach: (userIds: string[], content: string, campaignId: string) =>
    apiRequest('/admin/crm/outreach', 'POST', { userIds, content, campaignId }),
  async exportUsers(query: {
    filter: string;
    search: string;
    sort: string;
    segment: string;
    tag: string;
    assignedTo: string;
    joinedFrom: string;
    joinedTo: string;
    includePii: boolean;
  }) {
    const params = new URLSearchParams({
      ...query,
      includePii: String(query.includePii),
    });
    const response = await fetch(`/api/admin/users/export?${params.toString()}`, {
      headers: getAuthHeader(),
    });
    if (!response.ok) {
      const body = await response.json();
      throw new ApiRequestError(body.message || `HTTP ${response.status}`, body.code, response.status);
    }
    return response.blob();
  },
  bootstrapFirstSuperadmin: () => apiRequest('/admin/bootstrap', 'POST'),
  getStaff: () => apiRequest('/admin/staff'),
  grantStaffAccess: (
    email: string,
    staffRole: StaffRole,
    name: string,
    deliveryMode: 'invite' | 'password' = 'invite',
    password?: string,
  ) => apiRequest('/admin/users/add-admin', 'POST', {
    email,
    staffRole,
    name,
    deliveryMode,
    ...(password !== undefined ? { password } : {}),
  }),
  updateStaffRole: (userId: string, staffRole: StaffRole) =>
    apiRequest(`/admin/users/${encodeURIComponent(userId)}/role`, 'PATCH', { role: 'admin', staffRole }),
  revokeStaffAccess: (userId: string) =>
    apiRequest(`/admin/users/${encodeURIComponent(userId)}/role`, 'PATCH', { role: 'user', staffRole: null }),
  deactivateUser: (userId: string) =>
    apiRequest(`/admin/users/${encodeURIComponent(userId)}/deactivate`, 'POST'),
  restoreUser: (userId: string) =>
    apiRequest(`/admin/users/${encodeURIComponent(userId)}/restore`, 'POST'),
  getDashboardStats: () => apiRequest('/admin/stats'),
  getMessages: () => apiRequest('/admin/messages'),
  getGroups: () => apiRequest('/admin/groups'),
  addAdminRole: (email: string) =>
    apiRequest('/admin/users/add-admin', 'POST', { email, name: email.split('@')[0] }),
  async getUserTimeline(userId: string, page = 1) {
    const response = await apiRequest(`/admin/users/${encodeURIComponent(userId)}/timeline?page=${page}`);
    return {
      ...response,
      account: response.account!,
      timeline: response.timeline || [],
    };
  },
};

export type AccountContact = {
  id: string;
  name: string;
  profileImageUrl?: string;
  bio?: string;
  location?: string;
  contactPhone?: string;
  whatsapp?: boolean;
  viber?: boolean;
  telegram?: boolean;
  signal?: boolean;
  messenger?: boolean;
  isOnline?: boolean;
  lastSeenAt?: string;
};

export const accountPreferencesAPI = {
  async getPrivacySettings(): Promise<AccountPrivacySettings> {
    const response = await apiRequest<AccountPrivacySettings>('/account/privacy-settings');
    if (!response.settings) throw new Error('The server returned invalid privacy settings');
    return response.settings;
  },
  async savePrivacySettings(settings: AccountPrivacySettings): Promise<AccountPrivacySettings> {
    const response = await apiRequest<AccountPrivacySettings>(
      '/account/privacy-settings',
      'PUT',
      { settings },
    );
    if (!response.settings) throw new Error('The server did not return saved privacy settings');
    return response.settings;
  },
  async getBlockedContacts(): Promise<AccountContact[]> {
    const response = await apiRequest<AccountContact>('/account/blocked-contacts');
    if (!Array.isArray(response.blockedContacts)) throw new Error('The server returned an invalid blocked contacts list');
    return response.blockedContacts;
  },
  async blockContact(userId: string): Promise<AccountContact> {
    const response = await apiRequest<AccountContact>('/account/blocked-contacts', 'POST', { userId });
    if (!response.blockedContact) throw new Error('The server did not return the blocked contact');
    return response.blockedContact;
  },
  unblockContact: (userId: string) =>
    apiRequest(`/account/blocked-contacts/${encodeURIComponent(userId)}`, 'DELETE'),
  getMarketingConsent: () => apiRequest('/account/marketing-consent'),
  setMarketingConsent: (optedIn: boolean) =>
    apiRequest('/account/marketing-consent', 'PUT', { optedIn }),
  async getRestrictions(): Promise<UserRestriction[]> {
    const response = await apiRequest('/account/restrictions');
    if (!Array.isArray(response.restrictions)) throw new Error('The server returned an invalid restrictions list');
    return response.restrictions;
  },
  submitRestrictionAppeal: (restrictionId: string, reason: string) =>
    apiRequest(`/account/restrictions/${encodeURIComponent(restrictionId)}/appeals`, 'POST', { reason }),
};

export const adminCRMAPI = {
  getOverview: (signal?: AbortSignal) => apiRequest('/admin/crm/overview', 'GET', undefined, true, signal),
  search: (query: string, signal?: AbortSignal) =>
    apiRequest(`/admin/search?q=${encodeURIComponent(query)}`, 'GET', undefined, true, signal),
  getModerationQueue: () => apiRequest('/admin/moderation/queue'),
  getListingReports: (status = 'pending') =>
    apiRequest(`/admin/listing-reports?status=${encodeURIComponent(status)}`),
  reviewListingReport: (reportId: string, action: 'dismiss' | 'flag_listing', notes: string) =>
    apiRequest(`/admin/listing-reports/${encodeURIComponent(reportId)}`, 'PATCH', { action, notes }),
  decideModeration: (decision: { listingId: string; decision: 'approve' | 'reject' | 'flag'; reason?: string }) =>
    apiRequest('/admin/moderation/decide', 'POST', decision),
  bulkDecideModeration: (decision: { listingIds: string[]; decision: 'approve' | 'reject' | 'flag' }) =>
    apiRequest('/admin/moderation/bulk-decide', 'POST', decision),
  getMerchants: () => apiRequest('/admin/crm/merchants'),
  getVerifications: () => apiRequest('/admin/verifications'),
  decideVerification: (decision: { requestId: string; decision: 'approved' | 'rejected'; notes: string }) =>
    apiRequest('/admin/verifications/decide', 'POST', decision),
};

export const messagesAPI = {
  getMessages: (chatId: string) => apiRequest(`/messages/${chatId}`),
  sendMessage: (chatId: string, content: string, replyTo?: any) => apiRequest('/messages', 'POST', { chatId, content, replyTo }),
  updateMessageStatus: (messageId: string, status: 'sent' | 'delivered' | 'read') => apiRequest(`/messages/${messageId}/status`, 'PATCH', { status }),
};

export const groupsAPI = {
  getGroups: () => apiRequest('/groups'),
  createGroup: (name: string, members: string[]) => apiRequest('/groups', 'POST', { name, members }),
  getGroupMessages: (groupId: string) => apiRequest(`/groups/${groupId}/messages`),
  sendGroupMessage: (groupId: string, content: string) => apiRequest(`/groups/${groupId}/messages`, 'POST', { content }),
};

export const storiesAPI = {
  getStories: () => apiRequest('/stories'),
  createStory: (media: { type: 'image' | 'video'; url: string }[], content: string) =>
    apiRequest('/stories', 'POST', { media, content }),
  markViewed: (storyId: string) => apiRequest(`/stories/${storyId}/view`, 'PATCH', {}),
};

export const reelsAPI = {
  async getFeed(reelId?: string): Promise<ReelRecord[]> {
    const query = reelId ? `?reel=${encodeURIComponent(reelId)}` : '';
    const response = await apiRequest(`/reels${query}`, 'GET', undefined, false);
    if (!Array.isArray(response.reels)) throw new Error('The server returned an invalid reels feed');
    return response.reels;
  },
  async uploadMedia(file: File): Promise<UploadedReelMedia> {
    const response = await apiRequest('/reels/media/upload-url', 'POST', { contentType: file.type });
    const upload = response.upload as UploadedReelMedia | undefined;
    if (!upload?.path || !upload.token || !upload.url) {
      throw new Error('The server returned an invalid media upload authorization');
    }
    const { error } = await getSupabaseClient()
      .storage
      .from('buzzer-reels')
      .uploadToSignedUrl(upload.path, upload.token, file, { contentType: file.type, upsert: false });
    if (error) throw new Error(`Media upload failed: ${error.message}`);
    return upload;
  },
  async deleteMedia(paths: string[]): Promise<void> {
    await apiRequest('/reels/media', 'DELETE', { paths });
  },
  async create(payload: CreateReelPayload): Promise<ReelRecord> {
    const response = await apiRequest('/reels', 'POST', payload);
    if (!response.reel) throw new Error('The server did not return the published reel');
    return response.reel;
  },
  async toggleLike(reelId: string): Promise<{ liked: boolean; likes: number }> {
    const response = await apiRequest(`/reels/${encodeURIComponent(reelId)}/like`, 'POST');
    if (typeof response.liked !== 'boolean' || typeof response.likes !== 'number') {
      throw new Error('The server returned an invalid reel like response');
    }
    return { liked: response.liked, likes: response.likes };
  },
  async toggleSave(reelId: string): Promise<{ saved: boolean }> {
    const response = await apiRequest(`/reels/${encodeURIComponent(reelId)}/save`, 'POST');
    if (typeof response.saved !== 'boolean') throw new Error('The server returned an invalid reel save response');
    return { saved: response.saved };
  },
  async recordView(reelId: string): Promise<void> {
    await apiRequest(`/reels/${encodeURIComponent(reelId)}/view`, 'POST');
  },
  async recordShare(reelId: string): Promise<void> {
    await apiRequest(`/reels/${encodeURIComponent(reelId)}/share`, 'POST');
  },
  async getComments(reelId: string): Promise<ReelComment[]> {
    const response = await apiRequest(`/reels/${encodeURIComponent(reelId)}/comments`, 'GET', undefined, false);
    if (!Array.isArray(response.comments)) throw new Error('The server returned invalid reel comments');
    return response.comments;
  },
  async addComment(reelId: string, text: string): Promise<ReelComment> {
    const response = await apiRequest(`/reels/${encodeURIComponent(reelId)}/comments`, 'POST', { text });
    if (!response.comment) throw new Error('The server did not return the new comment');
    return response.comment;
  },
  async toggleCommentLike(reelId: string, commentId: string): Promise<ReelComment> {
    const response = await apiRequest(
      `/reels/${encodeURIComponent(reelId)}/comments/${encodeURIComponent(commentId)}/like`,
      'POST',
    );
    if (!response.comment) throw new Error('The server did not return the updated comment');
    return response.comment;
  },
};

export const jobApplicationsAPI = {
  submit: (listingId: string, coverLetter: string) =>
    apiRequest(`/jobs/${encodeURIComponent(listingId)}/applications`, 'POST', { coverLetter }),
  getMyApplication: (listingId: string) =>
    apiRequest(`/jobs/${encodeURIComponent(listingId)}/applications/mine`),
  getForListing: (listingId: string) =>
    apiRequest(`/jobs/${encodeURIComponent(listingId)}/applications`),
};

export const contactsAPI = {
  async getContacts(): Promise<AccountContact[]> {
    const response = await apiRequest<AccountContact>('/contacts');
    if (!Array.isArray(response.contacts)) throw new Error('The server returned an invalid contacts list');
    return response.contacts;
  },
};

export const businessesAPI = {
  getBusinesses: (type?: string) => apiRequest(type && type !== 'All Categories' && type !== 'All' ? `/businesses?type=${encodeURIComponent(type)}` : '/businesses', 'GET', undefined, false),
  getAdvertisements: () => apiRequest('/advertisements', 'GET', undefined, false),
  getBusinessById: (id: string) => apiRequest(`/businesses/${encodeURIComponent(id)}`, 'GET', undefined, false),
  createBusiness: (businessData: any) => apiRequest('/businesses', 'POST', businessData),
  updateBusiness: (id: string, data: any) => apiRequest(`/businesses/${encodeURIComponent(id)}`, 'PATCH', data),
  deleteBusiness: (id: string) => apiRequest(`/businesses/${encodeURIComponent(id)}`, 'DELETE'),
  toggleSponsor: (id: string, adDetails?: { adTag: string; adHeadline: string }) =>
    apiRequest(`/businesses/${encodeURIComponent(id)}/sponsor`, 'PATCH', adDetails),
  trackBusinessEvent: (id: string, event: 'impression' | 'click') =>
    apiRequest(`/businesses/${encodeURIComponent(id)}/track`, 'POST', { event }, false),
};
