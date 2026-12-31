import { toast } from 'sonner';
import type { CreateReelPayload, ReelComment, ReelRecord, UploadedReelMedia } from '@/types/reelTypes';
import type {
  AdCampaign,
  AdminDispute,
  AdminOrder,
  AdminStaffMember,
  ApprovalRequest,
  AutoAssignResult,
  BiAnalyticsResponse,
  CaseEntityType,
  CaseHandoverItem,
  CaseNoteItem,
  CategoryDefinition,
  CmsItem,
  GdprRequest,
  GovernanceAuditEntry,
  MyQueueResponse,
  NotificationTemplate,
  OffboardingPreview,
  RiskRule,
  SlaSweepResult,
  StaffColleague,
  StaffNotificationItem,
  Subject360Summary,
  SupportMacroItem,
  UserRestriction,
  WorkloadStaffRow,
} from '@/types/adminTypes';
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
  disputes?: AdminDispute[];
  categories?: CategoryDefinition[];
  rules?: RiskRule[];
  signals?: unknown;
  campaigns?: AdCampaign[];
  templates?: NotificationTemplate[];
  approvals?: ApprovalRequest[];
  consentSummary?: Record<string, number>;
  bundle?: unknown;
  bi?: BiAnalyticsResponse;
  badges?: Record<string, number>;
  logs?: Array<{ id?: string; action: string; performedBy: string; timestamp: string; details: Record<string, unknown> }>;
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
  getMessages: (reason: string) => apiRequest(`/admin/messages?reason=${encodeURIComponent(reason)}`),
  deleteMessage: (messageId: string) => apiRequest(`/admin/messages/${encodeURIComponent(messageId)}`, 'DELETE'),
  getGroups: () => apiRequest('/admin/groups'),
  deleteGroup: (groupId: string) => apiRequest(`/admin/groups/${encodeURIComponent(groupId)}`, 'DELETE'),
  updateStaffModerationScope: (userId: string, verticals: string[]) =>
    apiRequest(`/admin/staff/${encodeURIComponent(userId)}/moderation-scope`, 'PATCH', { verticals }),
  forceLogoutStaff: (userId: string) =>
    apiRequest(`/admin/staff/${encodeURIComponent(userId)}/force-logout`, 'POST'),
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
  decideModeration: (decision: {
    listingId: string;
    decision: 'approve' | 'reject' | 'flag' | 'escalate';
    reason?: string;
    escalateDepartment?: string;
    escalateMinTier?: 1 | 2 | 3;
  }) =>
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

export const adminBackofficeAPI = {
  // Orders & non-payment disputes
  getOrders: (status = 'all') =>
    apiRequest<{ orders: AdminOrder[] }>(`/admin/orders?status=${encodeURIComponent(status)}`),
  updateOrderStatus: (orderId: string, status: AdminOrder['status'], note?: string) =>
    apiRequest(`/admin/orders/${encodeURIComponent(orderId)}/status`, 'PATCH', { status, note }),
  getDisputes: () => apiRequest<{ disputes: AdminDispute[] }>('/admin/disputes'),
  createDispute: (payload: { orderId: string; reason: AdminDispute['reason']; details: string }) =>
    apiRequest('/admin/disputes', 'POST', payload),
  updateDispute: (id: string, payload: Partial<Pick<AdminDispute, 'status' | 'resolutionNote' | 'assignedTo'>> & { takeoverReason?: string }) =>
    apiRequest(`/admin/disputes/${encodeURIComponent(id)}`, 'PATCH', payload),

  // Full catalog (all statuses & verticals)
  getAllListings: (params: { status?: string; section?: string; search?: string } = {}) => {
    const query = new URLSearchParams();
    if (params.status) query.set('status', params.status);
    if (params.section) query.set('section', params.section);
    if (params.search) query.set('search', params.search);
    return apiRequest(`/admin/listings?${query.toString()}`);
  },
  updateListing: (id: string, payload: { status?: string; featured?: boolean }) =>
    apiRequest(`/admin/listings/${encodeURIComponent(id)}`, 'PATCH', payload),
  deleteListing: (id: string) =>
    apiRequest(`/admin/listings/${encodeURIComponent(id)}`, 'DELETE'),

  // UGC moderation
  getUgcReels: () => apiRequest('/admin/ugc/reels'),
  deleteUgcReel: (id: string) => apiRequest(`/admin/ugc/reels/${encodeURIComponent(id)}`, 'DELETE'),
  getUgcReelComments: () => apiRequest('/admin/ugc/reel-comments'),
  deleteUgcReelComment: (id: string) => apiRequest(`/admin/ugc/reel-comments/${encodeURIComponent(id)}`, 'DELETE'),
  getUgcStories: () => apiRequest('/admin/ugc/stories'),
  expireUgcStory: (id: string) => apiRequest(`/admin/ugc/stories/${encodeURIComponent(id)}/expire`, 'PATCH'),
  deleteUgcStory: (id: string) => apiRequest(`/admin/ugc/stories/${encodeURIComponent(id)}`, 'DELETE'),

  // Categories & attribute schemas
  getCategories: () => apiRequest<{ categories: CategoryDefinition[] }>('/admin/categories'),
  createCategory: (payload: Omit<CategoryDefinition, 'id' | 'updatedAt'>) =>
    apiRequest('/admin/categories', 'POST', payload),
  updateCategory: (id: string, payload: Partial<Omit<CategoryDefinition, 'id' | 'updatedAt'>>) =>
    apiRequest(`/admin/categories/${encodeURIComponent(id)}`, 'PATCH', payload),
  deleteCategory: (id: string) => apiRequest(`/admin/categories/${encodeURIComponent(id)}`, 'DELETE'),

  // Risk & fraud rules + signals
  getRiskRules: () => apiRequest<{ rules: RiskRule[] }>('/admin/risk-rules'),
  createRiskRule: (payload: Omit<RiskRule, 'id' | 'hitCount' | 'updatedAt'>) =>
    apiRequest('/admin/risk-rules', 'POST', payload),
  updateRiskRule: (id: string, payload: Partial<Omit<RiskRule, 'id' | 'hitCount' | 'updatedAt'>>) =>
    apiRequest(`/admin/risk-rules/${encodeURIComponent(id)}`, 'PATCH', payload),
  deleteRiskRule: (id: string) => apiRequest(`/admin/risk-rules/${encodeURIComponent(id)}`, 'DELETE'),
  getRiskSignals: () => apiRequest('/admin/risk/signals'),

  // Non-payment ad campaigns
  getAdCampaigns: () => apiRequest<{ campaigns: AdCampaign[] }>('/admin/ad-campaigns'),
  createAdCampaign: (payload: Omit<AdCampaign, 'id' | 'businessName' | 'impressions' | 'clicks' | 'updatedAt'>) =>
    apiRequest('/admin/ad-campaigns', 'POST', payload),
  updateAdCampaign: (id: string, payload: Partial<Omit<AdCampaign, 'id' | 'businessName' | 'impressions' | 'clicks' | 'updatedAt'>>) =>
    apiRequest(`/admin/ad-campaigns/${encodeURIComponent(id)}`, 'PATCH', payload),
  deleteAdCampaign: (id: string) => apiRequest(`/admin/ad-campaigns/${encodeURIComponent(id)}`, 'DELETE'),

  // CMS & notification templates
  getCmsItems: () => apiRequest<{ items: CmsItem[] }>('/admin/cms'),
  createCmsItem: (payload: Omit<CmsItem, 'id' | 'version' | 'updatedBy' | 'updatedAt'>) =>
    apiRequest('/admin/cms', 'POST', payload),
  updateCmsItem: (id: string, payload: Partial<Omit<CmsItem, 'id' | 'version' | 'updatedBy' | 'updatedAt'>>) =>
    apiRequest(`/admin/cms/${encodeURIComponent(id)}`, 'PATCH', payload),
  deleteCmsItem: (id: string) => apiRequest(`/admin/cms/${encodeURIComponent(id)}`, 'DELETE'),
  getNotificationTemplates: () => apiRequest('/admin/notification-templates'),
  saveNotificationTemplate: (key: string, payload: Pick<NotificationTemplate, 'subject' | 'body' | 'channel'>) =>
    apiRequest(`/admin/notification-templates/${encodeURIComponent(key)}`, 'PUT', payload),

  // Four-eyes approvals
  getApprovals: () => apiRequest<{ approvals: ApprovalRequest[] }>('/admin/approvals'),
  requestApproval: (payload: { actionType: ApprovalRequest['actionType']; summary: string; targetId?: string; payload?: Record<string, unknown> }) =>
    apiRequest('/admin/approvals', 'POST', payload),
  decideApproval: (id: string, decision: 'approved' | 'rejected', note?: string, breakGlass?: boolean) =>
    apiRequest(`/admin/approvals/${encodeURIComponent(id)}/decide`, 'PATCH', { decision, note, ...(breakGlass ? { breakGlass: true } : {}) }),

  // Compliance / GDPR
  getGdprRequests: () => apiRequest<{ requests: GdprRequest[] }>('/admin/compliance/requests'),
  createGdprRequest: (payload: { userId: string; type: GdprRequest['type']; reason?: string }) =>
    apiRequest('/admin/compliance/requests', 'POST', payload),
  updateGdprRequest: (id: string, payload: { status: GdprRequest['status']; note?: string }) =>
    apiRequest(`/admin/compliance/requests/${encodeURIComponent(id)}`, 'PATCH', payload),
  exportUserBundle: (userId: string) =>
    apiRequest(`/admin/compliance/users/${encodeURIComponent(userId)}/export`),

  // Business intelligence charts
  getBiAnalytics: () => apiRequest<{ bi: BiAnalyticsResponse }>('/admin/analytics/bi') as Promise<{ success: boolean; message: string; bi?: BiAnalyticsResponse }>,

  // Live sidebar badge counts
  getBadgeCounts: () => apiRequest('/admin/ops/badge-counts'),

  // Filtered & paginated admin logs
  getAuditLogs: (params: { actor?: string; action?: string; from?: string; to?: string; page?: number; limit?: number } = {}) => {
    const query = new URLSearchParams();
    if (params.actor) query.set('actor', params.actor);
    if (params.action) query.set('action', params.action);
    if (params.from) query.set('from', params.from);
    if (params.to) query.set('to', params.to);
    if (params.page) query.set('page', String(params.page));
    if (params.limit) query.set('limit', String(params.limit));
    return apiRequest(`/admin/logs?${query.toString()}`);
  },
};

export interface CaseDetailResponse {
  caseInfo: {
    entityType: CaseEntityType;
    entityId: string;
    title: string;
    status: string;
    ownerId?: string;
    owner: StaffColleague | null;
    isOwner: boolean;
    lockedByOther: boolean;
    canTakeOver: boolean;
    isClosed: boolean;
    escalatedToDepartment?: string;
    escalatedMinTier?: number;
    escalationReason?: string;
    pendingHandoverId?: string;
    updatedAt?: string;
    href: string;
  };
  escalationTargets: Array<{ department: string; minTier: 1 | 2 | 3; label: string }>;
  notes: CaseNoteItem[];
  handovers: CaseHandoverItem[];
  subject360: Subject360Summary | null;
}

export const adminCollabAPI = {
  getDirectory: () =>
    apiRequest('/admin/collab/directory') as Promise<{ success: boolean; message: string; colleagues?: StaffColleague[] }>,
  updateAvailability: (status: 'online' | 'busy' | 'away' | 'off_shift', note?: string) =>
    apiRequest('/admin/collab/availability', 'PATCH', { status, ...(note !== undefined ? { note } : {}) }),
  getMyQueue: () =>
    apiRequest('/admin/collab/my-queue') as Promise<ApiSuccessResponse<never> & Partial<MyQueueResponse>>,
  getNotifications: () =>
    apiRequest('/admin/collab/notifications') as Promise<{
      success: boolean;
      message: string;
      notifications?: StaffNotificationItem[];
      unreadCount?: number;
    }>,
  markNotificationRead: (id: string) =>
    apiRequest(`/admin/collab/notifications/${encodeURIComponent(id)}/read`, 'PATCH'),
  markAllNotificationsRead: () =>
    apiRequest('/admin/collab/notifications/read-all', 'POST'),
  getCaseDetail: (entityType: CaseEntityType, entityId: string) =>
    apiRequest(`/admin/collab/cases/${encodeURIComponent(entityType)}/${encodeURIComponent(entityId)}`) as Promise<
      { success: boolean; message: string } & Partial<CaseDetailResponse>
    >,
  claimCase: (entityType: CaseEntityType, entityId: string) =>
    apiRequest(`/admin/collab/cases/${encodeURIComponent(entityType)}/${encodeURIComponent(entityId)}/claim`, 'POST'),
  releaseCase: (entityType: CaseEntityType, entityId: string) =>
    apiRequest(`/admin/collab/cases/${encodeURIComponent(entityType)}/${encodeURIComponent(entityId)}/release`, 'POST'),
  takeOverCase: (entityType: CaseEntityType, entityId: string, reason: string) =>
    apiRequest(`/admin/collab/cases/${encodeURIComponent(entityType)}/${encodeURIComponent(entityId)}/takeover`, 'POST', { reason }),
  requestHandover: (
    entityType: CaseEntityType,
    entityId: string,
    payload: { toUserId?: string; toDepartment?: string; reason: string; summary?: string },
  ) =>
    apiRequest(`/admin/collab/cases/${encodeURIComponent(entityType)}/${encodeURIComponent(entityId)}/handover`, 'POST', payload),
  escalateCase: (
    entityType: CaseEntityType,
    entityId: string,
    payload: { toDepartment: string; minTier: 1 | 2 | 3; toUserId?: string; reason: string; summary?: string },
  ) =>
    apiRequest(`/admin/collab/cases/${encodeURIComponent(entityType)}/${encodeURIComponent(entityId)}/escalate`, 'POST', payload),
  respondToHandover: (handoverId: string, decision: 'accept' | 'decline', note?: string) =>
    apiRequest(`/admin/collab/handovers/${encodeURIComponent(handoverId)}/respond`, 'POST', { decision, note }),
  addCaseNote: (entityType: CaseEntityType, entityId: string, content: string) =>
    apiRequest(`/admin/collab/cases/${encodeURIComponent(entityType)}/${encodeURIComponent(entityId)}/notes`, 'POST', { content }),
  getWorkload: () =>
    apiRequest('/admin/collab/workload') as Promise<{ success: boolean; message: string; rows?: WorkloadStaffRow[] }>,
  getOffboardingPreview: (userId: string) =>
    apiRequest(`/admin/collab/offboarding/${encodeURIComponent(userId)}/preview`) as Promise<{
      success: boolean;
      message: string;
      preview?: OffboardingPreview;
    }>,
  executeOffboarding: (userId: string, payload: { reassignToUserId?: string; revokeSessions?: boolean }) =>
    apiRequest(`/admin/collab/offboarding/${encodeURIComponent(userId)}/execute`, 'POST', payload),
  updateStaffTier: (userId: string, payload: { staffTier: 1 | 2 | 3; staffTitle?: string }) =>
    apiRequest(`/admin/staff/${encodeURIComponent(userId)}/tier`, 'PATCH', payload),
  getSubject360: (userId: string) =>
    apiRequest(`/admin/collab/subject-360/${encodeURIComponent(userId)}`) as unknown as Promise<{
      success: boolean;
      message: string;
      summary?: Subject360Summary;
    }>,
  getGovernanceAudit: (params: { category?: string; search?: string; limit?: number } = {}) => {
    const query = new URLSearchParams();
    if (params.category && params.category !== 'all') query.set('category', params.category);
    if (params.search?.trim()) query.set('search', params.search.trim());
    if (params.limit) query.set('limit', String(params.limit));
    const qs = query.toString();
    return apiRequest(`/admin/collab/audit${qs ? `?${qs}` : ''}`) as Promise<{
      success: boolean;
      message: string;
      entries?: GovernanceAuditEntry[];
    }>;
  },
  runSlaSweep: () =>
    apiRequest('/admin/collab/sla-sweep', 'POST') as Promise<{
      success: boolean;
      message: string;
      result?: SlaSweepResult;
    }>,
  autoAssignTickets: () =>
    apiRequest('/admin/collab/tickets/auto-assign', 'POST') as Promise<{
      success: boolean;
      message: string;
      result?: AutoAssignResult;
    }>,
  getSupportMacros: () =>
    apiRequest('/admin/collab/canned-replies') as Promise<{
      success: boolean;
      message: string;
      macros?: SupportMacroItem[];
    }>,
  getPublicBanner: () =>
    apiRequest('/public/banner', 'GET', undefined, false) as Promise<{
      success: boolean;
      message: string;
      banner?: {
        message: string;
        severity: 'info' | 'warning' | 'critical';
        audience: 'all' | 'sellers' | 'staff';
        readOnlyMode: boolean;
      } | null;
    }>,
  getSystemConfig: () =>
    apiRequest('/admin/system/config') as Promise<{
      success: boolean;
      message: string;
      config?: import('@/types/adminTypes').PlatformSystemConfig;
    }>,
  updateSystemConfig: (payload: Record<string, unknown>) =>
    apiRequest('/admin/system/config', 'PATCH', payload) as Promise<{
      success: boolean;
      message: string;
      config?: import('@/types/adminTypes').PlatformSystemConfig;
    }>,
  testAlertWebhook: () =>
    apiRequest('/admin/system/test-webhook', 'POST') as Promise<{
      success: boolean;
      message: string;
      status?: string;
      lastTestAt?: string;
    }>,
  getSystemRuntime: () =>
    apiRequest('/admin/system/runtime') as Promise<{
      success: boolean;
      message: string;
      runtime?: import('@/types/adminTypes').SystemRuntimeInfo;
    }>,
  createSystemSnapshot: () =>
    apiRequest('/admin/system/snapshot', 'POST') as Promise<{
      success: boolean;
      message: string;
      snapshot?: Record<string, unknown>;
    }>,
  updateStaffSchedule: (
    userId: string,
    payload: {
      leaveStart?: string;
      leaveEnd?: string;
      backupStaffId?: string;
      shiftNote?: string;
      mfaEnrolled?: boolean;
    },
  ) =>
    apiRequest(`/admin/staff/${encodeURIComponent(userId)}/schedule`, 'PATCH', payload),
  resendStaffInvite: (userId: string) =>
    apiRequest(`/admin/staff/${encodeURIComponent(userId)}/resend-invite`, 'POST') as Promise<{
      success: boolean;
      message: string;
      inviteSentAt?: string;
      inviteExpiresAt?: string;
    }>,
  cancelStaffInvite: (userId: string) =>
    apiRequest(`/admin/staff/${encodeURIComponent(userId)}/cancel-invite`, 'POST'),
  getStaffSessions: (userId: string) =>
    apiRequest(`/admin/staff/${encodeURIComponent(userId)}/sessions`) as Promise<{
      success: boolean;
      message: string;
      sessionInfo?: import('@/types/adminTypes').StaffSessionInfo;
    }>,
  getSavedViews: (module?: string) =>
    apiRequest(`/admin/collab/saved-views${module ? `?module=${encodeURIComponent(module)}` : ''}`) as Promise<{
      success: boolean;
      message: string;
      views?: import('@/types/adminTypes').SavedFilterView[];
    }>,
  saveView: (module: string, name: string, params: Record<string, string>) =>
    apiRequest('/admin/collab/saved-views', 'POST', { module, name, params }) as Promise<{
      success: boolean;
      message: string;
      view?: import('@/types/adminTypes').SavedFilterView;
    }>,
  deleteSavedView: (id: string) =>
    apiRequest(`/admin/collab/saved-views/${encodeURIComponent(id)}`, 'DELETE'),
};

export const publicContentAPI = {
  getCms: (params: { type?: string; slug?: string } = {}) => {
    const query = new URLSearchParams();
    if (params.type) query.set('type', params.type);
    if (params.slug) query.set('slug', params.slug);
    return apiRequest(`/public/cms?${query.toString()}`, 'GET', undefined, false);
  },
  getCategories: (vertical?: string) =>
    apiRequest(vertical ? `/public/categories?vertical=${encodeURIComponent(vertical)}` : '/public/categories', 'GET', undefined, false),
  getCampaigns: (vertical?: string) =>
    apiRequest(vertical ? `/public/campaigns?vertical=${encodeURIComponent(vertical)}` : '/public/campaigns', 'GET', undefined, false),
};

export interface SavedSearchRecord {
  id: string;
  label: string;
  section: string;
  query: string;
  category?: string;
  minPrice?: number;
  maxPrice?: number;
  area?: string;
  createdAt: string;
}

export const savedSearchesAPI = {
  list: () => apiRequest('/saved-searches') as Promise<{ success: boolean; message: string; savedSearches?: SavedSearchRecord[] }>,
  create: (payload: Omit<SavedSearchRecord, 'id' | 'createdAt'>) =>
    apiRequest('/saved-searches', 'POST', payload) as Promise<{ success: boolean; message: string; savedSearch?: SavedSearchRecord; savedSearches?: SavedSearchRecord[] }>,
  remove: (id: string) =>
    apiRequest(`/saved-searches/${encodeURIComponent(id)}`, 'DELETE') as Promise<{ success: boolean; message: string; savedSearches?: SavedSearchRecord[] }>,
};

export interface SellerResponsivenessInfo {
  medianMinutes: number | null;
  responseRate: number | null;
  sampleSize: number;
  label: string;
}

export const sellerTrustAPI = {
  getResponsiveness: (sellerId: string) =>
    apiRequest(`/sellers/${encodeURIComponent(sellerId)}/responsiveness`, 'GET', undefined, false) as Promise<{
      success: boolean;
      message: string;
      responsiveness?: SellerResponsivenessInfo;
    }>,
};
