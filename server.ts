import 'dotenv/config';
import fs from 'fs';
import express from 'express';
import http from 'http';
import cors from 'cors';
import path from 'path';
import { fileURLToPath } from 'url';
import { createClient } from '@supabase/supabase-js';
import { Server as SocketIOServer } from 'socket.io';
import { createServer as createViteServer } from 'vite';
import { SEED_USERS as ACCOUNTS_DATA, SEED_LISTINGS as LISTINGS_DATA, SEED_BUSINESSES as BUSINESSES_DATA, SeedBusiness } from './registropolis-main/src/data/seedAccounts';
import {
  STAFF_ROLES,
  STAFF_OVERVIEW_METRICS,
  STAFF_ROLE_PERMISSIONS,
  type AdminPermission,
  type StaffRole as AdminStaffRole,
} from './registropolis-main/src/config/adminAccess';
import { SupabaseCollection, type RecordCollection } from './supabaseStore';
import { getFirstAdminBootstrapBlockReason } from './adminBootstrapPolicy';
import { resolveStaffInviteRedirectTo } from './staffInviteRedirect';
import { getStaffPasswordValidationError, provisionStaffAuthAccount } from './staffAuthProvisioning';
import {
  buildAdminAccountPage,
  CRM_SEGMENTS,
  getAdminAccountCategory,
  maskAdminAccountPii,
  normalizeCrmTags,
  type CrmConsent,
  type CrmSegment,
} from './adminCrmPolicy';
import { canChangeOrderStatus, isAllowedAnalyticsAction, isAllowedAnalyticsPage } from './adminOperationalPolicy';
import { validateAdminAccountProfileUpdate } from './adminAccountProfilePolicy';
import {
  canEnterAccountView,
  canUseAccountViewRequest,
  normalizeAccountViewReason,
  type AccountViewAccessLevel,
} from './adminAccountAccessPolicy';
import {
  canAssignToStaff,
  canModifyStaffAccount,
  canViewStaffAccount,
  filterVisibleAccounts,
  filterVisibleStaffOptions,
} from './adminStaffVisibilityPolicy';
import {
  ACCOUNT_VIEW_TOKEN_PREFIX,
  createAccountViewToken,
  verifyAccountViewToken,
} from './accountViewToken';
import {
  canBeAddedToGroup,
  canViewProfileDetails,
  DEFAULT_ACCOUNT_PRIVACY_SETTINGS,
  parseAccountPrivacySettings,
  type AccountPrivacySettings,
} from './registropolis-main/src/types/privacySettings';
import {
  evaluateListingRisk,
  registerAdminBackofficeRoutes,
  runScheduledBackofficeCleanup,
  type AdCampaignRecord,
  type ApprovalRequestRecord,
  type CategoryRecord,
  type CmsItemRecord,
  type DisputeRecord,
  type GdprRequestRecord,
  type ListingEditSnapshot,
  type NotificationTemplateRecord,
  type RiskRuleRecord,
} from './adminBackofficeRoutes';
import {
  createSlidingWindowRateLimiter,
  isTokenRevokedByTimestamp,
  isVerticalAllowedForStaff,
  paginateItems,
} from './adminEnforcementPolicy';
import { computeSellerResponsiveness } from './chatSafetyPolicy';
import {
  canPubliclyActOnOwnedCase,
  canTakeOverCase,
  evaluateTicketSla,
  getDepartmentById,
  getDepartmentForRole,
  getEffectiveStaffTier,
  hasOptimisticConflict,
  sanitizeColleagueCard,
  type StaffAvailability,
  type StaffTier,
} from './adminWorkflowPolicy';
import {
  appendCaseTimelineEvent,
  buildCaseHref,
  notifyStaff,
  registerAdminCollaborationRoutes,
  runSlaEscalationSweep,
  type CaseHandoverRecord,
  type CaseNoteRecord,
  type StaffNotificationRecord,
} from './adminCollaborationRoutes';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const VALID_ADMIN_STAFF_ROLES: readonly AdminStaffRole[] = STAFF_ROLES;
const sensitiveAdminRateLimiter = createSlidingWindowRateLimiter({ max: 20, windowMs: 60_000 });

const app = express();
const server = http.createServer(app);
let socketServer: SocketIOServer | null = null;
const activeSocketConnections = new Map<string, number>();
const businessAnalyticsLimits = new Map<string, { startedAt: number; count: number }>();
const publicAnalyticsLimits = new Map<string, { startedAt: number; count: number }>();

function isPublicAnalyticsRateLimited(key: string) {
  const now = Date.now();
  const current = publicAnalyticsLimits.get(key);
  if (current && now - current.startedAt < 60_000) {
    current.count += 1;
    return current.count > 300;
  }
  if (publicAnalyticsLimits.size >= 5000) {
    const oldest = publicAnalyticsLimits.keys().next();
    if (!oldest.done) publicAnalyticsLimits.delete(oldest.value);
  }
  publicAnalyticsLimits.set(key, { startedAt: now, count: 1 });
  return false;
}

const allowedOrigins = (process.env.CORS_ORIGIN || 'http://localhost:3000,http://localhost:3002,http://localhost:5000')
  .split(',')
  .map(origin => origin.trim())
  .filter(Boolean);
app.use(cors({
  origin: allowedOrigins.length === 1 ? allowedOrigins[0] : allowedOrigins,
  credentials: true,
}));
app.use(express.json({ limit: '10mb' }));

const rawSupabaseUrl = (process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL || '').trim();
const SUPABASE_URL = rawSupabaseUrl.replace(/\/rest\/v1\/?$/, '').replace(/\/+$/, '');
const SUPABASE_SERVICE_ROLE_KEY = (process.env.SUPABASE_SERVICE_ROLE_KEY || '').trim();
const INITIAL_SUPERADMIN_EMAIL = (process.env.INITIAL_SUPERADMIN_EMAIL || '').trim().toLowerCase();
const REELS_BUCKET = 'buzzer-reels';
const REEL_MEDIA_TYPES: Record<string, string> = {
  'video/mp4': 'mp4',
  'video/quicktime': 'mov',
  'video/webm': 'webm',
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
};
let supabaseAdmin: ReturnType<typeof createClient> | null = null;

// ── Types ─────────────────────────────────────────────────────

type User = {
  id: string;
  authUserId?: string;
  phoneNumber?: string;
  email?: string;
  name: string;
  profileImageUrl?: string;
  role: string;
  staffRole?: AdminStaffRole;
  accountViewAccess?: AccountViewAccessLevel;
  sellerModeEnabled?: boolean;
  staffTitle?: string;
  staffTier?: StaffTier;
  availabilityStatus?: StaffAvailability;
  availabilityNote?: string;
  staffSetupPending?: boolean;
  moderationVerticals?: string[];
  sessionsRevokedAt?: string;
  createdAt: string;
  deletedAt?: string;
  deletedBy?: string;
  bio?: string;
  location?: string;
  contactPhone?: string;
  whatsapp?: boolean;
  viber?: boolean;
  telegram?: boolean;
  signal?: boolean;
  messenger?: boolean;
  privacySettings?: AccountPrivacySettings;
  blockedUserIds?: string[];
  lastSeenAt?: string;
  storeName?: string;
  storeSlug?: string;
  storeTagline?: string;
  storeDescription?: string;
  storeLogoUrl?: string;
  storeBannerUrl?: string;
  storeWebsite?: string;
  storeContactPhone?: string;
  storeEmail?: string;
  savedSearches?: Array<{
    id: string;
    label: string;
    section: string;
    query: string;
    category?: string;
    minPrice?: number;
    maxPrice?: number;
    area?: string;
    createdAt: string;
  }>;
};

type Listing = {
  id: string;
  section: string;
  data: any;
  userId: string;
  status: 'active' | 'paused' | 'sold' | 'pending_review' | 'flagged' | 'rejected';
  createdAt: string;
  promotionEndAt?: string;
  riskScore?: number;
  riskFlags?: string[];
  riskSummary?: string;
  editHistory?: ListingEditSnapshot[];
  claimedBy?: string;
  claimedAt?: string;
  escalatedToDepartment?: string;
  escalatedMinTier?: StaffTier;
  escalationReason?: string;
  pendingHandoverId?: string;
};

type ListingInteraction = {
  id: string;
  listingId: string;
  listingOwnerId: string;
  actorId: string;
  type: 'view' | 'like' | 'save' | 'share' | 'inquiry';
  createdAt: string;
};

type ListingReport = {
  id: string;
  listingId: string;
  listingOwnerId: string;
  reporterId: string;
  reason: string;
  details: string;
  status: 'pending' | 'reviewed' | 'dismissed';
  createdAt: string;
  reviewedAt?: string;
  reviewedBy?: string;
  reviewNotes?: string;
};

type JobApplication = {
  id: string;
  listingId: string;
  applicantId: string;
  coverLetter: string;
  status: 'submitted' | 'reviewed' | 'accepted' | 'declined';
  createdAt: string;
};

type SellerOrder = {
  id: string;
  listingId: string;
  listingTitle: string;
  listingImage?: string;
  sellerId: string;
  buyerId: string;
  buyerName: string;
  price: number;
  status: 'new' | 'confirmed' | 'fulfilled' | 'cancelled';
  createdAt: string;
  updatedAt: string;
  statusHistory?: Array<{
    status: 'new' | 'confirmed' | 'fulfilled' | 'cancelled';
    changedBy: string;
    changedAt: string;
  }>;
  buyerReview?: {
    rating: number;
    comment: string;
    authorId: string;
    createdAt: string;
  };
  sellerReview?: {
    rating: number;
    comment: string;
    authorId: string;
    createdAt: string;
  };
};

type Business = SeedBusiness & {
  adMetrics?: {
    impressions?: number;
    clicks?: number;
  };
};

type Message = {
  id: string;
  chatId: string;
  senderId: string;
  recipientId?: string;
  participantIds?: string[];
  content: string;
  timestamp: string;
  status: 'sent' | 'delivered' | 'read';
  replyTo?: { id: string; content: string; sender: string };
};

type CrmProfile = {
  id: string;
  userId: string;
  segment: CrmSegment;
  tags: string[];
  assignedTo?: string;
  marketingConsent: CrmConsent;
  consentEvidence?: string;
  consentUpdatedAt?: string;
  updatedAt: string;
  updatedBy: string;
};

type CrmNote = {
  id: string;
  userId: string;
  content: string;
  createdBy: string;
  createdAt: string;
};

type CrmTask = {
  id: string;
  userId: string;
  title: string;
  description?: string;
  dueAt: string;
  assignedTo?: string;
  status: 'open' | 'completed' | 'canceled';
  createdBy: string;
  createdAt: string;
  completedAt?: string;
};

type Group = {
  id: string;
  name: string;
  members: string[];
  createdBy: string;
  createdAt: string;
  avatar?: string;
};

type GroupMessage = {
  id: string;
  groupId: string;
  senderId: string;
  content: string;
  timestamp: string;
};

type AdminLog = {
  id: string;
  action: string;
  performedBy: string;
  timestamp: Date;
  details: Record<string, any>;
};

type AccountViewSessionRecord = {
  id: string;
  actorId: string;
  targetId: string;
  issuedAt: number;
  expiresAt: number;
  endedAt?: number;
};

type FeatureFlag = {
  name: string;
  enabled: boolean;
  scope: 'global' | 'user';
  targetUsers?: string[];
  lastModified: Date;
  modifiedBy: string;
};

type UserRestriction = {
  id: string;
  userId: string;
  type: string;
  reason: string;
  status: 'active' | 'expired' | 'lifted';
  createdBy: string;
  createdAt: Date;
  startDate?: Date;
  endDate?: Date;
  expiresAt?: Date;
  liftedAt?: Date;
  liftedBy?: string;
  appeal?: {
    id: string;
    reason: string;
    status: 'pending' | 'granted' | 'denied';
    submittedAt: Date;
    reviewedAt?: Date;
    reviewedBy?: string;
    decisionNote?: string;
  };
};

type Story = {
  id: string;
  userId: string;
  userName: string;
  userAvatar: string;
  media: { type: 'image' | 'video'; url: string }[];
  content?: string;
  timestamp: string;
  viewers: string[];
  isExpired: boolean;
};

type ReelMediaType = 'video' | 'animation';

type Reel = {
  id: string;
  ownerId: string;
  sellerId: string;
  seller: string;
  sellerAvatar: string;
  location: string;
  productTitle: string;
  price: number;
  originalPrice?: number;
  category: string;
  description: string;
  mediaType: ReelMediaType;
  videoUrl?: string;
  posterUrl: string;
  photos?: string[];
  isAnimation: boolean;
  musicTrackId?: string;
  likes: number;
  commentCount: number;
  shares: number;
  views: number;
  tag: string;
  likedBy: string[];
  savedBy: string[];
  mediaPaths: string[];
  createdAt: string;
};

type ReelCommentRecord = {
  id: string;
  reelId: string;
  userId: string;
  user: string;
  avatar: string;
  text: string;
  createdAt: string;
  likedBy: string[];
};

type SupportTicket = {
  ticketId: string;
  userId: string;
  subject: string;
  description: string;
  priority: string;
  category: string;
  status: 'open' | 'in_progress' | 'waiting_user' | 'escalated' | 'resolved' | 'closed';
  createdAt: Date;
  updatedAt: Date;
  firstResponseAt?: Date | string;
  assignedTo?: string;
  assignedToOtherStaff?: boolean;
  escalatedToDepartment?: string;
  escalatedMinTier?: StaffTier;
  escalationReason?: string;
  pendingHandoverId?: string;
  resolution?: string;
  userWarned?: boolean;
  csatRating?: number;
  responses?: Array<{
    responseId: string;
    responderId?: string;
    responderName?: string;
    responderRole?: string;
    responderDepartment?: string;
    message: string;
    createdAt: Date;
    isAdminResponse: boolean;
    isInternal?: boolean;
  }>;
};

type AnalyticsRecord = {
  date: string;
  metrics: { activeUsers: number; newUsers: number; messagesSent: number; avgResponseTime: number; errorRate: number };
  pageViews: Record<string, number>;
  userActions: Record<string, number>;
};

type VerificationRequest = {
  id: string;
  userId: string;
  vertical: string;
  badgeTitle: string;
  status: 'pending' | 'approved' | 'rejected';
  submittedAt: string;
  reviewedBy?: string;
  reviewedAt?: string;
  reviewNotes?: string;
};

type AdminBootstrapClaim = {
  id: string;
  claimedBy: string;
  claimedAt: string;
};

// ── In-Memory Database Engine ─────────────────────────────────

function matchesFilter(doc: any, filter?: any): boolean {
  if (!filter || Object.keys(filter).length === 0) return true;
  for (const [key, filterVal] of Object.entries(filter)) {
    const docVal = doc[key];
    if (filterVal && typeof filterVal === 'object' && !Array.isArray(filterVal)) {
      if ('$in' in filterVal) {
        const inArray = (filterVal as any).$in as any[];
        if (Array.isArray(docVal)) {
          if (!docVal.some(v => inArray.includes(v))) return false;
        } else {
          if (!inArray.includes(docVal)) return false;
        }
      } else if ('$ne' in filterVal) {
        if (docVal === (filterVal as any).$ne) return false;
      } else if ('$gte' in filterVal) {
        if (docVal < (filterVal as any).$gte) return false;
      } else if ('$lte' in filterVal) {
        if (docVal > (filterVal as any).$lte) return false;
      }
    } else if (Array.isArray(docVal)) {
      if (!docVal.includes(filterVal)) return false;
    } else {
      if (docVal !== filterVal) return false;
    }
  }
  return true;
}

function project(doc: any, proj?: Record<string, number>): any {
  if (!proj) return doc;
  const isInclusive = Object.values(proj).some(v => v === 1);
  if (isInclusive) {
    const result: any = {};
    for (const [k, v] of Object.entries(proj)) {
      if (v === 1 && doc[k] !== undefined) result[k] = doc[k];
    }
    return result;
  } else {
    const result = { ...doc };
    for (const [k, v] of Object.entries(proj)) {
      if (v === 0) delete result[k];
    }
    return result;
  }
}

class InMemoryCursor<T> {
  constructor(private docs: T[], private projectionOptions?: Record<string, number>) {}
  private _sort?: Record<string, number>;
  private _limit?: number;

  sort(sortObj: Record<string, number>) {
    this._sort = sortObj;
    return this;
  }

  limit(count: number) {
    this._limit = count;
    return this;
  }

  async toArray(): Promise<T[]> {
    let list = [...this.docs];
    if (this._sort) {
      const [field, dir] = Object.entries(this._sort)[0];
      list.sort((a: any, b: any) => {
        const valA = a[field] ?? '';
        const valB = b[field] ?? '';
        if (valA < valB) return -1 * dir;
        if (valA > valB) return 1 * dir;
        return 0;
      });
    }
    if (typeof this._limit === 'number' && this._limit > 0) {
      list = list.slice(0, this._limit);
    }
    if (this.projectionOptions) {
      list = list.map(d => project(d, this.projectionOptions));
    }
    return JSON.parse(JSON.stringify(list));
  }
}

let onDatabaseChange: (() => void) | null = null;

class InMemoryCollection<T extends Record<string, any>> {
  docs: T[] = [];

  constructor(initialData: T[] = []) {
    this.docs = [...initialData];
  }

  find(filter?: any, options?: { projection?: Record<string, number> }) {
    const matched = this.docs.filter(doc => matchesFilter(doc, filter));
    return new InMemoryCursor<T>(matched, options?.projection);
  }

  async findOne(filter?: any, options?: { projection?: Record<string, number> }): Promise<T | null> {
    const item = this.docs.find(doc => matchesFilter(doc, filter));
    if (!item) return null;
    return JSON.parse(JSON.stringify(project(item, options?.projection)));
  }

  async insertOne(doc: T): Promise<{ acknowledged: boolean; insertedId: any }> {
    this.docs.push(JSON.parse(JSON.stringify(doc)));
    onDatabaseChange?.();
    return { acknowledged: true, insertedId: (doc as any).id || (doc as any)._id || uid() };
  }

  async updateOne(filter: any, update: any, options?: { upsert?: boolean }): Promise<any> {
    const idx = this.docs.findIndex(doc => matchesFilter(doc, filter));
    if (idx === -1) {
      if (options?.upsert) {
        const newDoc: any = { ...filter };
        if (update.$setOnInsert) Object.assign(newDoc, update.$setOnInsert);
        if (update.$set) this.applySet(newDoc, update.$set);
        if (update.$inc) this.applyInc(newDoc, update.$inc);
        this.docs.push(newDoc);
        onDatabaseChange?.();
        return { acknowledged: true, modifiedCount: 1, upsertedCount: 1 };
      }
      return { acknowledged: true, modifiedCount: 0 };
    }

    const doc = this.docs[idx] as any;
    if (update.$set) this.applySet(doc, update.$set);
    if (update.$inc) this.applyInc(doc, update.$inc);
    if (update.$unset) this.applyUnset(doc, update.$unset);
    if (update.$addToSet) {
      for (const [k, v] of Object.entries(update.$addToSet)) {
        if (!Array.isArray(doc[k])) doc[k] = [];
        if (!doc[k].includes(v)) doc[k].push(v);
      }
    }
    onDatabaseChange?.();
    return { acknowledged: true, modifiedCount: 1 };
  }

  private applySet(target: any, setObj: Record<string, any>) {
    for (const [path, val] of Object.entries(setObj)) {
      const parts = path.split('.');
      let curr = target;
      for (let i = 0; i < parts.length - 1; i++) {
        if (!curr[parts[i]]) curr[parts[i]] = {};
        curr = curr[parts[i]];
      }
      curr[parts[parts.length - 1]] = val;
    }
  }

  private applyInc(target: any, incObj: Record<string, any>) {
    for (const [path, val] of Object.entries(incObj)) {
      const parts = path.split('.');
      let curr = target;
      for (let i = 0; i < parts.length - 1; i++) {
        if (!curr[parts[i]]) curr[parts[i]] = {};
        curr = curr[parts[i]];
      }
      const lastKey = parts[parts.length - 1];
      curr[lastKey] = (curr[lastKey] || 0) + val;
    }
  }

  private applyUnset(target: any, fields: Record<string, unknown>) {
    for (const path of Object.keys(fields)) {
      const parts = path.split('.');
      let current = target;
      for (const part of parts.slice(0, -1)) {
        if (!current[part] || typeof current[part] !== 'object') {
          current = undefined;
          break;
        }
        current = current[part];
      }
      if (current) delete current[parts[parts.length - 1]];
    }
  }

  async deleteOne(filter: any): Promise<{ acknowledged: boolean; deletedCount: number }> {
    const idx = this.docs.findIndex(doc => matchesFilter(doc, filter));
    if (idx !== -1) {
      this.docs.splice(idx, 1);
      onDatabaseChange?.();
      return { acknowledged: true, deletedCount: 1 };
    }
    return { acknowledged: true, deletedCount: 0 };
  }

  async countDocuments(filter?: any): Promise<number> {
    if (!filter || Object.keys(filter).length === 0) return this.docs.length;
    return this.docs.filter(doc => matchesFilter(doc, filter)).length;
  }

  async createIndex(_spec: any, _options?: any): Promise<string> {
    return 'index_created';
  }
}

// ── Database Instances ────────────────────────────────────────

let users: RecordCollection<User>;
let listings: RecordCollection<Listing>;
let listingInteractions: RecordCollection<ListingInteraction>;
let listingReports: RecordCollection<ListingReport>;
let businesses: RecordCollection<Business>;
let jobApplications: RecordCollection<JobApplication>;
let sellerOrders: RecordCollection<SellerOrder>;
let messages: RecordCollection<Message>;
let groups: RecordCollection<Group>;
let groupMessages: RecordCollection<GroupMessage>;
let adminLogs: RecordCollection<AdminLog>;
let accountViewSessions: RecordCollection<AccountViewSessionRecord>;
let adminBootstrap: RecordCollection<AdminBootstrapClaim>;
let featureFlags: RecordCollection<FeatureFlag>;
let userRestrictions: RecordCollection<UserRestriction>;
let stories: RecordCollection<Story>;
let reels: RecordCollection<Reel>;
let reelComments: RecordCollection<ReelCommentRecord>;
let supportTickets: RecordCollection<SupportTicket>;
let analytics: RecordCollection<AnalyticsRecord>;
let verificationRequests: RecordCollection<VerificationRequest>;
let crmProfiles: RecordCollection<CrmProfile>;
let crmNotes: RecordCollection<CrmNote>;
let crmTasks: RecordCollection<CrmTask>;
let disputes: RecordCollection<DisputeRecord>;
let categories: RecordCollection<CategoryRecord>;
let riskRules: RecordCollection<RiskRuleRecord>;
let adCampaigns: RecordCollection<AdCampaignRecord>;
let cmsItems: RecordCollection<CmsItemRecord>;
let notificationTemplates: RecordCollection<NotificationTemplateRecord>;
let approvalRequests: RecordCollection<ApprovalRequestRecord>;
let gdprRequests: RecordCollection<GdprRequestRecord>;
let staffNotifications: RecordCollection<StaffNotificationRecord>;
let caseNotes: RecordCollection<CaseNoteRecord>;
let caseHandovers: RecordCollection<CaseHandoverRecord>;
let databaseProvider: 'supabase' | 'local' = 'local';

const SEED_USERS: User[] = [
  // Local placeholder only; it has no staff role and cannot authenticate.
  {
    id: 'u_admin',
    email: 'platform-example@example.invalid',
    name: 'Platform Example User',
    role: 'user',
    profileImageUrl: 'https://images.unsplash.com/photo-1534528741775-53994a69daeb?w=200&auto=format&fit=crop&q=80',
    bio: 'Buzzer Platform Superadmin & City Coordinator',
    location: 'Downtown Center',
    contactPhone: '+1 (555) 010-0001',
    createdAt: new Date(Date.now() - 30 * 86400000).toISOString(),
  },
  // Development-only sample accounts across the six listing sections.
  ...ACCOUNTS_DATA.map(u => ({
    id: u.id,
    email: u.email,
    name: u.name,
    role: 'user' as const,
    profileImageUrl: u.profileImageUrl,
    bio: `${u.specialty} • ${u.bio}`,
    location: u.location,
    contactPhone: u.contactPhone,
    whatsapp: u.whatsapp,
    telegram: u.telegram,
    createdAt: new Date(Date.now() - 15 * 86400000).toISOString(),
  })),
];

const SEED_LISTINGS: Listing[] = [
  ...LISTINGS_DATA.map(l => ({
    id: l.id,
    section: l.section,
    userId: l.userId,
    status: l.status,
    createdAt: l.createdAt,
    data: l.data,
  })),
];

const PRODUCTION_FIXTURE_LISTING_IDS = new Set(SEED_LISTINGS.map(listing => String(listing.id)));
const PRODUCTION_FIXTURE_BUSINESS_IDS = new Set(BUSINESSES_DATA.map(business => String(business.id)));
const PRODUCTION_FIXTURE_USER_IDS = new Set(SEED_USERS.map(user => String(user.id)));

const SEED_GROUPS: Group[] = [
  {
    id: 'grp_1',
    name: 'City Creators Guild',
    members: ['u_admin', 'u_jordan', 'u_sarah', 'u_alex'],
    createdBy: 'u_jordan',
    createdAt: new Date(Date.now() - 12 * 86400000).toISOString(),
    avatar: 'https://images.unsplash.com/photo-1517048676732-d65bc937f952?w=100&auto=format&fit=crop&q=80',
  },
  {
    id: 'grp_2',
    name: 'Downtown Marketplace Hub',
    members: ['u_admin', 'u_jordan', 'u_alex'],
    createdBy: 'u_admin',
    createdAt: new Date(Date.now() - 10 * 86400000).toISOString(),
    avatar: 'https://images.unsplash.com/photo-1555421689-491a97ff2040?w=100&auto=format&fit=crop&q=80',
  },
  {
    id: 'grp_3',
    name: 'Tech & Careers Forum',
    members: ['u_admin', 'u_sarah', 'u_jordan'],
    createdBy: 'u_sarah',
    createdAt: new Date(Date.now() - 8 * 86400000).toISOString(),
    avatar: 'https://images.unsplash.com/photo-1531482615713-2afd69097998?w=100&auto=format&fit=crop&q=80',
  },
];

const SEED_GROUP_MESSAGES: GroupMessage[] = [
  {
    id: 'gm_1',
    groupId: 'grp_1',
    senderId: 'u_jordan',
    content: 'Welcome everyone to the City Creators Guild! Let us know what projects you are building this month.',
    timestamp: new Date(Date.now() - 2 * 86400000).toISOString(),
  },
  {
    id: 'gm_2',
    groupId: 'grp_1',
    senderId: 'u_alex',
    content: 'Excited to be here! Finishing up a new batch of restored mid-century furniture pieces.',
    timestamp: new Date(Date.now() - 1.8 * 86400000).toISOString(),
  },
  {
    id: 'gm_3',
    groupId: 'grp_1',
    senderId: 'u_sarah',
    content: 'Awesome! We are hosting the Saturday evening rooftop meetup. Looking forward to seeing everyone.',
    timestamp: new Date(Date.now() - 1.5 * 86400000).toISOString(),
  },
];

const SEED_STORIES: Story[] = [
  {
    id: 'st_1',
    userId: 'u_jordan',
    userName: 'Jordan Smith',
    userAvatar: 'https://images.unsplash.com/photo-1507003211169-0a1dd7228f2d?w=200&auto=format&fit=crop&q=80',
    media: [{ type: 'image', url: 'https://images.unsplash.com/photo-1514432324607-a09d9b4aefdd?w=600&auto=format&fit=crop&q=80' }],
    content: 'Morning roast and ceramic testing session ☕',
    timestamp: new Date(Date.now() - 2 * 3600000).toISOString(),
    viewers: ['u_admin', 'u_sarah'],
    isExpired: false,
  },
  {
    id: 'st_2',
    userId: 'u_alex',
    userName: 'Alex Rivera',
    userAvatar: 'https://images.unsplash.com/photo-1500648767791-00dcc994a43e?w=200&auto=format&fit=crop&q=80',
    media: [{ type: 'image', url: 'https://images.unsplash.com/photo-1586023492125-27b2c045efd7?w=600&auto=format&fit=crop&q=80' }],
    content: 'Workshop tour: fresh wax on vintage leather!',
    timestamp: new Date(Date.now() - 5 * 3600000).toISOString(),
    viewers: ['u_jordan'],
    isExpired: false,
  },
];

const PRODUCTION_FIXTURE_STORY_IDS = new Set(SEED_STORIES.map(story => String(story.id)));

async function initializeDatabase() {
  const hasSupabaseConfig = Boolean(SUPABASE_URL && SUPABASE_SERVICE_ROLE_KEY);
  if (hasSupabaseConfig) {
    try {
      console.log('Connecting to Supabase...');
      supabaseAdmin = createClient(SUPABASE_URL!, SUPABASE_SERVICE_ROLE_KEY!, {
        auth: { autoRefreshToken: false, persistSession: false },
      });

      const { error } = await supabaseAdmin.from('app_records').select('id').limit(1);
      if (error) {
        throw new Error(`Supabase connection failed: ${error.message}. Apply the SQL migration in supabase/migrations first.`);
      }

    users = new SupabaseCollection<User>(supabaseAdmin, 'users');
    listings = new SupabaseCollection<Listing>(supabaseAdmin, 'listings');
    listingInteractions = new SupabaseCollection<ListingInteraction>(supabaseAdmin, 'listing_interactions');
    listingReports = new SupabaseCollection<ListingReport>(supabaseAdmin, 'listing_reports');
    businesses = new SupabaseCollection<Business>(supabaseAdmin, 'businesses');
    jobApplications = new SupabaseCollection<JobApplication>(supabaseAdmin, 'job_applications');
    sellerOrders = new SupabaseCollection<SellerOrder>(supabaseAdmin, 'seller_orders');
    messages = new SupabaseCollection<Message>(supabaseAdmin, 'messages');
    groups = new SupabaseCollection<Group>(supabaseAdmin, 'groups');
    groupMessages = new SupabaseCollection<GroupMessage>(supabaseAdmin, 'group_messages');
    adminLogs = new SupabaseCollection<AdminLog>(supabaseAdmin, 'admin_logs');
    accountViewSessions = new SupabaseCollection<AccountViewSessionRecord>(supabaseAdmin, 'account_view_sessions');
    adminBootstrap = new SupabaseCollection<AdminBootstrapClaim>(supabaseAdmin, 'admin_bootstrap');
    featureFlags = new SupabaseCollection<FeatureFlag>(supabaseAdmin, 'feature_flags');
    userRestrictions = new SupabaseCollection<UserRestriction>(supabaseAdmin, 'user_restrictions');
    stories = new SupabaseCollection<Story>(supabaseAdmin, 'stories');
    reels = new SupabaseCollection<Reel>(supabaseAdmin, 'reels');
    reelComments = new SupabaseCollection<ReelCommentRecord>(supabaseAdmin, 'reel_comments');
    supportTickets = new SupabaseCollection<SupportTicket>(supabaseAdmin, 'support_tickets');
    analytics = new SupabaseCollection<AnalyticsRecord>(supabaseAdmin, 'analytics');
    verificationRequests = new SupabaseCollection<VerificationRequest>(supabaseAdmin, 'verification_requests');
    crmProfiles = new SupabaseCollection<CrmProfile>(supabaseAdmin, 'crm_profiles');
    crmNotes = new SupabaseCollection<CrmNote>(supabaseAdmin, 'crm_notes');
    crmTasks = new SupabaseCollection<CrmTask>(supabaseAdmin, 'crm_tasks');
    disputes = new SupabaseCollection<DisputeRecord>(supabaseAdmin, 'disputes');
    categories = new SupabaseCollection<CategoryRecord>(supabaseAdmin, 'categories');
    riskRules = new SupabaseCollection<RiskRuleRecord>(supabaseAdmin, 'risk_rules');
    adCampaigns = new SupabaseCollection<AdCampaignRecord>(supabaseAdmin, 'ad_campaigns');
    cmsItems = new SupabaseCollection<CmsItemRecord>(supabaseAdmin, 'cms_items');
    notificationTemplates = new SupabaseCollection<NotificationTemplateRecord>(supabaseAdmin, 'notification_templates');
    approvalRequests = new SupabaseCollection<ApprovalRequestRecord>(supabaseAdmin, 'approval_requests');
    gdprRequests = new SupabaseCollection<GdprRequestRecord>(supabaseAdmin, 'gdpr_requests');
    staffNotifications = new SupabaseCollection<StaffNotificationRecord>(supabaseAdmin, 'staff_notifications');
    caseNotes = new SupabaseCollection<CaseNoteRecord>(supabaseAdmin, 'case_notes');
    caseHandovers = new SupabaseCollection<CaseHandoverRecord>(supabaseAdmin, 'case_handovers');

    const defaultFeatureFlags: FeatureFlag[] = [
      { name: 'instant_chat', enabled: true, scope: 'global', lastModified: new Date(), modifiedBy: 'system' },
      { name: 'reels_feed', enabled: true, scope: 'global', lastModified: new Date(), modifiedBy: 'system' },
    ];
    for (const flag of defaultFeatureFlags) {
      if (!(await featureFlags.findOne({ name: flag.name }))) {
        await featureFlags.insertOne(flag);
      }
    }
    databaseProvider = 'supabase';
    onDatabaseChange = null;
    console.log('Connected to Supabase Postgres');
    return;
    } catch (err) {
      console.error('Supabase initialization failed:', err);
      supabaseAdmin = null;
      if (process.env.NODE_ENV === 'production') throw err;
    }
  }

  if (process.env.NODE_ENV === 'production') {
    throw new Error('Production requires SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY; local fixture storage is disabled.');
  }

  databaseProvider = 'local';
  console.warn('Supabase is not configured. Using the local development data store; authentication and persistence require Supabase.');
  const DB_FILE_PATH = path.resolve(__dirname, 'data/buzzer_database.json');

  function saveToDisk() {
    try {
      const dir = path.dirname(DB_FILE_PATH);
      if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
      const dump = {
        users: (users as InMemoryCollection<User>).docs,
        listings: (listings as InMemoryCollection<Listing>).docs,
        listingInteractions: (listingInteractions as InMemoryCollection<ListingInteraction>).docs,
        listingReports: (listingReports as InMemoryCollection<ListingReport>).docs,
        businesses: (businesses as InMemoryCollection<Business>).docs,
        jobApplications: (jobApplications as InMemoryCollection<JobApplication>).docs,
        sellerOrders: (sellerOrders as InMemoryCollection<SellerOrder>).docs,
        messages: (messages as InMemoryCollection<Message>).docs,
        groups: (groups as InMemoryCollection<Group>).docs,
        groupMessages: (groupMessages as InMemoryCollection<GroupMessage>).docs,
        adminLogs: (adminLogs as InMemoryCollection<AdminLog>).docs,
        accountViewSessions: (accountViewSessions as InMemoryCollection<AccountViewSessionRecord>).docs,
        featureFlags: (featureFlags as InMemoryCollection<FeatureFlag>).docs,
        userRestrictions: (userRestrictions as InMemoryCollection<UserRestriction>).docs,
        stories: (stories as InMemoryCollection<Story>).docs,
        reels: (reels as InMemoryCollection<Reel>).docs,
        reelComments: (reelComments as InMemoryCollection<ReelCommentRecord>).docs,
        supportTickets: (supportTickets as InMemoryCollection<SupportTicket>).docs,
        analytics: (analytics as InMemoryCollection<AnalyticsRecord>).docs,
        verificationRequests: (verificationRequests as InMemoryCollection<VerificationRequest>).docs,
        crmProfiles: (crmProfiles as InMemoryCollection<CrmProfile>).docs,
        crmNotes: (crmNotes as InMemoryCollection<CrmNote>).docs,
        crmTasks: (crmTasks as InMemoryCollection<CrmTask>).docs,
        disputes: (disputes as InMemoryCollection<DisputeRecord>).docs,
        categories: (categories as InMemoryCollection<CategoryRecord>).docs,
        riskRules: (riskRules as InMemoryCollection<RiskRuleRecord>).docs,
        adCampaigns: (adCampaigns as InMemoryCollection<AdCampaignRecord>).docs,
        cmsItems: (cmsItems as InMemoryCollection<CmsItemRecord>).docs,
        notificationTemplates: (notificationTemplates as InMemoryCollection<NotificationTemplateRecord>).docs,
        approvalRequests: (approvalRequests as InMemoryCollection<ApprovalRequestRecord>).docs,
        gdprRequests: (gdprRequests as InMemoryCollection<GdprRequestRecord>).docs,
        staffNotifications: (staffNotifications as InMemoryCollection<StaffNotificationRecord>).docs,
        caseNotes: (caseNotes as InMemoryCollection<CaseNoteRecord>).docs,
        caseHandovers: (caseHandovers as InMemoryCollection<CaseHandoverRecord>).docs,
      };
      fs.writeFileSync(DB_FILE_PATH, JSON.stringify(dump, null, 2), 'utf-8');
    } catch (e) {
      console.warn('Failed to save database to disk:', e);
    }
  }

  let initialDump: any = null;
  try {
    if (fs.existsSync(DB_FILE_PATH)) {
      const raw = fs.readFileSync(DB_FILE_PATH, 'utf-8');
      initialDump = JSON.parse(raw);
      console.log('Loaded database from disk: data/buzzer_database.json');
    }
  } catch (e) {
    console.warn('Could not read existing database file, bootstrapping clean data:', e);
  }

  console.log('Booting local development database with sample fixture data.');
  users = new InMemoryCollection<User>(initialDump?.users || SEED_USERS);
  listings = new InMemoryCollection<Listing>(initialDump?.listings || SEED_LISTINGS);
  listingInteractions = new InMemoryCollection<ListingInteraction>(initialDump?.listingInteractions || []);
  listingReports = new InMemoryCollection<ListingReport>(initialDump?.listingReports || []);
  businesses = new InMemoryCollection<Business>(initialDump?.businesses || BUSINESSES_DATA);
  jobApplications = new InMemoryCollection<JobApplication>(initialDump?.jobApplications || []);
  sellerOrders = new InMemoryCollection<SellerOrder>(initialDump?.sellerOrders || []);
  messages = new InMemoryCollection<Message>(initialDump?.messages || []);
  groups = new InMemoryCollection<Group>(initialDump?.groups || SEED_GROUPS);
  groupMessages = new InMemoryCollection<GroupMessage>(initialDump?.groupMessages || SEED_GROUP_MESSAGES);
  adminLogs = new InMemoryCollection<AdminLog>(initialDump?.adminLogs || []);
  accountViewSessions = new InMemoryCollection<AccountViewSessionRecord>(initialDump?.accountViewSessions || []);
  featureFlags = new InMemoryCollection<FeatureFlag>(initialDump?.featureFlags || [
    { name: 'instant_chat', enabled: true, scope: 'global', lastModified: new Date(), modifiedBy: 'system' },
    { name: 'reels_feed', enabled: true, scope: 'global', lastModified: new Date(), modifiedBy: 'system' },
  ]);
  userRestrictions = new InMemoryCollection<UserRestriction>(initialDump?.userRestrictions || []);
  stories = new InMemoryCollection<Story>(initialDump?.stories || SEED_STORIES);
  reels = new InMemoryCollection<Reel>(initialDump?.reels || []);
  reelComments = new InMemoryCollection<ReelCommentRecord>(initialDump?.reelComments || []);
  supportTickets = new InMemoryCollection<SupportTicket>(initialDump?.supportTickets || [
    {
      ticketId: 'tck_101',
      userId: 'u_jordan',
      subject: 'Feature Suggestion: Category Filter Tags',
      description: 'Would love to filter marketplace listings by multiple tags.',
      priority: 'low',
      category: 'feature_request',
      status: 'open',
      createdAt: new Date(Date.now() - 3600000),
      updatedAt: new Date(Date.now() - 3600000),
    },
  ]);
  analytics = new InMemoryCollection<AnalyticsRecord>(initialDump?.analytics || [
    {
      date: new Date().toISOString().split('T')[0],
      metrics: { activeUsers: 31, newUsers: 30, messagesSent: 12, avgResponseTime: 45, errorRate: 0 },
      pageViews: { home: 34, marketplace: 22, messages: 18, jobs: 12, services: 9 },
      userActions: { login: 6, view_listing: 28, send_message: 8 },
    },
  ]);
  verificationRequests = new InMemoryCollection<VerificationRequest>(initialDump?.verificationRequests || []);
  crmProfiles = new InMemoryCollection<CrmProfile>(initialDump?.crmProfiles || []);
  crmNotes = new InMemoryCollection<CrmNote>(initialDump?.crmNotes || []);
  crmTasks = new InMemoryCollection<CrmTask>(initialDump?.crmTasks || []);
  disputes = new InMemoryCollection<DisputeRecord>(initialDump?.disputes || []);
  categories = new InMemoryCollection<CategoryRecord>(initialDump?.categories || []);
  riskRules = new InMemoryCollection<RiskRuleRecord>(initialDump?.riskRules || []);
  adCampaigns = new InMemoryCollection<AdCampaignRecord>(initialDump?.adCampaigns || []);
  cmsItems = new InMemoryCollection<CmsItemRecord>(initialDump?.cmsItems || []);
  notificationTemplates = new InMemoryCollection<NotificationTemplateRecord>(initialDump?.notificationTemplates || []);
  approvalRequests = new InMemoryCollection<ApprovalRequestRecord>(initialDump?.approvalRequests || []);
  gdprRequests = new InMemoryCollection<GdprRequestRecord>(initialDump?.gdprRequests || []);
  staffNotifications = new InMemoryCollection<StaffNotificationRecord>(initialDump?.staffNotifications || []);
  caseNotes = new InMemoryCollection<CaseNoteRecord>(initialDump?.caseNotes || []);
  caseHandovers = new InMemoryCollection<CaseHandoverRecord>(initialDump?.caseHandovers || []);

  onDatabaseChange = saveToDisk;
  saveToDisk();
}

// ── Socket.IO Setup ───────────────────────────────────────────

async function setupSocketIO() {
  const io = new SocketIOServer(server, {
    cors: { origin: '*', methods: ['GET', 'POST'], credentials: true },
  });
  socketServer = io;
  console.log('Socket.IO running on in-memory adapter');

  io.use(async (socket, next) => {
    const token = socket.handshake.auth?.token;
    if (typeof token === 'string' && token.startsWith(`${ACCOUNT_VIEW_TOKEN_PREFIX}.`)) {
      return next(new Error('Real-time features are unavailable during read-only account view'));
    }
    if (!supabaseAdmin) {
      socket.data.userId = typeof token === 'string' && token ? token : socket.id;
      return next();
    }
    if (typeof token !== 'string') {
      return next(new Error('Authentication required'));
    }

    try {
      const { data, error } = await supabaseAdmin.auth.getUser(token);
      if (error || !data.user) return next(new Error('Invalid or expired token'));
      socket.data.userId = data.user.id;
      next();
    } catch (error) {
      console.error('Socket authentication failed:', error);
      next(new Error('Unable to verify socket session'));
    }
  });

  io.on('connection', (socket) => {
    const userId = socket.data.userId as string;
    activeSocketConnections.set(userId, (activeSocketConnections.get(userId) ?? 0) + 1);
    socket.on('join-room', async (roomId: string) => {
      if (typeof roomId !== 'string' || !isConversationForUser(roomId, userId)) return;
      const peerId = getConversationPeerId(roomId, userId);
      try {
        if (peerId && !(await isBlockedBetween(userId, peerId))) socket.join(roomId);
      } catch (error) {
        console.error('Could not authorize chat room membership:', error);
      }
    });
    socket.on('leave-room', (roomId: string) => {
      if (typeof roomId === 'string' && isConversationForUser(roomId, userId)) {
        socket.leave(roomId);
      }
    });

    socket.on('join-admin-ops', async () => {
      try {
        const member = await users.findOne({ id: userId });
        const staffRole = member?.role === 'admin'
          ? member.staffRole
          : member?.role === 'moderator' ? 'moderator' : undefined;
        const token = socket.handshake.auth?.token;
        if (
          member &&
          !member.deletedAt &&
          staffRole &&
          VALID_ADMIN_STAFF_ROLES.includes(staffRole) &&
          !(typeof token === 'string' && isTokenRevokedByTimestamp(token, member.sessionsRevokedAt))
        ) {
          socket.join('admin:ops');
          socket.emit('admin:ops_joined', { ok: true });
        }
      } catch (error) {
        console.error('Could not authorize admin:ops socket room:', error);
      }
    });

    socket.on('leave-admin-ops', () => {
      socket.leave('admin:ops');
    });

    const emitCasePresence = (caseRoom: string) => {
      const viewers: Array<{ userId: string; name: string; department?: string; typing?: boolean }> = [];
      const roomSockets = io.sockets.adapter.rooms.get(caseRoom);
      if (roomSockets) {
        for (const sid of roomSockets) {
          const s = io.sockets.sockets.get(sid);
          if (s?.data?.caseViewer) {
            const existing = viewers.find(v => v.userId === s.data.caseViewer.userId);
            if (!existing) {
              viewers.push({
                userId: s.data.caseViewer.userId,
                name: s.data.caseViewer.name,
                department: s.data.caseViewer.department,
                typing: Boolean(s.data.caseTyping?.[caseRoom]),
              });
            } else if (s.data.caseTyping?.[caseRoom]) {
              existing.typing = true;
            }
          }
        }
      }
      io.to(caseRoom).emit('admin:case_presence', {
        caseKey: caseRoom.replace(/^admin:case:/, ''),
        viewers,
      });
    };

    socket.on('admin:case_join', async (payload: { entityType?: string; entityId?: string }) => {
      if (!socket.rooms.has('admin:ops')) return;
      if (typeof payload?.entityType !== 'string' || typeof payload?.entityId !== 'string') return;
      const caseRoom = `admin:case:${payload.entityType}:${payload.entityId}`;
      const member = await users.findOne({ id: userId });
      const staffRole = member?.role === 'admin' ? member.staffRole : member?.role === 'moderator' ? 'moderator' : undefined;
      socket.data.caseViewer = {
        userId,
        name: member?.name || 'Staff member',
        department: getDepartmentForRole(staffRole).label,
      };
      socket.join(caseRoom);
      emitCasePresence(caseRoom);
    });

    socket.on('admin:case_leave', (payload: { entityType?: string; entityId?: string }) => {
      if (typeof payload?.entityType !== 'string' || typeof payload?.entityId !== 'string') return;
      const caseRoom = `admin:case:${payload.entityType}:${payload.entityId}`;
      if (socket.data.caseTyping) delete socket.data.caseTyping[caseRoom];
      socket.leave(caseRoom);
      emitCasePresence(caseRoom);
    });

    socket.on('admin:case_typing', (payload: { entityType?: string; entityId?: string; typing?: boolean }) => {
      if (!socket.rooms.has('admin:ops')) return;
      if (typeof payload?.entityType !== 'string' || typeof payload?.entityId !== 'string') return;
      const caseRoom = `admin:case:${payload.entityType}:${payload.entityId}`;
      if (!socket.rooms.has(caseRoom)) return;
      socket.data.caseTyping = socket.data.caseTyping ?? {};
      socket.data.caseTyping[caseRoom] = Boolean(payload.typing);
      emitCasePresence(caseRoom);
    });

    socket.on('disconnecting', () => {
      for (const room of socket.rooms) {
        if (room.startsWith('admin:case:')) {
          setTimeout(() => emitCasePresence(room), 0);
        }
      }
    });

    socket.on('send-message', async (data: { roomId: string; message: any }) => {
      if (
        typeof data?.roomId === 'string' &&
        isConversationForUser(data.roomId, userId) &&
        socket.rooms.has(data.roomId)
      ) {
        const peerId = getConversationPeerId(data.roomId, userId);
        if (!peerId) return;
        try {
          if (!(await isBlockedBetween(userId, peerId))) {
            socket.to(data.roomId).emit('new-message', { ...data.message, roomId: data.roomId });
          }
        } catch (error) {
          console.error('Could not authorize real-time message relay:', error);
        }
      }
    });

    socket.on('typing', async (data: { roomId: string; userId: string; isTyping: boolean }) => {
      if (
        typeof data?.roomId === 'string' &&
        isConversationForUser(data.roomId, userId) &&
        socket.rooms.has(data.roomId)
      ) {
        const peerId = getConversationPeerId(data.roomId, userId);
        if (!peerId) return;
        try {
          if (!(await isBlockedBetween(userId, peerId))) {
            socket.to(data.roomId).emit('user-typing', {
              roomId: data.roomId,
              userId,
              isTyping: Boolean(data.isTyping),
            });
          }
        } catch (error) {
          console.error('Could not authorize typing event:', error);
        }
      }
    });

    socket.on('disconnect', () => {
      const connectionCount = activeSocketConnections.get(userId) ?? 1;
      if (connectionCount > 1) {
        activeSocketConnections.set(userId, connectionCount - 1);
        return;
      }

      activeSocketConnections.delete(userId);
      const lastSeenAt = new Date().toISOString();
      void users.findOne({ id: userId })
        .then(user => user ? users.updateOne({ id: userId }, { $set: { lastSeenAt } }) : undefined)
        .catch(error => console.error('Could not save last-seen timestamp:', error));
    });
  });

  return io;
}

// ── Helpers ───────────────────────────────────────────────────

function safeUser(u: User) {
  const safe = { ...u } as User & { passwordHash?: string };
  delete safe.passwordHash;
  delete safe.authUserId;
  delete safe.privacySettings;
  delete safe.blockedUserIds;
  delete safe.lastSeenAt;
  delete safe.deletedBy;
  return safe;
}

async function getSellerModeEnabled(user: User): Promise<boolean> {
  if (typeof user.sellerModeEnabled === 'boolean') return user.sellerModeEnabled;

  const [listingCount, businessCount, orderCount, ownedReelCount, sellerReelCount] = await Promise.all([
    listings.countDocuments({ userId: user.id }),
    businesses.countDocuments({ ownerId: user.id }),
    sellerOrders.countDocuments({ sellerId: user.id }),
    reels.countDocuments({ ownerId: user.id }),
    reels.countDocuments({ sellerId: user.id }),
  ]);
  return user.role === 'seller' || Boolean(user.storeName || user.storeSlug) ||
    listingCount > 0 || businessCount > 0 || orderCount > 0 || ownedReelCount > 0 || sellerReelCount > 0;
}

async function getOrCreateAuthProfile(authUser: {
  id: string;
  email?: string;
  user_metadata?: Record<string, unknown>;
}): Promise<User> {
  const email = authUser.email?.trim().toLowerCase();
  const profileById = await users.findOne({ id: authUser.id });
  const profileByEmail = email
    ? (await users.find().toArray()).find(
      user => user.email?.trim().toLowerCase() === email,
    ) ?? null
    : null;

  if (profileById) {
    if (profileByEmail && profileByEmail.id !== authUser.id) {
      const linkedProfile: User = {
        ...profileByEmail,
        ...profileById,
        id: authUser.id,
        authUserId: authUser.id,
        staffSetupPending: false,
        email: email ?? profileById.email,
        name: profileByEmail.name || profileById.name,
        role: profileByEmail.role === 'admin' ? 'admin' : profileById.role,
        ...(profileByEmail.role === 'admin' ? {
          staffRole: profileByEmail.staffRole,
          staffTitle: profileByEmail.staffTitle,
        } : {}),
      };
      const { id: _id, ...profileFields } = linkedProfile;
      await users.updateOne({ id: authUser.id }, { $set: profileFields });
      await users.deleteOne({ id: profileByEmail.id });
      return linkedProfile;
    }
    if (profileById.authUserId !== authUser.id || profileById.staffSetupPending) {
      const updates = { authUserId: authUser.id, staffSetupPending: false };
      await users.updateOne({ id: authUser.id }, { $set: updates });
      return { ...profileById, ...updates };
    }
    return profileById;
  }

  if (profileByEmail) {
    const linkedProfile = {
      ...profileByEmail,
      id: authUser.id,
      authUserId: authUser.id,
      email: email ?? profileByEmail.email,
      staffSetupPending: false,
    };
    if (databaseProvider === 'supabase') {
      await users.insertOne(linkedProfile);
      await users.deleteOne({ id: profileByEmail.id });
    } else {
      await users.updateOne({ id: profileByEmail.id }, {
        $set: {
          id: authUser.id,
          authUserId: authUser.id,
          email,
          staffSetupPending: false,
        },
      });
    }
    return linkedProfile;
  }

  const metadataName = authUser.user_metadata?.name;
  const createdProfile: User = {
    id: authUser.id,
    authUserId: authUser.id,
    email,
    name: typeof metadataName === 'string' && metadataName.trim()
      ? metadataName.trim()
      : email?.split('@')[0] ?? 'Buzzer user',
    role: 'user',
    sellerModeEnabled: false,
    createdAt: new Date().toISOString(),
  };
  await users.insertOne(createdProfile);
  return createdProfile;
}

function uid() {
  return Math.random().toString(36).substring(2, 15) + Math.random().toString(36).substring(2, 15);
}

function requestActorId(req: any): string {
  return req.actorUserId ?? req.user.userId;
}

function uniqueStringIds(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  const ids = new Set<string>();
  for (const id of value) {
    if (typeof id === 'string') ids.add(id);
  }
  return [...ids];
}

function getAccountPrivacySettings(user: User | null | undefined): AccountPrivacySettings {
  return parseAccountPrivacySettings(user?.privacySettings) ?? DEFAULT_ACCOUNT_PRIVACY_SETTINGS;
}

async function isBlockedBetween(firstUserId: string, secondUserId: string): Promise<boolean> {
  const [first, second] = await Promise.all([
    users.findOne({ id: firstUserId }),
    users.findOne({ id: secondUserId }),
  ]);
  return Boolean(
    first?.blockedUserIds?.includes(secondUserId) ||
    second?.blockedUserIds?.includes(firstUserId)
  );
}

async function getDirectContactIds(userId: string): Promise<Set<string>> {
  const [sent, received] = await Promise.all([
    messages.find({ senderId: userId }).toArray(),
    messages.find({ recipientId: userId }).toArray(),
  ]);
  const contactIds = new Set<string>();
  for (const message of [...sent, ...received]) {
    const peerId = getConversationPeerId(message.chatId, userId);
    if (peerId && peerId !== userId) contactIds.add(peerId);
    if (message.recipientId && message.recipientId !== userId) contactIds.add(message.recipientId);
    if (message.senderId !== userId) contactIds.add(message.senderId);
  }
  return contactIds;
}

function publicContactProfile(user: User, showDetails: boolean) {
  return {
    id: user.id,
    name: user.name,
    ...(showDetails ? {
      profileImageUrl: user.profileImageUrl,
      bio: user.bio,
      location: user.location,
      contactPhone: user.contactPhone,
      whatsapp: user.whatsapp,
      viber: user.viber,
      telegram: user.telegram,
      signal: user.signal,
      messenger: user.messenger,
    } : {}),
  };
}

function listingDataForOwner(section: string, data: Record<string, any>, id: string, ownerName: string) {
  const normalized = { ...data };
  for (const field of [
    'verified', 'rating', 'reviews', 'sellerRating', 'distance', 'followers',
    'featured', 'attendees', 'attending', 'isAttending',
  ]) {
    delete normalized[field];
  }
  return {
    ...normalized,
    id,
    seller: ownerName,
    ...(section === 'service' ? { name: ownerName } : {}),
  };
}

async function authenticateRequest(req: any, res: any): Promise<boolean> {
  const header = req.headers.authorization;
  if (!header?.startsWith('Bearer ')) {
    res.status(401).json({ message: 'Unauthorized' });
    return false;
  }
  const token = header.slice('Bearer '.length);
  if (token.startsWith(`${ACCOUNT_VIEW_TOKEN_PREFIX}.`)) {
    const accountView = verifyAccountViewToken(token, SUPABASE_SERVICE_ROLE_KEY);
    if (!accountView) {
      res.status(401).json({ message: 'Account-view session is invalid or expired' });
      return false;
    }
    if (!canUseAccountViewRequest(req.method, req.path)) {
      res.status(403).json({ message: 'Account-view sessions are read-only' });
      return false;
    }

    try {
      const [actor, target, session] = await Promise.all([
        users.findOne({ id: accountView.actorId }),
        users.findOne({ id: accountView.targetId }),
        accountViewSessions.findOne({ id: accountView.sessionId }),
      ]);
      if (
        !session ||
        session.endedAt ||
        session.actorId !== accountView.actorId ||
        session.targetId !== accountView.targetId ||
        session.expiresAt <= Date.now()
      ) {
        res.status(401).json({ message: 'Account-view session is no longer active' });
        return false;
      }
      const actorStaffRole = actor?.role === 'admin'
        ? actor.staffRole
        : actor?.role === 'moderator' ? 'moderator' : undefined;
      const validRoles: readonly AdminStaffRole[] = VALID_ADMIN_STAFF_ROLES;
      if (!actor || !actorStaffRole || !validRoles.includes(actorStaffRole) || actor.deletedAt) {
        res.status(403).json({ message: 'The staff account that started this view no longer has access' });
        return false;
      }
      if (!target || target.deletedAt || target.staffSetupPending) {
        res.status(403).json({ message: 'This account is no longer available for account view' });
        return false;
      }
      if (!canEnterAccountView({
        actorId: actor.id,
        actorStaffRole,
        actorAccessLevel: actor.accountViewAccess,
        target,
      })) {
        res.status(403).json({ message: 'The staff account no longer has access to this account' });
        return false;
      }

      req.user = { userId: target.id, identifier: target.email ?? '' };
      req.actorUserId = actor.id;
      req.impersonation = accountView;
      req.effectiveUser = target;
      req.authUser = {
        id: target.id,
        email: target.email,
        user_metadata: { name: target.name },
      };
      return true;
    } catch (error) {
      console.error('Account-view session authorization failed:', error);
      res.status(503).json({ message: 'Unable to verify account-view access' });
      return false;
    }
  }

  if (!supabaseAdmin) {
    res.status(503).json({ message: 'Supabase Auth is not configured on the server' });
    return false;
  }

  try {
    const { data, error } = await supabaseAdmin.auth.getUser(token);
    if (error || !data.user) {
      res.status(401).json({ message: 'Invalid or expired token' });
      return false;
    }

    const profile = await users.findOne({ id: data.user.id });
    if (profile?.deletedAt) {
      res.status(403).json({
        code: 'account_deactivated',
        message: 'This account has been deactivated. Contact an administrator to restore access.',
      });
      return false;
    }
    if (isTokenRevokedByTimestamp(token, profile?.sessionsRevokedAt)) {
      res.status(401).json({
        code: 'session_revoked',
        message: 'Your session has been revoked by an administrator. Please sign in again.',
      });
      return false;
    }

    req.user = {
      userId: data.user.id,
      identifier: data.user.email ?? '',
    };
    req.actorUserId = data.user.id;
    req.authUser = data.user;
    return true;
  } catch (error) {
    console.error('Supabase token verification failed:', error);
    res.status(503).json({ message: 'Unable to verify the Supabase session' });
    return false;
  }
}

async function authMiddleware(req: any, res: any, next: any) {
  if (await authenticateRequest(req, res)) next();
}

async function optionalAuthMiddleware(req: any, res: any, next: any) {
  const header = req.headers.authorization;
  if (!header?.startsWith('Bearer ')) return next();
  if (await authenticateRequest(req, res)) next();
}

async function adminMiddleware(req: any, res: any, next: any) {
  if (!(await authenticateRequest(req, res))) return;
  try {
    const user = await users.findOne({ id: req.user.userId });
    const staffRole = user?.role === 'admin'
      ? user.staffRole
      : user?.role === 'moderator' ? 'moderator' : undefined;
    const validRoles = VALID_ADMIN_STAFF_ROLES;
    if (!user || !staffRole || !validRoles.includes(staffRole)) {
      return res.status(403).json({ message: 'Admin access required' });
    }
    req.staffRole = staffRole;
    req.moderationVerticals = Array.isArray(user.moderationVerticals) ? user.moderationVerticals : [];
    next();
  } catch (error) {
    console.error('Admin authorization lookup failed:', error);
    res.status(500).json({ message: 'Unable to verify admin access' });
  }
}

function requirePermission(permission: AdminPermission) {
  return (req: any, res: any, next: any) => {
    const role = req.staffRole as AdminStaffRole | undefined;
    if (!role || !STAFF_ROLE_PERMISSIONS[role].includes(permission)) {
      return res.status(403).json({ message: `Permission required: ${permission}` });
    }
    next();
  };
}

function defaultCrmProfile(userId: string, updatedBy = 'system'): CrmProfile {
  const now = new Date().toISOString();
  return {
    id: userId,
    userId,
    segment: 'unassigned',
    tags: [],
    marketingConsent: 'unknown',
    updatedAt: now,
    updatedBy,
  };
}

async function getOrCreateCrmProfile(userId: string, updatedBy: string) {
  const existing = await crmProfiles.findOne({ userId });
  if (existing) return existing;
  const profile = defaultCrmProfile(userId, updatedBy);
  await crmProfiles.updateOne({ id: profile.id }, { $set: profile }, { upsert: true });
  return profile;
}

async function getCrmStaffOptions(actorRole: string | undefined, actorId: string) {
  const validRoles: readonly AdminStaffRole[] = VALID_ADMIN_STAFF_ROLES;
  const staff = await users.find().toArray();
  const options = staff
    .filter(user => !user.deletedAt && ((user.role === 'admin' && validRoles.includes(user.staffRole as AdminStaffRole)) || user.role === 'moderator'))
    .map(user => ({
      id: user.id,
      name: user.name || user.email || 'Staff member',
      staffRole: user.staffRole ?? 'moderator',
    }));
  return filterVisibleStaffOptions(actorRole, actorId, options);
}

async function getHiddenAccountIds(actorRole: string | undefined) {
  if (actorRole === 'superadmin') return new Set<string>();
  const [adminAccounts, legacyModerators, superadminAccounts, explicitSuperadmins] = await Promise.all([
    users.find({ role: 'admin' }).toArray(),
    users.find({ role: 'moderator' }).toArray(),
    users.find({ role: 'superadmin' }).toArray(),
    users.find({ staffRole: 'superadmin' }).toArray(),
  ]);
  const staffAccounts = [...adminAccounts, ...legacyModerators, ...superadminAccounts, ...explicitSuperadmins];
  return new Set(
    staffAccounts
      .filter(account => !canViewStaffAccount(actorRole, account))
      .map(account => account.id),
  );
}

function logReferencesHiddenAccount(log: AdminLog, hiddenIds: ReadonlySet<string>) {
  const containsHiddenAccount = (value: unknown): boolean => {
    if (typeof value === 'string') return hiddenIds.has(value);
    if (Array.isArray(value)) return value.some(containsHiddenAccount);
    if (value && typeof value === 'object') return Object.values(value).some(containsHiddenAccount);
    return false;
  };
  return hiddenIds.has(log.performedBy) || containsHiddenAccount(log.details ?? {});
}

function emitAdminEvent(module: string, action: string, id?: string) {
  try {
    socketServer?.to('admin:ops').emit('admin:queue_updated', {
      module,
      action,
      id,
      at: new Date().toISOString(),
    });
  } catch (error) {
    console.error('Failed to emit admin realtime event:', error);
  }
}

function visibleSupportTicket(
  ticket: SupportTicket,
  actorRole: string | undefined,
  actorId: string,
  staffLookup?: Map<string, { id: string; name: string; staffRole?: string; staffTier?: number; availabilityStatus?: string }>,
) {
  const { userId, assignedTo, responses, ...visibleTicket } = ticket;
  const isStaffViewer = Boolean(actorRole && VALID_ADMIN_STAFF_ROLES.includes(actorRole as AdminStaffRole));
  const assignedToOtherStaff = actorRole !== 'superadmin' && Boolean(assignedTo) && assignedTo !== actorId;
  const owner = isStaffViewer && assignedTo ? staffLookup?.get(assignedTo) : undefined;
  const ownerCard = owner ? sanitizeColleagueCard(owner) : undefined;
  const sla = isStaffViewer
    ? evaluateTicketSla({
        createdAt: ticket.createdAt,
        priority: ticket.priority,
        status: ticket.status,
        firstResponseAt: ticket.firstResponseAt,
      })
    : undefined;
  const filteredResponses = responses
    ? responses
      .filter(response => isStaffViewer || !(response as { isInternal?: boolean }).isInternal)
      .map(response => {
        const responder = isStaffViewer && response.responderId ? staffLookup?.get(response.responderId) : undefined;
        const enriched = {
          ...response,
          responderName: response.responderName ?? (responder ? responder.name : (isStaffViewer ? undefined : 'Buzzer Support')),
          responderRole: response.responderRole ?? responder?.staffRole,
          responderDepartment: response.responderDepartment ?? (responder?.staffRole ? getDepartmentForRole(responder.staffRole).label : undefined),
        };
        if (actorRole === 'superadmin') return enriched;
        const visibleResponse = { ...enriched };
        delete visibleResponse.responderId;
        return visibleResponse;
      })
    : undefined;
  return {
    ...visibleTicket,
    ...(actorRole === 'superadmin' ? { userId } : {}),
    ...(!assignedToOtherStaff && assignedTo ? { assignedTo } : {}),
    ...(assignedToOtherStaff ? { assignedToOtherStaff: true } : {}),
    ...(ownerCard ? {
      ownerName: ownerCard.name,
      ownerRole: ownerCard.staffRole,
      ownerDepartment: ownerCard.departmentLabel,
      ownerAvailability: ownerCard.availability,
    } : {}),
    ...(sla ? { sla } : {}),
    ...(ticket.updatedAt ? { version: new Date(ticket.updatedAt).toISOString() } : {}),
    ...(filteredResponses ? { responses: filteredResponses } : {}),
  };
}

async function getAccountDirectoryContext() {
  const [allUsers, sellerListings, sellerBusinesses, sellerOrdersForDirectory, sellerReels, profiles] = await Promise.all([
    users.find().sort({ createdAt: -1 }).toArray(),
    listings.find().toArray(),
    businesses.find().toArray(),
    sellerOrders.find().toArray(),
    reels.find().toArray(),
    crmProfiles.find().toArray(),
  ]);
  const sellerActivityIds = new Set([
    ...sellerListings.map(listing => listing.userId),
    ...sellerBusinesses.map(business => business.ownerId),
    ...sellerOrdersForDirectory.map(order => order.sellerId),
    ...sellerReels.flatMap(reel => [reel.ownerId, reel.sellerId]),
  ].filter((id): id is string => typeof id === 'string' && id.length > 0));
  const sellerIds = new Set(allUsers
    .filter(user => user.sellerModeEnabled === true ||
      (user.sellerModeEnabled !== false && (user.role === 'seller' || sellerActivityIds.has(user.id))))
    .map(user => user.id));
  return {
    allUsers,
    sellerIds,
    profilesByUser: new Map(profiles.map(profile => [profile.userId, profile])),
    sellerOrdersForDirectory,
  };
}

async function isFeatureEnabled(name: string) {
  const flag = await featureFlags.findOne({ name });
  return flag?.enabled !== false;
}

function requireFeature(name: string) {
  return async (_req: any, res: any, next: any) => {
    try {
      if (!(await isFeatureEnabled(name))) {
        return res.status(403).json({ success: false, message: `The ${name} feature is currently disabled` });
      }
      next();
    } catch (error) {
      console.error(`Feature flag lookup failed for ${name}:`, error);
      res.status(500).json({ success: false, message: 'Could not verify feature availability' });
    }
  };
}

// ── Auth API Routes ───────────────────────────────────────────

app.get('/api/auth/me', authMiddleware, async (req: any, res) => {
  try {
    if (req.impersonation) {
      const sellerModeEnabled = await getSellerModeEnabled(req.effectiveUser);
      return res.json({ success: true, user: safeUser({ ...req.effectiveUser, sellerModeEnabled }) });
    }
    const user = await getOrCreateAuthProfile(req.authUser);
    const sellerModeEnabled = await getSellerModeEnabled(user);
    res.json({ success: true, user: safeUser({ ...user, sellerModeEnabled }) });
  } catch (error) {
    console.error('Authenticated user profile lookup failed:', error);
    res.status(500).json({ message: 'Could not load the authenticated user profile' });
  }
});

app.post('/api/admin/bootstrap', authMiddleware, async (req: any, res) => {
  const userId = req.user.userId as string;
  const authenticatedEmail = typeof req.authUser?.email === 'string' ? req.authUser.email.trim().toLowerCase() : '';
  try {
    const profile = await users.findOne({ id: userId });
    if (!profile) return res.status(404).json({ success: false, message: 'Your Buzzer profile could not be found' });

    const currentSuperadmin = await users.findOne({ role: 'admin', staffRole: 'superadmin' });
    const currentClaim = await adminBootstrap.findOne({ id: 'initial-superadmin' });
    const blockReason = getFirstAdminBootstrapBlockReason({
      configuredEmail: INITIAL_SUPERADMIN_EMAIL,
      authenticatedEmail,
      emailConfirmed: Boolean(req.authUser?.email_confirmed_at),
      profileRole: profile.role,
      hasSuperadmin: Boolean(currentSuperadmin),
      claimantUserId: currentClaim?.claimedBy,
      userId,
    });

    if (blockReason) {
      const status = blockReason === 'setup_disabled' ? 503 :
        blockReason === 'already_configured' || blockReason === 'already_claimed' || blockReason === 'account_not_eligible' ? 409 : 403;
      const message = blockReason === 'setup_disabled'
        ? 'First-admin setup is disabled. Configure INITIAL_SUPERADMIN_EMAIL before using this page.'
        : blockReason === 'email_unverified'
          ? 'Confirm your Buzzer email address before setting up the first administrator.'
          : blockReason === 'already_configured' || blockReason === 'already_claimed'
            ? 'First-admin setup has already been claimed.'
            : blockReason === 'account_not_eligible'
              ? 'Only a standard Buzzer account can claim first-admin setup.'
              : 'This account is not authorized for first-admin setup.';
      return res.status(status).json({ success: false, message });
    }

    if (!currentClaim) {
      try {
        await adminBootstrap.insertOne({
          id: 'initial-superadmin',
          claimedBy: userId,
          claimedAt: new Date().toISOString(),
        });
      } catch (error) {
        const winningClaim = await adminBootstrap.findOne({ id: 'initial-superadmin' });
        if (!winningClaim) throw error;
        if (winningClaim.claimedBy !== userId) {
          return res.status(409).json({ success: false, message: 'First-admin setup has already been claimed.' });
        }
      }
    }

    const updated = await users.updateOne(
      { id: userId, role: 'user' },
      { $set: { role: 'admin', staffRole: 'superadmin' } },
    );
    const superadmin = await users.findOne({ id: userId, role: 'admin', staffRole: 'superadmin' });
    if (!superadmin) {
      console.error(`Initial superadmin profile update failed for authenticated user ${userId}:`, updated);
      return res.status(500).json({ success: false, message: 'Could not grant initial administrator access. You may retry setup with this account.' });
    }

    if (updated.modifiedCount > 0) {
      try {
        await adminLogs.insertOne({
          id: uid(),
          action: 'bootstrap_initial_superadmin',
          performedBy: userId,
          timestamp: new Date(),
          details: { targetUserId: userId, staffRole: 'superadmin' },
        });
      } catch (error) {
        console.error(`Initial superadmin was granted but audit logging failed for user ${userId}:`, error);
        return res.status(500).json({
          success: false,
          message: 'Superadmin access was granted, but the audit log could not be written. Sign in again and notify the platform operator.',
        });
      }
    }
    res.json({ success: true, message: 'Initial superadmin access is ready.' });
  } catch (error) {
    console.error(`Initial superadmin setup failed for authenticated user ${userId}:`, error);
    res.status(500).json({ success: false, message: 'Could not complete first-admin setup. You may retry with this account.' });
  }
});

// ── Listings API ──────────────────────────────────────────────

app.get('/api/stores/:slug', async (req, res) => {
  try {
    const key = String(req.params.slug ?? '').trim();
    const owner = await users.findOne({ id: key }) ??
      (await users.find().toArray()).find(user => user.storeSlug === key.toLowerCase());
    if (!owner || owner.sellerModeEnabled === false) {
      return res.status(404).json({ success: false, message: 'Store not found' });
    }

    const activeListings = await listings.find({ userId: owner.id, status: 'active' }).sort({ createdAt: -1 }).toArray();
    res.json({
      success: true,
      store: {
        id: owner.id,
        name: owner.storeName || owner.name,
        slug: owner.storeSlug || owner.id,
        tagline: owner.storeTagline || '',
        description: owner.storeDescription || owner.bio || '',
        logoUrl: owner.storeLogoUrl || owner.profileImageUrl || '',
        bannerUrl: owner.storeBannerUrl || '',
        website: owner.storeWebsite || '',
        contactPhone: owner.storeContactPhone || '',
        email: owner.storeEmail || '',
        location: owner.location || '',
        listingCount: activeListings.length,
      },
      listings: activeListings.map(listing => ({
        ...listing,
        data: listingDataForOwner(listing.section, listing.data, listing.id, owner.storeName || owner.name),
        sellerName: owner.storeName || owner.name,
        owner: {
          id: owner.id,
          name: owner.storeName || owner.name,
          profileImageUrl: owner.storeLogoUrl || owner.profileImageUrl,
          bio: owner.storeDescription || owner.bio,
          location: owner.location,
          storeSlug: owner.storeSlug,
        },
      })),
    });
  } catch (error) {
    console.error('Public storefront lookup failed:', error);
    res.status(500).json({ success: false, message: 'Could not load this storefront' });
  }
});

app.get('/api/listings', async (_req, res) => {
  try {
    const all = (await listings.find({ status: 'active' }).sort({ createdAt: -1 }).toArray())
      .filter(listing => databaseProvider !== 'supabase' || !PRODUCTION_FIXTURE_LISTING_IDS.has(String(listing.id)))
      .sort((left, right) => {
        const leftFeatured = left.promotionEndAt && new Date(left.promotionEndAt).getTime() > Date.now();
        const rightFeatured = right.promotionEndAt && new Date(right.promotionEndAt).getTime() > Date.now();
        return Number(Boolean(rightFeatured)) - Number(Boolean(leftFeatured));
      });
    const ownerIds = [...new Set(all.map(listing => listing.userId))];
    const owners = await users.find(
      { id: { $in: ownerIds } },
      { projection: {
        id: 1, name: 1, profileImageUrl: 1, bio: 1, location: 1,
        storeName: 1, storeSlug: 1, storeDescription: 1, storeLogoUrl: 1, sellerModeEnabled: 1,
      } },
    ).toArray();
    const ownerById = new Map(owners.map(owner => [owner.id, owner]));
    res.json({
      success: true,
      listings: all.flatMap(listing => {
        const owner = ownerById.get(listing.userId);
        if (!owner || owner.sellerModeEnabled === false) return [];
        return [{
          ...listing,
          data: listingDataForOwner(listing.section, listing.data, listing.id, owner.storeName || owner.name),
          sellerName: owner.storeName || owner.name,
          owner: {
            id: owner.id,
            name: owner.storeName || owner.name,
            profileImageUrl: owner.storeLogoUrl || owner.profileImageUrl,
            bio: owner.storeDescription || owner.bio,
            location: owner.location,
            storeName: owner.storeName,
            storeSlug: owner.storeSlug,
          },
        }];
      }),
    });
  } catch (err: any) { res.status(500).json({ message: err.message }); }
});

app.get('/api/listings/mine', authMiddleware, async (req: any, res) => {
  try {
    const mine = await listings.find({ userId: req.user.userId }).sort({ createdAt: -1 }).toArray();
    res.json({ success: true, listings: mine });
  } catch (err: any) { res.status(500).json({ message: err.message }); }
});

app.post('/api/listings', authMiddleware, async (req: any, res) => {
  const { section, data } = req.body;
  const supportedSections = ['marketplace', 'job', 'service', 'real-estate', 'transport', 'event'];
  if (!supportedSections.includes(section) || !data || typeof data !== 'object' || Array.isArray(data)) {
    return res.status(400).json({ message: 'A supported section and listing data are required' });
  }
  const sectionFeature: Record<string, string> = {
    marketplace: 'marketplace',
    job: 'job_posting',
    service: 'business_features',
    'real-estate': 'real_estate',
    transport: 'taxi_service',
    event: 'event_creation',
  };
  if (!(await isFeatureEnabled(sectionFeature[section]))) {
    return res.status(403).json({ success: false, message: `New ${section} listings are currently disabled` });
  }
  const moderationEnabled = await isFeatureEnabled('content_moderation');
  const owner = await users.findOne({ id: req.user.userId });
  if (!owner) return res.status(401).json({ message: 'Sign in again to publish a listing' });
  if (!await getSellerModeEnabled(owner)) {
    return res.status(403).json({ success: false, message: 'Seller mode is off. Turn it on in Profile & Settings to publish listings.' });
  }
  const id = 'lst_' + uid();
  const risk = await evaluateListingRisk({ section, userId: req.user.userId, data }, { riskRules, categories, listings });
  const listing: Listing = {
    id,
    section,
    data: listingDataForOwner(section, data, id, owner.name),
    userId: req.user.userId,
    status: moderationEnabled || risk.shouldHoldReview || risk.riskScore >= 60 ? 'pending_review' : risk.riskScore >= 35 ? 'flagged' : 'active',
    createdAt: new Date().toISOString(),
    riskScore: risk.riskScore,
    riskFlags: risk.riskFlags,
    riskSummary: risk.riskSummary,
  };
  try {
    await listings.insertOne(listing);
    if (listing.status === 'pending_review' || listing.status === 'flagged') {
      emitAdminEvent('moderation', 'listing_queued', listing.id);
    }
    res.json({
      success: true,
      listing: {
        ...listing,
        sellerName: owner.name,
        owner: {
          id: owner.id,
          name: owner.name,
          profileImageUrl: owner.profileImageUrl,
          bio: owner.bio,
          location: owner.location,
        },
      },
    });
  } catch (err: any) {
    res.status(500).json({ message: err.message });
  }
});

app.put('/api/listings/:id', authMiddleware, async (req: any, res) => {
  const { id } = req.params;
  const { data } = req.body;
  if (!data || typeof data !== 'object' || Array.isArray(data)) {
    return res.status(400).json({ message: 'Listing data is required' });
  }
  const listing = await listings.findOne({ id });
  if (!listing) return res.status(404).json({ message: 'Listing not found' });
  if (listing.userId !== req.user.userId) return res.status(403).json({ message: 'Not your listing' });
  const owner = await users.findOne({ id: req.user.userId }, {
    projection: { id: 1, name: 1, profileImageUrl: 1, bio: 1, location: 1 },
  });
  if (!owner) return res.status(401).json({ message: 'Sign in again to update this listing' });
  const updatedData = listingDataForOwner(listing.section, data, id, owner.name);
  const risk = await evaluateListingRisk({ section: listing.section, userId: req.user.userId, data: updatedData }, { riskRules, categories, listings });
  const moderationEnabled = await isFeatureEnabled('content_moderation');
  const updatedStatus = (moderationEnabled || risk.shouldHoldReview || risk.riskScore >= 60) && ['active', 'flagged', 'rejected'].includes(listing.status)
    ? 'pending_review'
    : listing.status;
  const editSnapshot: ListingEditSnapshot = {
    editedAt: new Date().toISOString(),
    editedBy: req.user.userId,
    previousTitle: String(listing.data?.title ?? listing.data?.name ?? ''),
    newTitle: String(updatedData?.title ?? updatedData?.name ?? ''),
    previousPrice: listing.data?.price,
    newPrice: updatedData?.price,
    previousStatus: listing.status,
    newStatus: updatedStatus,
  };
  const editHistory = [...(Array.isArray(listing.editHistory) ? listing.editHistory : []), editSnapshot].slice(-20);
  await listings.updateOne({ id }, {
    $set: {
      data: updatedData,
      status: updatedStatus,
      riskScore: risk.riskScore,
      riskFlags: risk.riskFlags,
      riskSummary: risk.riskSummary,
      editHistory,
    },
  });
  if (updatedStatus === 'pending_review' || updatedStatus === 'flagged') {
    emitAdminEvent('moderation', 'listing_updated', id);
  }
  res.json({
    success: true,
    listing: {
      ...listing,
      data: updatedData,
      status: updatedStatus,
      sellerName: owner.name,
      owner: {
        id: owner.id,
        name: owner.name,
        profileImageUrl: owner.profileImageUrl,
        bio: owner.bio,
        location: owner.location,
      },
    },
  });
});

app.patch('/api/listings/:id/status', authMiddleware, async (req: any, res) => {
  const { id } = req.params;
  const { status } = req.body;
  if (!['active', 'paused', 'sold'].includes(status)) return res.status(400).json({ message: 'Invalid status' });
  const listing = await listings.findOne({ id });
  if (!listing) return res.status(404).json({ message: 'Listing not found' });
  if (listing.userId !== req.user.userId) return res.status(403).json({ message: 'Not your listing' });
  const isAwaitingReview = ['pending_review', 'flagged', 'rejected'].includes(listing.status);
  const canPublishWithoutReview = isAwaitingReview && status === 'active' &&
    !(await isFeatureEnabled('content_moderation'));
  if (isAwaitingReview && !canPublishWithoutReview) {
    return res.status(409).json({ message: 'This listing must be approved by moderation before it can be published or changed' });
  }
  await listings.updateOne({ id }, { $set: { status } });
  res.json({ success: true });
});

app.patch('/api/listings/:id/promotion', authMiddleware, async (req: any, res) => {
  try {
    const listing = await listings.findOne({ id: req.params.id });
    if (!listing) return res.status(404).json({ success: false, message: 'Listing not found' });
    if (listing.userId !== req.user.userId) return res.status(403).json({ success: false, message: 'Not your listing' });
    if (listing.status !== 'active') {
      return res.status(409).json({ success: false, message: 'Only active listings can be featured' });
    }
    if (typeof req.body.active !== 'boolean') {
      return res.status(400).json({ success: false, message: 'Choose whether to enable or disable featuring' });
    }

    const promotionEndAt = req.body.active
      ? new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString()
      : undefined;
    await listings.updateOne(
      { id: listing.id },
      promotionEndAt
        ? { $set: { promotionEndAt } }
        : { $unset: { promotionEndAt: true } },
    );
    res.json({ success: true, promotionEndAt: promotionEndAt ?? null });
  } catch (error) {
    console.error('Listing promotion update failed:', error);
    res.status(500).json({ success: false, message: 'Could not update listing promotion' });
  }
});

app.delete('/api/listings/:id', authMiddleware, async (req: any, res) => {
  const { id } = req.params;
  const listing = await listings.findOne({ id });
  if (!listing) return res.status(404).json({ message: 'Listing not found' });
  if (listing.userId !== req.user.userId) return res.status(403).json({ message: 'Not your listing' });
  await listings.deleteOne({ id });
  res.json({ success: true });
});

app.get('/api/orders/mine', authMiddleware, async (req: any, res) => {
  try {
    const orders = await sellerOrders.find({ sellerId: req.user.userId }).sort({ updatedAt: -1 }).toArray();
    res.json({ success: true, orders });
  } catch (error) {
    console.error('Seller order lookup failed:', error);
    res.status(500).json({ success: false, message: 'Could not load seller orders' });
  }
});

app.get('/api/orders/buyer', authMiddleware, async (req: any, res) => {
  try {
    const orders = await sellerOrders.find({ buyerId: req.user.userId }).sort({ updatedAt: -1 }).limit(200).toArray();
    const sellerIds = [...new Set(orders.map(order => order.sellerId))];
    const sellers = await users.find({ id: { $in: sellerIds } }, { projection: { id: 1, name: 1 } }).toArray();
    const sellerNames = new Map(sellers.map(seller => [seller.id, seller.name]));
    res.json({
      success: true,
      orders: orders.map(order => ({ ...order, sellerName: sellerNames.get(order.sellerId) ?? 'Seller' })),
    });
  } catch (error) {
    console.error('Buyer order lookup failed:', error);
    res.status(500).json({ success: false, message: 'Could not load your orders' });
  }
});

app.post('/api/orders', authMiddleware, async (req: any, res) => {
  try {
    const { listingId, buyerId, price } = req.body;
    if (typeof listingId !== 'string' || typeof buyerId !== 'string' ||
        typeof price !== 'number' || !Number.isFinite(price) || price < 0 || price > 1_000_000_000) {
      return res.status(400).json({ success: false, message: 'A listing, buyer, and valid order amount are required' });
    }

    const listing = await listings.findOne({ id: listingId });
    if (!listing) return res.status(404).json({ success: false, message: 'Listing not found' });
    if (listing.userId !== req.user.userId) return res.status(403).json({ success: false, message: 'Not your listing' });
    const seller = await users.findOne({ id: listing.userId });
    if (!seller || !await getSellerModeEnabled(seller)) {
      return res.status(403).json({ success: false, message: 'Turn seller mode on before creating new orders.' });
    }

    const inquiry = await listingInteractions.findOne({ listingId, actorId: buyerId, type: 'inquiry' });
    if (!inquiry) return res.status(403).json({ success: false, message: 'Orders can only be created for customers who contacted you about this listing' });
    const buyer = await users.findOne({ id: buyerId }, { projection: { id: 1, name: 1 } });
    if (!buyer) return res.status(404).json({ success: false, message: 'Customer not found' });

    const duplicate = await sellerOrders.findOne({ listingId, buyerId });
    if (duplicate && duplicate.status !== 'cancelled') {
      return res.status(409).json({ success: false, message: 'An active order already exists for this customer and listing' });
    }

    const now = new Date().toISOString();
    const order: SellerOrder = {
      id: `ord_${uid()}`,
      listingId,
      listingTitle: listing.data?.title ?? listing.data?.name ?? 'Listing',
      listingImage: listing.data?.image,
      sellerId: req.user.userId,
      buyerId: buyer.id,
      buyerName: buyer.name,
      price: Math.round(price * 100) / 100,
      status: 'new',
      createdAt: now,
      updatedAt: now,
      statusHistory: [{ status: 'new', changedBy: req.user.userId, changedAt: now }],
    };
    await sellerOrders.insertOne(order);
    res.status(201).json({ success: true, order });
  } catch (error) {
    console.error('Seller order creation failed:', error);
    res.status(500).json({ success: false, message: 'Could not create seller order' });
  }
});

app.patch('/api/orders/:id/status', authMiddleware, async (req: any, res) => {
  try {
    const order = await sellerOrders.findOne({ id: req.params.id });
    if (!order) return res.status(404).json({ success: false, message: 'Order not found' });
    const isSeller = order.sellerId === req.user.userId;
    const isBuyer = order.buyerId === req.user.userId;
    if (!isSeller && !isBuyer) return res.status(403).json({ success: false, message: 'You do not have access to this order' });

    const nextStatus = req.body.status;
    const validStatuses = ['new', 'confirmed', 'fulfilled', 'cancelled'];
    if (typeof nextStatus !== 'string' || !validStatuses.includes(nextStatus) ||
        !canChangeOrderStatus(order.status, nextStatus as SellerOrder['status'], isSeller ? 'seller' : 'buyer')) {
      return res.status(409).json({ success: false, message: 'That order status transition is not allowed' });
    }
    const status = nextStatus as SellerOrder['status'];
    const updatedAt = new Date().toISOString();
    const updatedOrder: SellerOrder = {
      ...order,
      status,
      updatedAt,
      statusHistory: [
        ...(order.statusHistory ?? [{ status: 'new', changedBy: order.sellerId, changedAt: order.createdAt }]),
        { status, changedBy: req.user.userId, changedAt: updatedAt },
      ],
    };
    await sellerOrders.updateOne({ id: order.id }, { $set: updatedOrder });
    res.json({ success: true, order: updatedOrder });
  } catch (error) {
    console.error('Seller order status update failed:', error);
    res.status(500).json({ success: false, message: 'Could not update seller order' });
  }
});

app.post('/api/orders/:id/review', authMiddleware, async (req: any, res) => {
  try {
    const order = await sellerOrders.findOne({ id: req.params.id });
    if (!order) return res.status(404).json({ success: false, message: 'Order not found' });
    const isSeller = order.sellerId === req.user.userId;
    const isBuyer = order.buyerId === req.user.userId;
    if (!isSeller && !isBuyer) return res.status(403).json({ success: false, message: 'You do not have access to this order' });
    if (order.status !== 'fulfilled') {
      return res.status(400).json({ success: false, message: 'Reviews are available only after an order is marked fulfilled' });
    }
    const ratingRaw = Number(req.body?.rating);
    if (!Number.isInteger(ratingRaw) || ratingRaw < 1 || ratingRaw > 5) {
      return res.status(400).json({ success: false, message: 'Rating must be a whole number between 1 and 5' });
    }
    const comment = typeof req.body?.comment === 'string' ? req.body.comment.trim().slice(0, 600) : '';
    const review = {
      rating: ratingRaw,
      comment,
      authorId: req.user.userId,
      createdAt: new Date().toISOString(),
    };
    const field = isBuyer ? 'buyerReview' : 'sellerReview';
    const updatedOrder: SellerOrder = { ...order, [field]: review, updatedAt: review.createdAt };
    await sellerOrders.updateOne({ id: order.id }, { $set: { [field]: review, updatedAt: review.createdAt } });
    res.json({ success: true, order: updatedOrder, review });
  } catch (error) {
    console.error('Order review submission failed:', error);
    res.status(500).json({ success: false, message: 'Could not save your order review' });
  }
});

app.get('/api/saved-searches', authMiddleware, async (req: any, res) => {
  try {
    const profile = await users.findOne({ id: req.user.userId }, { projection: { id: 1, savedSearches: 1 } });
    const savedSearches = Array.isArray(profile?.savedSearches) ? profile.savedSearches : [];
    res.json({ success: true, savedSearches });
  } catch (error) {
    console.error('Saved searches lookup failed:', error);
    res.status(500).json({ success: false, message: 'Could not load saved searches' });
  }
});

app.post('/api/saved-searches', authMiddleware, async (req: any, res) => {
  try {
    const { label, section, query, category, minPrice, maxPrice, area } = req.body ?? {};
    const cleanSection = typeof section === 'string' && section.trim() ? section.trim().slice(0, 40) : 'marketplace';
    const cleanQuery = typeof query === 'string' ? query.trim().slice(0, 120) : '';
    const cleanCategory = typeof category === 'string' ? category.trim().slice(0, 60) : undefined;
    const cleanArea = typeof area === 'string' ? area.trim().slice(0, 80) : undefined;
    const minNum = minPrice !== undefined && minPrice !== '' ? Number(minPrice) : undefined;
    const maxNum = maxPrice !== undefined && maxPrice !== '' ? Number(maxPrice) : undefined;
    if ((minNum !== undefined && (!Number.isFinite(minNum) || minNum < 0)) || (maxNum !== undefined && (!Number.isFinite(maxNum) || maxNum < 0))) {
      return res.status(400).json({ success: false, message: 'Price bounds must be valid non-negative numbers' });
    }
    const cleanLabel = typeof label === 'string' && label.trim()
      ? label.trim().slice(0, 80)
      : [cleanQuery || cleanCategory || 'All listings', cleanArea].filter(Boolean).join(' · ');

    const profile = await users.findOne({ id: req.user.userId }, { projection: { id: 1, savedSearches: 1 } });
    if (!profile) return res.status(404).json({ success: false, message: 'Account not found' });
    const existing = Array.isArray(profile.savedSearches) ? profile.savedSearches : [];
    if (existing.length >= 30) {
      return res.status(400).json({ success: false, message: 'Maximum of 30 saved searches reached. Delete one to add another.' });
    }
    const entry = {
      id: `ss_${uid()}`,
      label: cleanLabel,
      section: cleanSection,
      query: cleanQuery,
      ...(cleanCategory ? { category: cleanCategory } : {}),
      ...(minNum !== undefined ? { minPrice: minNum } : {}),
      ...(maxNum !== undefined ? { maxPrice: maxNum } : {}),
      ...(cleanArea ? { area: cleanArea } : {}),
      createdAt: new Date().toISOString(),
    };
    const updated = [entry, ...existing];
    await users.updateOne({ id: req.user.userId }, { $set: { savedSearches: updated } });
    res.status(201).json({ success: true, savedSearch: entry, savedSearches: updated });
  } catch (error) {
    console.error('Saved search creation failed:', error);
    res.status(500).json({ success: false, message: 'Could not save search' });
  }
});

app.delete('/api/saved-searches/:id', authMiddleware, async (req: any, res) => {
  try {
    const profile = await users.findOne({ id: req.user.userId }, { projection: { id: 1, savedSearches: 1 } });
    if (!profile) return res.status(404).json({ success: false, message: 'Account not found' });
    const existing = Array.isArray(profile.savedSearches) ? profile.savedSearches : [];
    const updated = existing.filter(item => item.id !== req.params.id);
    await users.updateOne({ id: req.user.userId }, { $set: { savedSearches: updated } });
    res.json({ success: true, savedSearches: updated });
  } catch (error) {
    console.error('Saved search deletion failed:', error);
    res.status(500).json({ success: false, message: 'Could not delete saved search' });
  }
});

app.get('/api/sellers/:id/responsiveness', async (req, res) => {
  try {
    const sellerId = typeof req.params.id === 'string' ? req.params.id.trim() : '';
    if (!sellerId) return res.status(400).json({ success: false, message: 'Seller ID required' });
    const allMsgs = await messages.find().sort({ timestamp: -1 }).limit(1000).toArray();
    const relevant = allMsgs
      .filter(msg => msg.senderId === sellerId || msg.recipientId === sellerId || (Array.isArray(msg.participantIds) && msg.participantIds.includes(sellerId)))
      .map(msg => {
        const inferredReceiver = msg.recipientId
          || (Array.isArray(msg.participantIds) ? msg.participantIds.find(pid => pid !== msg.senderId) : undefined)
          || (msg.chatId.includes('-') ? msg.chatId.split('-').find(part => part !== msg.senderId) : undefined)
          || '';
        return {
          senderId: msg.senderId,
          receiverId: inferredReceiver,
          timestamp: msg.timestamp,
        };
      });
    const responsiveness = computeSellerResponsiveness(relevant, sellerId);
    res.json({ success: true, responsiveness });
  } catch (error) {
    console.error('Seller responsiveness lookup failed:', error);
    res.status(500).json({ success: false, message: 'Could not load seller responsiveness' });
  }
});

app.get('/api/seller/analytics', authMiddleware, async (req: any, res) => {
  try {
    const mine = await listings.find({ userId: req.user.userId }).toArray();
    const interactions = await listingInteractions.find({ listingOwnerId: req.user.userId }).toArray();
    const dayMs = 24 * 60 * 60 * 1000;
    const start = new Date(Date.now() - 29 * dayMs);
    const daily = Array.from({ length: 30 }, (_, index) => {
      const date = new Date(start.getTime() + index * dayMs).toISOString().slice(0, 10);
      const dayInteractions = interactions.filter(item => item.createdAt.slice(0, 10) === date);
      return {
        date,
        views: dayInteractions.filter(item => item.type === 'view').length,
        inquiries: dayInteractions.filter(item => item.type === 'inquiry').length,
        saves: dayInteractions.filter(item => item.type === 'save').length,
        shares: dayInteractions.filter(item => item.type === 'share').length,
      };
    });
    const recent = interactions.filter(item => new Date(item.createdAt).getTime() >= start.getTime());
    const byListing = new Map<string, { views: number; inquiries: number; saves: number; shares: number }>();
    for (const interaction of recent) {
      const totals = byListing.get(interaction.listingId) ?? { views: 0, inquiries: 0, saves: 0, shares: 0 };
      if (interaction.type === 'view') totals.views += 1;
      if (interaction.type === 'inquiry') totals.inquiries += 1;
      if (interaction.type === 'save') totals.saves += 1;
      if (interaction.type === 'share') totals.shares += 1;
      byListing.set(interaction.listingId, totals);
    }
    const listingById = new Map(mine.map(listing => [listing.id, listing]));
    const topListings = [...byListing.entries()]
      .map(([listingId, stats]) => {
        const listing = listingById.get(listingId);
        return listing ? {
          listingId,
          title: listing.data?.title ?? listing.data?.name ?? 'Listing',
          status: listing.status,
          ...stats,
        } : null;
      })
      .filter(Boolean)
      .sort((left: any, right: any) => right.views + right.inquiries + right.saves + right.shares - (left.views + left.inquiries + left.saves + left.shares))
      .slice(0, 5);
    res.json({
      success: true,
      analytics: {
        periodDays: 30,
        totals: {
          views: recent.filter(item => item.type === 'view').length,
          inquiries: recent.filter(item => item.type === 'inquiry').length,
          saves: recent.filter(item => item.type === 'save').length,
          shares: recent.filter(item => item.type === 'share').length,
        },
        daily,
        topListings,
      },
    });
  } catch (error) {
    console.error('Seller analytics lookup failed:', error);
    res.status(500).json({ success: false, message: 'Could not load seller analytics' });
  }
});

app.get('/api/listings/:id/engagement', optionalAuthMiddleware, async (req: any, res) => {
  try {
    const listing = await listings.findOne({ id: req.params.id });
    if (!listing) return res.status(404).json({ success: false, message: 'Listing not found' });

    const interactions = await listingInteractions.find({ listingId: listing.id }).toArray();
    const viewerId = req.user?.userId;
    const response: Record<string, any> = {
      success: true,
      stats: {
        views: interactions.filter(item => item.type === 'view').length,
        likes: interactions.filter(item => item.type === 'like').length,
        saves: interactions.filter(item => item.type === 'save').length,
        shares: interactions.filter(item => item.type === 'share').length,
        inquiries: interactions.filter(item => item.type === 'inquiry').length,
        liked: viewerId ? interactions.some(item => item.type === 'like' && item.actorId === viewerId) : false,
        saved: viewerId ? interactions.some(item => item.type === 'save' && item.actorId === viewerId) : false,
      },
    };

    if (viewerId === listing.userId) {
      const inquiries = interactions
        .filter(item => item.type === 'inquiry')
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
      const customerIds = [...new Set(inquiries.map(item => item.actorId))];
      const customers = await users.find({ id: { $in: customerIds } }, {
        projection: { id: 1, name: 1, profileImageUrl: 1 },
      }).toArray();
      const customerById = new Map(customers.map(customer => [customer.id, customer]));
      response.customers = inquiries.flatMap(inquiry => {
        const customer = customerById.get(inquiry.actorId);
        return customer ? [{
          id: customer.id,
          name: customer.name,
          profileImageUrl: customer.profileImageUrl,
          createdAt: inquiry.createdAt,
        }] : [];
      });
    }

    res.json(response);
  } catch (error) {
    console.error('Listing engagement lookup failed:', error);
    res.status(500).json({ success: false, message: 'Could not load listing engagement' });
  }
});

app.post('/api/listings/:id/interactions', authMiddleware, async (req: any, res) => {
  try {
    const { type, active } = req.body;
    if (!['view', 'like', 'save', 'share', 'inquiry'].includes(type)) {
      return res.status(400).json({ success: false, message: 'Choose a valid listing interaction' });
    }
    if ((type === 'like' || type === 'save') && typeof active !== 'boolean') {
      return res.status(400).json({ success: false, message: 'An active state is required for likes and saves' });
    }

    const listing = await listings.findOne({ id: req.params.id, status: 'active' });
    if (!listing) return res.status(404).json({ success: false, message: 'This listing is not available' });
    const seller = await users.findOne({ id: listing.userId });
    if (!seller || !await getSellerModeEnabled(seller)) {
      return res.status(404).json({ success: false, message: 'This listing is not available' });
    }
    const actorId = req.user.userId;
    if (listing.userId === actorId) {
      return res.status(403).json({ success: false, message: 'You cannot interact with your own listing' });
    }
    if (!await users.findOne({ id: actorId })) {
      return res.status(401).json({ success: false, message: 'Sign in again to interact with this listing' });
    }

    const interactionId = `${type}_${listing.id}_${actorId}`;
    if (type === 'like' || type === 'save') {
      if (active) {
        await listingInteractions.updateOne(
          { id: interactionId },
          { $setOnInsert: {
            id: interactionId,
            listingId: listing.id,
            listingOwnerId: listing.userId,
            actorId,
            type,
            createdAt: new Date().toISOString(),
          } },
          { upsert: true },
        );
      } else {
        await listingInteractions.deleteOne({ id: interactionId });
      }
    } else {
      await listingInteractions.updateOne(
        { id: interactionId },
        { $setOnInsert: {
          id: interactionId,
          listingId: listing.id,
          listingOwnerId: listing.userId,
          actorId,
          type,
          createdAt: new Date().toISOString(),
        } },
        { upsert: true },
      );
    }

    const interactions = await listingInteractions.find({ listingId: listing.id }).toArray();
    res.json({
      success: true,
      stats: {
        views: interactions.filter(item => item.type === 'view').length,
        likes: interactions.filter(item => item.type === 'like').length,
        saves: interactions.filter(item => item.type === 'save').length,
        shares: interactions.filter(item => item.type === 'share').length,
        inquiries: interactions.filter(item => item.type === 'inquiry').length,
        liked: interactions.some(item => item.type === 'like' && item.actorId === actorId),
        saved: interactions.some(item => item.type === 'save' && item.actorId === actorId),
      },
    });
  } catch (error) {
    console.error('Listing interaction failed:', error);
    res.status(500).json({ success: false, message: 'Could not record listing interaction' });
  }
});

app.post('/api/listing-reports', authMiddleware, async (req: any, res) => {
  try {
    const { listingId, reason, details } = req.body;
    const validReasons = ['spam', 'misleading', 'prohibited', 'wrong_cat', 'inappropriate', 'other'];
    if (typeof listingId !== 'string' || !validReasons.includes(reason)) {
      return res.status(400).json({ success: false, message: 'A listing and valid report reason are required' });
    }
    if (typeof details !== 'undefined' && typeof details !== 'string') {
      return res.status(400).json({ success: false, message: 'Report details must be text' });
    }
    const listing = await listings.findOne({ id: listingId });
    if (!listing) return res.status(404).json({ success: false, message: 'Listing not found' });
    if (listing.userId === req.user.userId) {
      return res.status(403).json({ success: false, message: 'You cannot report your own listing' });
    }
    const existingReport = await listingReports.findOne({
      listingId,
      reporterId: req.user.userId,
      status: 'pending',
    });
    if (existingReport) {
      return res.status(409).json({ success: false, message: 'You already have a pending report for this listing' });
    }

    const report: ListingReport = {
      id: `report_${uid()}`,
      listingId,
      listingOwnerId: listing.userId,
      reporterId: req.user.userId,
      reason,
      details: typeof details === 'string' ? details.trim().slice(0, 500) : '',
      status: 'pending',
      createdAt: new Date().toISOString(),
    };
    await listingReports.insertOne(report);
    res.json({ success: true, reportId: report.id });
  } catch (error) {
    console.error('Listing report submission failed:', error);
    res.status(500).json({ success: false, message: 'Could not submit listing report' });
  }
});

// ── Job Applications API ──────────────────────────────────────

app.post('/api/jobs/:listingId/applications', authMiddleware, requireFeature('job_posting'), async (req: any, res) => {
  const coverLetter = typeof req.body.coverLetter === 'string' ? req.body.coverLetter.trim() : '';
  if (!coverLetter || coverLetter.length > 5000) {
    return res.status(400).json({ message: 'A cover letter between 1 and 5,000 characters is required' });
  }
  const listing = await listings.findOne({ id: req.params.listingId, section: 'job', status: 'active' });
  if (!listing) return res.status(404).json({ message: 'This job is no longer accepting applications' });
  const seller = await users.findOne({ id: listing.userId });
  if (!seller || !await getSellerModeEnabled(seller)) {
    return res.status(404).json({ message: 'This job is no longer accepting applications' });
  }
  if (listing.userId === req.user.userId) {
    return res.status(400).json({ message: 'You cannot apply to your own job posting' });
  }
  const applicant = await users.findOne({ id: req.user.userId }, {
    projection: { id: 1, name: 1, email: 1, profileImageUrl: 1, bio: 1, location: 1 },
  });
  if (!applicant) return res.status(401).json({ message: 'Sign in again to apply for this job' });

  const application: JobApplication = {
    id: uid(),
    listingId: listing.id,
    applicantId: applicant.id,
    coverLetter,
    status: 'submitted',
    createdAt: new Date().toISOString(),
  };
  try {
    await jobApplications.insertOne(application);
    res.status(201).json({
      success: true,
      application: {
        ...application,
        applicant: {
          id: applicant.id,
          name: applicant.name,
          email: applicant.email,
          profileImageUrl: applicant.profileImageUrl,
          bio: applicant.bio,
          location: applicant.location,
        },
      },
    });
  } catch (err: any) {
    res.status(500).json({ message: err.message });
  }
});

app.get('/api/jobs/:listingId/applications/mine', authMiddleware, async (req: any, res) => {
  const application = await jobApplications.findOne({
    listingId: req.params.listingId,
    applicantId: req.user.userId,
  });
  res.json({ success: true, application });
});

app.get('/api/jobs/:listingId/applications', authMiddleware, async (req: any, res) => {
  const listing = await listings.findOne({ id: req.params.listingId, section: 'job' });
  if (!listing) return res.status(404).json({ message: 'Job listing not found' });
  if (listing.userId !== req.user.userId) {
    return res.status(403).json({ message: 'Only the job poster can view applications' });
  }
  const applications = await jobApplications.find({ listingId: listing.id }).sort({ createdAt: -1 }).toArray();
  const applicantIds = [...new Set(applications.map(application => application.applicantId))];
  const applicants = await users.find(
    { id: { $in: applicantIds } },
    { projection: { id: 1, name: 1, email: 1, profileImageUrl: 1, bio: 1, location: 1 } },
  ).toArray();
  const applicantById = new Map(applicants.map(applicant => [applicant.id, applicant]));
  res.json({
    success: true,
    applications: applications.map(application => ({
      ...application,
      applicant: applicantById.get(application.applicantId) ?? null,
    })),
  });
});

// ── Contacts ──────────────────────────────────────────────────

app.get('/api/account/privacy-settings', authMiddleware, async (req: any, res) => {
  try {
    const user = await users.findOne({ id: req.user.userId });
    if (!user) return res.status(404).json({ success: false, message: 'User not found' });
    res.json({ success: true, settings: getAccountPrivacySettings(user) });
  } catch (error) {
    console.error('Privacy settings lookup failed:', error);
    res.status(500).json({ success: false, message: 'Could not load privacy settings' });
  }
});

app.put('/api/account/privacy-settings', authMiddleware, async (req: any, res) => {
  try {
    if (req.impersonation) {
      return res.status(403).json({ success: false, message: 'Privacy settings cannot be changed during read-only account view' });
    }
    const settings = parseAccountPrivacySettings(req.body?.settings);
    if (!settings) {
      return res.status(400).json({ success: false, message: 'The privacy settings are invalid' });
    }
    const user = await users.findOne({ id: req.user.userId });
    if (!user) return res.status(404).json({ success: false, message: 'User not found' });
    await users.updateOne({ id: user.id }, { $set: { privacySettings: settings } });
    res.json({ success: true, settings });
  } catch (error) {
    console.error('Privacy settings update failed:', error);
    res.status(500).json({ success: false, message: 'Could not save privacy settings' });
  }
});

app.get('/api/account/blocked-contacts', authMiddleware, async (req: any, res) => {
  try {
    const user = await users.findOne({ id: req.user.userId });
    if (!user) return res.status(404).json({ success: false, message: 'User not found' });
    const contactIds = await getDirectContactIds(user.id);
    const blockedContacts = await Promise.all(uniqueStringIds(user.blockedUserIds).map(async id => {
      const blocked = await users.findOne({ id });
      if (!blocked || blocked.deletedAt || blocked.role === 'banned') {
        return { id, name: 'Unavailable account' };
      }
      return publicContactProfile(
        blocked,
        canViewProfileDetails(
          getAccountPrivacySettings(blocked).profileVisibility,
          contactIds.has(blocked.id),
        ),
      );
    }));
    res.json({ success: true, blockedContacts });
  } catch (error) {
    console.error('Blocked contacts lookup failed:', error);
    res.status(500).json({ success: false, message: 'Could not load blocked contacts' });
  }
});

app.post('/api/account/blocked-contacts', authMiddleware, async (req: any, res) => {
  try {
    if (req.impersonation) {
      return res.status(403).json({ success: false, message: 'Contacts cannot be blocked during read-only account view' });
    }
    const targetUserId = req.body?.userId;
    if (typeof targetUserId !== 'string' || targetUserId.length < 1 || targetUserId.length > 128) {
      return res.status(400).json({ success: false, message: 'Choose a valid contact to block' });
    }
    if (targetUserId === req.user.userId) {
      return res.status(400).json({ success: false, message: 'You cannot block your own account' });
    }
    const [user, target] = await Promise.all([
      users.findOne({ id: req.user.userId }),
      users.findOne({ id: targetUserId }),
    ]);
    if (!user) return res.status(404).json({ success: false, message: 'User not found' });
    if (!target || target.deletedAt || target.role === 'banned') {
      return res.status(404).json({ success: false, message: 'Contact not found' });
    }
    const blockedUserIds = uniqueStringIds(user.blockedUserIds);
    if (!blockedUserIds.includes(target.id)) {
      if (blockedUserIds.length >= 1000) {
        return res.status(400).json({ success: false, message: 'Your blocked contacts list is full' });
      }
      blockedUserIds.push(target.id);
      await users.updateOne({ id: user.id }, { $set: { blockedUserIds } });
    }
    res.status(201).json({ success: true, blockedContact: publicContactProfile(target, false) });
  } catch (error) {
    console.error('Contact block failed:', error);
    res.status(500).json({ success: false, message: 'Could not block this contact' });
  }
});

app.delete('/api/account/blocked-contacts/:userId', authMiddleware, async (req: any, res) => {
  try {
    if (req.impersonation) {
      return res.status(403).json({ success: false, message: 'Contacts cannot be unblocked during read-only account view' });
    }
    const user = await users.findOne({ id: req.user.userId });
    if (!user) return res.status(404).json({ success: false, message: 'User not found' });
    const blockedUserIds = uniqueStringIds(user.blockedUserIds)
      .filter(id => id !== req.params.userId);
    await users.updateOne({ id: user.id }, { $set: { blockedUserIds } });
    res.json({ success: true });
  } catch (error) {
    console.error('Contact unblock failed:', error);
    res.status(500).json({ success: false, message: 'Could not unblock this contact' });
  }
});

app.get('/api/account/marketing-consent', authMiddleware, async (req: any, res) => {
  try {
    const profile = await crmProfiles.findOne({ userId: req.user.userId });
    res.json({
      success: true,
      consent: profile?.marketingConsent ?? 'unknown',
      updatedAt: profile?.consentUpdatedAt ?? null,
    });
  } catch (error) {
    console.error('Marketing consent lookup failed:', error);
    res.status(500).json({ success: false, message: 'Could not load communication preferences' });
  }
});

app.put('/api/account/marketing-consent', authMiddleware, async (req: any, res) => {
  try {
    if (typeof req.body.optedIn !== 'boolean') {
      return res.status(400).json({ success: false, message: 'Choose whether to receive optional product updates' });
    }
    const now = new Date().toISOString();
    const profile = await getOrCreateCrmProfile(req.user.userId, req.user.userId);
    const consent: CrmConsent = req.body.optedIn ? 'opted-in' : 'opted-out';
    const evidence = 'Self-service preference in Privacy Settings';
    await crmProfiles.updateOne({ id: profile.id }, { $set: {
      marketingConsent: consent,
      consentEvidence: evidence,
      consentUpdatedAt: now,
      updatedAt: now,
      updatedBy: req.user.userId,
    } });
    await adminLogs.insertOne({
      id: uid(),
      action: `marketing_consent_${consent}`,
      performedBy: requestActorId(req),
      timestamp: new Date(),
      details: { userId: req.user.userId, source: 'self-service' },
    });
    res.json({ success: true, consent, updatedAt: now });
  } catch (error) {
    console.error('Marketing consent update failed:', error);
    res.status(500).json({ success: false, message: 'Could not update communication preferences' });
  }
});

app.get('/api/contacts', authMiddleware, async (req: any, res) => {
  try {
    const viewer = await users.findOne({ id: req.user.userId });
    if (!viewer) return res.status(404).json({ success: false, message: 'User not found' });
    const [all, directContactIds] = await Promise.all([
      users.find({ id: { $ne: req.user.userId } }).toArray(),
      getDirectContactIds(req.user.userId),
    ]);
    const activeContacts = all.filter(contact => contact.role !== 'banned' && !contact.deletedAt &&
      !uniqueStringIds(viewer.blockedUserIds).includes(contact.id) &&
      !uniqueStringIds(contact.blockedUserIds).includes(viewer.id) && (
      databaseProvider !== 'supabase' || !PRODUCTION_FIXTURE_USER_IDS.has(String(contact.id))
    ));
    res.json({
      success: true,
      contacts: activeContacts.map(contact => {
        const preferences = getAccountPrivacySettings(contact);
        const isContact = directContactIds.has(contact.id);
        const visible = publicContactProfile(
          contact,
          canViewProfileDetails(preferences.profileVisibility, isContact),
        );
        return {
          ...visible,
          isOnline: isContact && preferences.onlineStatus && (activeSocketConnections.get(contact.id) ?? 0) > 0,
          ...(isContact && preferences.lastSeen && contact.lastSeenAt ? { lastSeenAt: contact.lastSeenAt } : {}),
        };
      }),
    });
  } catch (err: any) { res.status(500).json({ message: err.message }); }
});

// ── Messages ──────────────────────────────────────────────────

function isConversationForUser(chatId: string, userId: string) {
  return chatId.startsWith(`${userId}-`) || chatId.endsWith(`-${userId}`);
}

function getConversationPeerId(chatId: string, userId: string) {
  if (chatId.startsWith(`${userId}-`)) return chatId.slice(userId.length + 1);
  if (chatId.endsWith(`-${userId}`)) return chatId.slice(0, -(userId.length + 1));
  return '';
}

app.get('/api/messages/:chatId', authMiddleware, async (req: any, res) => {
  try {
    const { chatId } = req.params;
    if (!isConversationForUser(chatId, req.user.userId)) {
      return res.status(403).json({ message: 'You are not a participant in this conversation' });
    }
    const otherParticipantId = getConversationPeerId(chatId, req.user.userId);
    const [recipient, viewer] = await Promise.all([
      otherParticipantId ? users.findOne({ id: otherParticipantId }) : Promise.resolve(null),
      users.findOne({ id: req.user.userId }),
    ]);
    if (!otherParticipantId || !recipient || !viewer) {
      return res.status(404).json({ message: 'Recipient account is unavailable for messaging' });
    }
    if (await isBlockedBetween(viewer.id, recipient.id)) {
      return res.status(403).json({ message: 'This conversation is unavailable' });
    }
    const msgs = await messages.find({ chatId }).sort({ timestamp: 1 }).toArray();
    const hideReadReceipts = !getAccountPrivacySettings(recipient).readReceipts;
    res.json({
      success: true,
      messages: hideReadReceipts
        ? msgs.map(message => message.senderId === viewer.id && message.status === 'read'
          ? { ...message, status: 'delivered' }
          : message)
        : msgs,
    });
  } catch (err: any) { res.status(500).json({ message: err.message }); }
});

app.post('/api/messages', authMiddleware, requireFeature('messaging'), async (req: any, res) => {
  try {
    const { chatId, content, replyTo } = req.body;
    if (typeof chatId !== 'string' || typeof content !== 'string' || !content.trim()) {
      return res.status(400).json({ message: 'chatId and content are required' });
    }
    const senderId = req.user.userId;
    const recipientId = req.body.recipientId ?? getConversationPeerId(chatId, senderId);
    let participantIds: string[] | undefined;
    if (typeof recipientId !== 'string' || recipientId === senderId) {
      return res.status(400).json({ message: 'A valid recipient is required' });
    }
    const expectedChatId = [senderId, recipientId].sort().join('-');
    if (chatId !== expectedChatId) {
      return res.status(400).json({ message: 'The conversation does not match its participants' });
    }
    const recipient = await users.findOne({ id: recipientId });
    if (!recipient || recipient.deletedAt || recipient.role === 'banned') {
      return res.status(404).json({ message: 'Recipient account is unavailable for messaging' });
    }
    if (await isBlockedBetween(senderId, recipientId)) {
      return res.status(403).json({ message: 'This contact is unavailable for messaging' });
    }
    participantIds = [senderId, recipientId];
    const id = typeof req.body.id === 'string' && req.body.id.length <= 128 ? req.body.id : uid();
    const existing = await messages.findOne({ id });
    if (existing) {
      if (existing.senderId !== senderId || existing.chatId !== chatId) {
        return res.status(409).json({ message: 'Message ID is already in use' });
      }
      return res.json({ success: true, message: existing });
    }
    const msg: Message = {
      id,
      chatId,
      senderId,
      recipientId,
      participantIds,
      content,
      timestamp: new Date().toISOString(),
      status: 'sent',
      ...(replyTo && { replyTo }),
    };
    await messages.insertOne(msg);
    if (recipientId) {
      socketServer?.to(chatId).emit('new-message', { ...msg, roomId: chatId });
    }
    res.json({ success: true, message: msg });
  } catch (err: any) { res.status(500).json({ message: err.message }); }
});

app.patch('/api/messages/:id/status', authMiddleware, async (req: any, res) => {
  try {
    const { id } = req.params;
    const requestedStatus = req.body?.status;
    if (!['sent', 'delivered', 'read'].includes(requestedStatus)) return res.status(400).json({ message: 'Invalid status' });
    const message = await messages.findOne({ id });
    if (!message) return res.status(404).json({ message: 'Message not found' });
    const peerId = getConversationPeerId(message.chatId, req.user.userId);
    if (peerId && await isBlockedBetween(req.user.userId, peerId)) {
      return res.status(403).json({ message: 'This conversation is unavailable' });
    }
    let status = requestedStatus as 'sent' | 'delivered' | 'read';
    if (message.recipientId && status === 'sent' && message.senderId !== req.user.userId) {
      return res.status(403).json({ message: 'Only the sender can set the sent status' });
    }
    if (message.recipientId && status !== 'sent' && message.recipientId !== req.user.userId) {
      return res.status(403).json({ message: 'Only the recipient can update delivery status' });
    }
    if (status === 'read') {
      const recipient = await users.findOne({ id: req.user.userId });
      if (!getAccountPrivacySettings(recipient).readReceipts) status = 'delivered';
    }

    const statusRank = { sent: 0, delivered: 1, read: 2 } as const;
    const nextStatus = statusRank[status as keyof typeof statusRank] > statusRank[message.status]
      ? status
      : message.status;
    if (nextStatus !== message.status) {
      await messages.updateOne({ id }, { $set: { status: nextStatus } });
      socketServer?.to(message.chatId).emit('message-status', { messageId: id, status: nextStatus });
    }
    res.json({ success: true, status: nextStatus });
  } catch (err: any) { res.status(500).json({ message: err.message }); }
});

app.patch('/api/messages/:chatId/read', authMiddleware, async (req: any, res) => {
  try {
    const { chatId } = req.params;
    const userId = req.user.userId;
    if (!isConversationForUser(chatId, userId)) {
      return res.status(403).json({ message: 'You are not a participant in this conversation' });
    }
    const peerId = getConversationPeerId(chatId, userId);
    if (!peerId) return res.status(400).json({ message: 'Invalid conversation' });
    if (await isBlockedBetween(userId, peerId)) {
      return res.status(403).json({ message: 'This conversation is unavailable' });
    }
    const user = await users.findOne({ id: userId });
    if (!getAccountPrivacySettings(user).readReceipts) {
      return res.json({ success: true, updated: 0 });
    }

    const conversationMessages = await messages.find({ chatId }).toArray();
    const unreadMessages = conversationMessages.filter(message =>
      message.senderId !== userId &&
      message.status !== 'read' &&
      (!message.recipientId || message.recipientId === userId)
    );
    await Promise.all(unreadMessages.map(message => messages.updateOne(
      { id: message.id },
      { $set: { status: 'read' } },
    )));
    unreadMessages.forEach(message =>
      socketServer?.to(chatId).emit('message-status', { messageId: message.id, status: 'read' })
    );
    res.json({ success: true, updated: unreadMessages.length });
  } catch (err: any) { res.status(500).json({ message: err.message }); }
});

// ── Groups ────────────────────────────────────────────────────

app.get('/api/groups', authMiddleware, async (req: any, res) => {
  try {
    const userGroups = await groups.find({ members: req.user.userId }).toArray();
    res.json({ success: true, groups: userGroups });
  } catch (err: any) { res.status(500).json({ message: err.message }); }
});

app.post('/api/groups', authMiddleware, requireFeature('group_creation'), async (req: any, res) => {
  try {
    const { name, members: memberList, avatar } = req.body;
    if (typeof name !== 'string' || !name.trim()) return res.status(400).json({ message: 'name is required' });
    if (memberList !== undefined && (!Array.isArray(memberList) || memberList.some(id => typeof id !== 'string'))) {
      return res.status(400).json({ message: 'members must be a list of account IDs' });
    }
    const memberIds = [...new Set([req.user.userId, ...(memberList ?? [])])];
    if (memberIds.length > 100) return res.status(400).json({ message: 'Groups can have at most 100 members' });
    const inviteeResults = await Promise.all(memberIds
      .filter(id => id !== req.user.userId)
      .map(id => users.findOne({ id })));
    const invitees = inviteeResults.filter((member): member is User =>
      Boolean(member && !member.deletedAt && member.role !== 'banned')
    );
    if (invitees.length !== inviteeResults.length) {
      return res.status(404).json({ message: 'One or more group members are unavailable' });
    }
    const contactIds = await getDirectContactIds(req.user.userId);
    for (const invitee of invitees) {
      if (await isBlockedBetween(req.user.userId, invitee.id)) {
        return res.status(403).json({ message: 'A blocked contact cannot be added to this group' });
      }
      const permission = getAccountPrivacySettings(invitee).groupsPermission;
      if (!canBeAddedToGroup(permission, contactIds.has(invitee.id))) {
        return res.status(403).json({ message: 'A group member does not allow invitations from this account' });
      }
    }
    const group: Group = {
      id: uid(),
      name: name.trim(),
      members: memberIds,
      createdBy: req.user.userId,
      createdAt: new Date().toISOString(),
      ...(avatar && { avatar }),
    };
    await groups.insertOne(group);
    res.json({ success: true, group });
  } catch (err: any) { res.status(500).json({ message: err.message }); }
});

app.get('/api/groups/:id/messages', authMiddleware, async (req: any, res) => {
  try {
    const { id } = req.params;
    const group = await groups.findOne({ id });
    if (!group) return res.status(404).json({ message: 'Group not found' });
    if (!group.members.includes(req.user.userId)) return res.status(403).json({ message: 'Not a member' });
    const msgs = await groupMessages.find({ groupId: id }).sort({ timestamp: 1 }).toArray();
    res.json({ success: true, messages: msgs });
  } catch (err: any) { res.status(500).json({ message: err.message }); }
});

app.post('/api/groups/:id/messages', authMiddleware, requireFeature('group_creation'), async (req: any, res) => {
  try {
    const { id } = req.params;
    const { content } = req.body;
    if (!content) return res.status(400).json({ message: 'content is required' });
    const group = await groups.findOne({ id });
    if (!group) return res.status(404).json({ message: 'Group not found' });
    if (!group.members.includes(req.user.userId)) return res.status(403).json({ message: 'Not a member' });
    const msg: GroupMessage = {
      id: uid(),
      groupId: id,
      senderId: req.user.userId,
      content,
      timestamp: new Date().toISOString(),
    };
    await groupMessages.insertOne(msg);
    res.json({ success: true, message: msg });
  } catch (err: any) { res.status(500).json({ message: err.message }); }
});

// ── Stories ───────────────────────────────────────────────────

app.get('/api/stories', authMiddleware, async (_req, res) => {
  try {
    const oneDayAgo = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();
    const activeStories = (await stories.find({ timestamp: { $gte: oneDayAgo }, isExpired: false }).sort({ timestamp: -1 }).toArray())
      .filter(story => databaseProvider !== 'supabase' || !PRODUCTION_FIXTURE_STORY_IDS.has(String(story.id)));
    res.json({ success: true, stories: activeStories });
  } catch (err: any) { res.status(500).json({ message: err.message }); }
});

app.post('/api/stories', authMiddleware, requireFeature('story_sharing'), async (req: any, res) => {
  try {
    const user = await users.findOne({ id: req.user.userId });
    if (!user) return res.status(404).json({ message: 'User not found' });
    const { media, content } = req.body;
    const story: Story = {
      id: uid(),
      userId: req.user.userId,
      userName: user.name,
      userAvatar: user.profileImageUrl || '',
      media: media || [],
      content,
      timestamp: new Date().toISOString(),
      viewers: [],
      isExpired: false,
    };
    await stories.insertOne(story);
    res.json({ success: true, story });
  } catch (err: any) { res.status(500).json({ message: err.message }); }
});

app.patch('/api/stories/:id/view', authMiddleware, async (req: any, res) => {
  try {
    await stories.updateOne({ id: req.params.id }, { $addToSet: { viewers: req.user.userId } } as any);
    res.json({ success: true });
  } catch (err: any) { res.status(500).json({ message: err.message }); }
});

app.patch('/api/stories/:id/expire', authMiddleware, async (req: any, res) => {
  try {
    await stories.updateOne({ id: req.params.id }, { $set: { isExpired: true } });
    res.json({ success: true });
  } catch (err: any) { res.status(500).json({ message: err.message }); }
});

// ── Reels ─────────────────────────────────────────────────────

function publicReel(reel: Reel, viewerId?: string) {
  const { likedBy, savedBy, mediaPaths: _mediaPaths, ...publicFields } = reel;
  return {
    ...publicFields,
    likedByMe: !!viewerId && likedBy.includes(viewerId),
    savedByMe: !!viewerId && savedBy.includes(viewerId),
  };
}

function publicReelComment(comment: ReelCommentRecord, viewerId?: string) {
  const { likedBy, ...publicFields } = comment;
  return {
    ...publicFields,
    likes: likedBy.length,
    likedByMe: !!viewerId && likedBy.includes(viewerId),
  };
}

app.get('/api/reels', optionalAuthMiddleware, async (req: any, res) => {
  try {
    const recentFeed = await reels.find().sort({ createdAt: -1 }).limit(50).toArray();
    const requestedId = typeof req.query.reel === 'string' ? req.query.reel : '';
    let feed = recentFeed;
    if (requestedId) {
      const requestedReel = await reels.findOne({ id: requestedId });
      if (requestedReel) {
        feed = [requestedReel, ...recentFeed.filter(reel => reel.id !== requestedId)];
      }
    }
    res.json({ success: true, reels: feed.map(reel => publicReel(reel, req.user?.userId)) });
  } catch (err: any) {
    console.error('Reels feed request failed:', err);
    res.status(500).json({ success: false, message: 'Unable to load reels' });
  }
});

app.post('/api/reels/media/upload-url', authMiddleware, async (req: any, res) => {
  try {
    if (!supabaseAdmin) {
      return res.status(503).json({ success: false, message: 'Reel media storage is not configured' });
    }
    const contentType = typeof req.body?.contentType === 'string'
      ? req.body.contentType.toLowerCase().split(';')[0].trim()
      : '';
    const extension = REEL_MEDIA_TYPES[contentType];
    if (!extension) {
      return res.status(415).json({ success: false, message: 'Unsupported reel media type' });
    }

    const objectPath = `${req.user.userId}/${crypto.randomUUID()}.${extension}`;
    const { data, error } = await supabaseAdmin.storage
      .from(REELS_BUCKET)
      .createSignedUploadUrl(objectPath, { upsert: false });
    if (error || !data?.token) {
      throw new Error(`Could not create reel upload authorization: ${error?.message || 'missing upload token'}`);
    }
    const { data: publicUrl } = supabaseAdmin.storage.from(REELS_BUCKET).getPublicUrl(objectPath);
    res.json({
      success: true,
      upload: { path: objectPath, token: data.token, url: publicUrl.publicUrl },
    });
  } catch (err: any) {
    console.error('Reel upload authorization failed:', err);
    res.status(500).json({ success: false, message: 'Unable to prepare reel media upload' });
  }
});

app.delete('/api/reels/media', authMiddleware, async (req: any, res) => {
  try {
    if (!supabaseAdmin) {
      return res.status(503).json({ success: false, message: 'Reel media storage is not configured' });
    }
    const requestedPaths: unknown = req.body?.paths;
    if (!Array.isArray(requestedPaths) || requestedPaths.length > 10 || requestedPaths.some((objectPath: unknown) =>
      typeof objectPath !== 'string' ||
      !objectPath.startsWith(`${req.user.userId}/`) ||
      objectPath.includes('..')
    )) {
      return res.status(400).json({ success: false, message: 'Invalid reel media paths' });
    }
    const paths: string[] = [...new Set(requestedPaths.filter(
      (objectPath): objectPath is string => typeof objectPath === 'string',
    ))];
    if (paths.length === 0) return res.json({ success: true });

    const { error } = await supabaseAdmin.storage.from(REELS_BUCKET).remove(paths);
    if (error) throw new Error(`Could not remove reel media: ${error.message}`);
    res.json({ success: true });
  } catch (err: any) {
    console.error('Reel media cleanup failed:', err);
    res.status(500).json({ success: false, message: 'Unable to remove uploaded reel media' });
  }
});

app.post('/api/reels', authMiddleware, requireFeature('reels_feed'), async (req: any, res) => {
  try {
    if (!supabaseAdmin) {
      return res.status(503).json({ success: false, message: 'Reel media storage is not configured' });
    }
    const {
      productTitle, price, originalPrice, category, description,
      mediaType, mediaPaths, musicTrackId,
    } = req.body ?? {};
    if (
      typeof productTitle !== 'string' || !productTitle.trim() || productTitle.trim().length > 120 ||
      !Number.isFinite(price) || price <= 0 ||
      (originalPrice !== undefined && (!Number.isFinite(originalPrice) || originalPrice <= price)) ||
      typeof category !== 'string' || !category.trim() || category.length > 80 ||
      typeof description !== 'string' || description.length > 2000 ||
      (mediaType !== 'video' && mediaType !== 'animation') ||
      !Array.isArray(mediaPaths) ||
      (mediaType === 'video' && mediaPaths.length !== 1) ||
      (mediaType === 'animation' && (mediaPaths.length < 2 || mediaPaths.length > 5)) ||
      mediaPaths.some((objectPath: unknown) =>
        typeof objectPath !== 'string' ||
        !objectPath.startsWith(`${req.user.userId}/`) ||
        objectPath.includes('..')
      ) ||
      new Set(mediaPaths).size !== mediaPaths.length
    ) {
      return res.status(400).json({ success: false, message: 'Reel details or media are invalid' });
    }
    if (musicTrackId !== undefined && !['m1', 'm2', 'm3', 'm4', 'm5', 'm6'].includes(musicTrackId)) {
      return res.status(400).json({ success: false, message: 'The selected music track is invalid' });
    }

    const profile = await users.findOne({ id: req.user.userId });
    if (!profile) return res.status(404).json({ success: false, message: 'User profile not found' });

    const mediaUrls: string[] = [];
    for (const objectPath of mediaPaths as string[]) {
      const folder = objectPath.split('/')[0];
      const fileName = objectPath.split('/').pop()!;
      const { data, error } = await supabaseAdmin.storage
        .from(REELS_BUCKET)
        .list(folder, { limit: 100, search: fileName });
      if (error) throw new Error(`Could not verify uploaded reel media: ${error.message}`);
      if (!data?.some(file => file.name === fileName)) {
        return res.status(400).json({ success: false, message: 'Wait for all media uploads to finish before publishing' });
      }
      const { data: publicUrl } = supabaseAdmin.storage.from(REELS_BUCKET).getPublicUrl(objectPath);
      mediaUrls.push(publicUrl.publicUrl);
    }

    const reel: Reel = {
      id: crypto.randomUUID(),
      ownerId: req.user.userId,
      sellerId: req.user.userId,
      seller: profile.name,
      sellerAvatar: profile.profileImageUrl || '',
      location: profile.location || '',
      productTitle: productTitle.trim(),
      price,
      originalPrice,
      category: category.trim(),
      description: description.trim(),
      mediaType,
      ...(mediaType === 'video' ? { videoUrl: mediaUrls[0] } : {}),
      posterUrl: mediaUrls[0],
      ...(mediaType === 'animation' ? { photos: mediaUrls } : {}),
      isAnimation: mediaType === 'animation',
      musicTrackId,
      likes: 0,
      commentCount: 0,
      shares: 0,
      views: 0,
      tag: category.trim(),
      likedBy: [],
      savedBy: [],
      mediaPaths,
      createdAt: new Date().toISOString(),
    };
    await reels.insertOne(reel);
    res.status(201).json({ success: true, reel: publicReel(reel, req.user.userId) });
  } catch (err: any) {
    console.error('Reel publish failed:', err);
    res.status(500).json({ success: false, message: 'Unable to publish reel' });
  }
});

app.post('/api/reels/:id/like', authMiddleware, async (req: any, res) => {
  try {
    const reel = await reels.findOne({ id: req.params.id });
    if (!reel) return res.status(404).json({ success: false, message: 'Reel not found' });
    const likedBy = reel.likedBy || [];
    const liked = !likedBy.includes(req.user.userId);
    const nextLikedBy = liked
      ? [...likedBy, req.user.userId]
      : likedBy.filter(userId => userId !== req.user.userId);
    await reels.updateOne({ id: reel.id }, { $set: { likedBy: nextLikedBy, likes: nextLikedBy.length } });
    res.json({ success: true, liked, likes: nextLikedBy.length });
  } catch (err: any) {
    console.error('Reel like update failed:', err);
    res.status(500).json({ success: false, message: 'Unable to update reel like' });
  }
});

app.post('/api/reels/:id/save', authMiddleware, async (req: any, res) => {
  try {
    const reel = await reels.findOne({ id: req.params.id });
    if (!reel) return res.status(404).json({ success: false, message: 'Reel not found' });
    const savedBy = reel.savedBy || [];
    const saved = !savedBy.includes(req.user.userId);
    const nextSavedBy = saved
      ? [...savedBy, req.user.userId]
      : savedBy.filter(userId => userId !== req.user.userId);
    await reels.updateOne({ id: reel.id }, { $set: { savedBy: nextSavedBy } });
    res.json({ success: true, saved });
  } catch (err: any) {
    console.error('Reel save update failed:', err);
    res.status(500).json({ success: false, message: 'Unable to update saved reel' });
  }
});

app.post('/api/reels/:id/view', authMiddleware, async (req: any, res) => {
  try {
    const result = await reels.updateOne({ id: req.params.id }, { $inc: { views: 1 } });
    if (!result.modifiedCount) return res.status(404).json({ success: false, message: 'Reel not found' });
    res.json({ success: true });
  } catch (err: any) {
    console.error('Reel view update failed:', err);
    res.status(500).json({ success: false, message: 'Unable to record reel view' });
  }
});

app.post('/api/reels/:id/share', authMiddleware, async (req: any, res) => {
  try {
    const result = await reels.updateOne({ id: req.params.id }, { $inc: { shares: 1 } });
    if (!result.modifiedCount) return res.status(404).json({ success: false, message: 'Reel not found' });
    res.json({ success: true });
  } catch (err: any) {
    console.error('Reel share update failed:', err);
    res.status(500).json({ success: false, message: 'Unable to record reel share' });
  }
});

app.get('/api/reels/:id/comments', optionalAuthMiddleware, async (req: any, res) => {
  try {
    if (!await reels.findOne({ id: req.params.id })) {
      return res.status(404).json({ success: false, message: 'Reel not found' });
    }
    const comments = await reelComments.find({ reelId: req.params.id }).sort({ createdAt: 1 }).limit(100).toArray();
    res.json({
      success: true,
      comments: comments.map(comment => publicReelComment(comment, req.user?.userId)),
    });
  } catch (err: any) {
    console.error('Reel comments request failed:', err);
    res.status(500).json({ success: false, message: 'Unable to load reel comments' });
  }
});

app.post('/api/reels/:id/comments', authMiddleware, async (req: any, res) => {
  try {
    const reel = await reels.findOne({ id: req.params.id });
    if (!reel) return res.status(404).json({ success: false, message: 'Reel not found' });
    const text = typeof req.body?.text === 'string' ? req.body.text.trim() : '';
    if (!text || text.length > 1000) {
      return res.status(400).json({ success: false, message: 'Comments must contain 1 to 1000 characters' });
    }
    const profile = await users.findOne({ id: req.user.userId });
    if (!profile) return res.status(404).json({ success: false, message: 'User profile not found' });

    const comment: ReelCommentRecord = {
      id: crypto.randomUUID(),
      reelId: reel.id,
      userId: req.user.userId,
      user: profile.name,
      avatar: profile.profileImageUrl || '',
      text,
      createdAt: new Date().toISOString(),
      likedBy: [],
    };
    await reelComments.insertOne(comment);
    await reels.updateOne({ id: reel.id }, { $inc: { commentCount: 1 } });
    res.status(201).json({ success: true, comment: publicReelComment(comment, req.user.userId) });
  } catch (err: any) {
    console.error('Reel comment creation failed:', err);
    res.status(500).json({ success: false, message: 'Unable to post reel comment' });
  }
});

app.post('/api/reels/:id/comments/:commentId/like', authMiddleware, async (req: any, res) => {
  try {
    const comment = await reelComments.findOne({ id: req.params.commentId, reelId: req.params.id });
    if (!comment) return res.status(404).json({ success: false, message: 'Reel comment not found' });
    const likedBy = comment.likedBy || [];
    const nextLikedBy = likedBy.includes(req.user.userId)
      ? likedBy.filter(userId => userId !== req.user.userId)
      : [...likedBy, req.user.userId];
    await reelComments.updateOne({ id: comment.id }, { $set: { likedBy: nextLikedBy } });
    res.json({
      success: true,
      comment: publicReelComment({ ...comment, likedBy: nextLikedBy }, req.user.userId),
    });
  } catch (err: any) {
    console.error('Reel comment like update failed:', err);
    res.status(500).json({ success: false, message: 'Unable to update comment like' });
  }
});

// ── Support ───────────────────────────────────────────────────

app.get('/api/support/tickets', authMiddleware, async (req: any, res) => {
  try {
    const user = await users.findOne({ id: req.user.userId });
    const staffRole = user?.role === 'admin'
      ? user.staffRole
      : user?.role === 'moderator' ? 'moderator' : undefined;
    const validRoles = VALID_ADMIN_STAFF_ROLES;
    const mayReadAllTickets = !!staffRole && validRoles.includes(staffRole) &&
      STAFF_ROLE_PERMISSIONS[staffRole].includes('support:reply');
    const query = mayReadAllTickets ? {} : { userId: req.user.userId };
    const [tickets, allStaff] = await Promise.all([
      supportTickets.find(query).sort({ createdAt: -1 }).toArray(),
      mayReadAllTickets ? users.find({ role: { $in: ['admin', 'moderator'] } }).toArray() : Promise.resolve([]),
    ]);
    const staffLookup = new Map(allStaff.map(m => [
      m.id,
      {
        id: m.id,
        name: m.name || 'Staff member',
        staffRole: m.role === 'admin' ? m.staffRole : 'moderator',
        staffTier: m.staffTier,
        availabilityStatus: m.availabilityStatus,
      },
    ]));
    const hiddenIds = mayReadAllTickets ? await getHiddenAccountIds(staffRole) : new Set<string>();
    res.json({
      success: true,
      tickets: tickets
        .filter(ticket => typeof ticket.userId !== 'string' || !hiddenIds.has(ticket.userId))
        .map(ticket => visibleSupportTicket(ticket, staffRole, req.user.userId, staffLookup)),
    });
  } catch (err: any) { res.status(500).json({ message: err.message }); }
});

app.get('/api/support/staff', adminMiddleware, requirePermission('support:reply'), async (req: any, res) => {
  try {
    res.json({ success: true, staff: await getCrmStaffOptions(req.staffRole, req.user.userId) });
  } catch (error) {
    console.error('Support staff lookup failed:', error);
    res.status(500).json({ success: false, message: 'Could not load support staff' });
  }
});

app.post('/api/support/tickets', authMiddleware, async (req: any, res) => {
  try {
    const { subject, description, priority, category } = req.body;
    const validPriorities = ['low', 'medium', 'high', 'urgent'];
    const validCategories = ['general', 'technical', 'billing', 'report', 'complaint', 'feature_request'];
    if (typeof subject !== 'string' || subject.trim().length < 3 || subject.trim().length > 160 ||
        typeof description !== 'string' || description.trim().length < 5 || description.trim().length > 8000 ||
        (priority !== undefined && !validPriorities.includes(priority)) ||
        (category !== undefined && !validCategories.includes(category))) {
      return res.status(400).json({ success: false, message: 'Provide a subject of 3–160 characters, a description of 5–8,000 characters, and valid priority/category values' });
    }
    const now = new Date();
    const ticket: SupportTicket = {
      ticketId: uid(),
      userId: req.user.userId,
      subject: subject.trim(),
      description: description.trim(),
      priority: priority || 'medium',
      category: category || 'general',
      status: 'open',
      createdAt: now,
      updatedAt: now,
    };
    await supportTickets.insertOne(ticket);
    emitAdminEvent('support', 'ticket_created', ticket.ticketId);
    res.json({ success: true, ticket });
  } catch (err: any) { res.status(500).json({ message: err.message }); }
});

app.post('/api/support/contact', async (req, res) => {
  try {
    const { name, email, subject, message, category } = req.body ?? {};
    if (!email || typeof email !== 'string' || !subject || typeof subject !== 'string' || !message || typeof message !== 'string') {
      return res.status(400).json({ success: false, message: 'Valid email, subject, and message are required' });
    }
    const ticket: SupportTicket = {
      ticketId: uid(),
      userId: `guest_${email.replace(/[^a-zA-Z0-9]/g, '_')}`,
      subject: `[Public Contact] ${subject.trim()}`,
      description: `From: ${name ? name.trim() : 'Guest'} <${email.trim()}>\nCategory: ${category || 'general'}\n\n${message.trim()}`,
      priority: 'medium',
      category: category || 'general',
      status: 'open',
      createdAt: new Date(),
      updatedAt: new Date(),
    };
    await supportTickets.insertOne(ticket);
    res.json({ success: true, ticketId: ticket.ticketId, message: 'Your message has been received. Our team will get back to you shortly.' });
  } catch (err: any) {
    res.status(500).json({ success: false, message: err.message });
  }
});

app.patch('/api/support/tickets/:id', adminMiddleware, requirePermission('support:reply'), async (req: any, res) => {
  try {
    const ticket = await supportTickets.findOne({ ticketId: req.params.id });
    if (!ticket) return res.status(404).json({ success: false, message: 'Support ticket not found' });
    if (typeof ticket.userId === 'string' && (await getHiddenAccountIds(req.staffRole)).has(ticket.userId)) {
      return res.status(404).json({ success: false, message: 'Support ticket not found' });
    }
    if (hasOptimisticConflict(req.body?.expectedUpdatedAt, ticket.updatedAt)) {
      return res.status(409).json({
        success: false,
        code: 'VERSION_CONFLICT',
        message: 'This ticket was just updated by a colleague. Refresh to see the latest state before saving.',
      });
    }

    const actor = await users.findOne({ id: req.user.userId });
    const actorTier = getEffectiveStaffTier(req.staffRole, actor?.staffTier);
    const activeOwnerId = ticket.assignedTo;
    if (activeOwnerId && activeOwnerId !== req.user.userId) {
      const publicCheck = canPubliclyActOnOwnedCase({
        actorId: req.user.userId,
        actorRole: req.staffRole,
        ownerId: activeOwnerId,
      });
      if (!publicCheck.allowed) {
        const ownerUser = await users.findOne({ id: activeOwnerId });
        const ownerRole = ownerUser?.role === 'admin' ? ownerUser.staffRole : ownerUser?.role === 'moderator' ? 'moderator' : undefined;
        const canTake = canTakeOverCase({
          actorId: req.user.userId,
          actorRole: req.staffRole,
          actorTier,
          ownerId: activeOwnerId,
          ownerRole,
          ownerTier: getEffectiveStaffTier(ownerRole, ownerUser?.staffTier),
        });
        const takeoverReason = typeof req.body?.takeoverReason === 'string' ? req.body.takeoverReason.trim() : '';
        if (!canTake || takeoverReason.length < 10) {
          return res.status(409).json({
            success: false,
            code: 'CASE_ALREADY_OWNED',
            ownerName: ownerUser?.name ?? 'another staff member',
            message: `This ticket is actively owned by ${ownerUser?.name ?? 'another staff member'}. Add an internal note, request a handover, or use Manager Take Over with a reason.`,
          });
        }
      }
    }

    const allowedStatuses = ['open', 'in_progress', 'waiting_user', 'escalated', 'resolved', 'closed'];
    const updates: Record<string, unknown> = { updatedAt: new Date() };
    const unset: Record<string, string> = {};
    if (req.body.status !== undefined) {
      if (!allowedStatuses.includes(req.body.status)) {
        return res.status(400).json({ success: false, message: 'Invalid support ticket status' });
      }
      updates.status = req.body.status;
    }
    if (req.body.assignedTo !== undefined) {
      if (req.body.assignedTo !== null && typeof req.body.assignedTo !== 'string') {
        return res.status(400).json({ success: false, message: 'Choose a valid support staff member' });
      }
      if (typeof req.body.assignedTo === 'string' && req.body.assignedTo.trim()) {
        const owner = await users.findOne({ id: req.body.assignedTo.trim() });
        const validRoles: readonly AdminStaffRole[] = VALID_ADMIN_STAFF_ROLES;
        if (!owner || owner.deletedAt ||
            !((owner.role === 'admin' && validRoles.includes(owner.staffRole as AdminStaffRole)) || owner.role === 'moderator')) {
          return res.status(400).json({ success: false, message: 'Assign the ticket to an active staff member' });
        }
        if (!canAssignToStaff(req.staffRole, req.user.userId, owner.id)) {
          return res.status(403).json({ success: false, message: 'You may only assign tickets to yourself or leave them unassigned' });
        }
        updates.assignedTo = owner.id;
      } else {
        unset.assignedTo = '';
      }
    }
    if (req.body.resolution !== undefined) {
      if (typeof req.body.resolution !== 'string') {
        return res.status(400).json({ success: false, message: 'Resolution must be text' });
      }
      updates.resolution = req.body.resolution.slice(0, 4000);
    }
    if (req.body.userWarned !== undefined) {
      if (typeof req.body.userWarned !== 'boolean') {
        return res.status(400).json({ success: false, message: 'userWarned must be a boolean' });
      }
      updates.userWarned = req.body.userWarned;
    }
    if (Object.keys(updates).length === 1 && !Object.keys(unset).length) {
      return res.status(400).json({ success: false, message: 'No support ticket updates provided' });
    }

    await supportTickets.updateOne({ ticketId: req.params.id }, {
      $set: updates,
      ...(Object.keys(unset).length ? { $unset: unset } : {}),
    });
    if (req.body.status !== undefined && req.body.status !== ticket.status) {
      await appendCaseTimelineEvent(caseNotes, uid, {
        entityType: 'ticket',
        entityId: req.params.id,
        actorId: req.user.userId,
        actorName: actor?.name || 'Staff member',
        actorRole: req.staffRole,
        content: `${actor?.name || 'Staff member'} changed status from "${ticket.status}" to "${req.body.status}".`,
      });
    }
    await adminLogs.insertOne({
      id: uid(),
      action: 'update_support_ticket',
      performedBy: requestActorId(req),
      timestamp: new Date(),
      details: { ticketId: req.params.id, updates, unassigned: Object.keys(unset).length > 0 },
    });
    const allStaff = await users.find({ role: { $in: ['admin', 'moderator'] } }).toArray();
    const staffLookup = new Map(allStaff.map(m => [
      m.id,
      { id: m.id, name: m.name || 'Staff member', staffRole: m.role === 'admin' ? m.staffRole : 'moderator', staffTier: m.staffTier, availabilityStatus: m.availabilityStatus },
    ]));
    emitAdminEvent('support', 'ticket_updated', req.params.id);
    res.json({
      success: true,
      ticket: visibleSupportTicket({
        ...ticket,
        ...updates,
        ...(Object.keys(unset).length ? { assignedTo: undefined } : {}),
      } as SupportTicket, req.staffRole, req.user.userId, staffLookup),
    });
  } catch (err: any) { res.status(500).json({ message: err.message }); }
});

app.post('/api/support/tickets/:id/responses', adminMiddleware, requirePermission('support:reply'), async (req: any, res) => {
  try {
    const message = typeof req.body.message === 'string' ? req.body.message.trim() : '';
    if (!message || message.length > 4000) {
      return res.status(400).json({ success: false, message: 'A response of 1 to 4000 characters is required' });
    }
    const ticket = await supportTickets.findOne({ ticketId: req.params.id });
    if (!ticket) return res.status(404).json({ success: false, message: 'Support ticket not found' });
    if (typeof ticket.userId === 'string' && (await getHiddenAccountIds(req.staffRole)).has(ticket.userId)) {
      return res.status(404).json({ success: false, message: 'Support ticket not found' });
    }
    const isInternal = Boolean(req.body.isInternal);
    if (!isInternal && ticket.assignedTo && ticket.assignedTo !== req.user.userId) {
      const ownerUser = await users.findOne({ id: ticket.assignedTo });
      return res.status(409).json({
        success: false,
        code: 'CASE_ALREADY_OWNED',
        ownerName: ownerUser?.name ?? 'another staff member',
        message: `This ticket is actively owned by ${ownerUser?.name ?? 'another staff member'}. Post an internal note instead, or request a handover / take over first to reply to the customer.`,
      });
    }

    const responder = await users.findOne({ id: req.user.userId });
    const dept = getDepartmentForRole(req.staffRole);
    const now = new Date();
    const response = {
      responseId: uid(),
      responderId: req.user.userId,
      responderName: responder?.name || 'Staff member',
      responderRole: req.staffRole,
      responderDepartment: dept.label,
      message,
      createdAt: now,
      isAdminResponse: true,
      isInternal,
    };
    const nextFields: Record<string, unknown> = {
      responses: [...(ticket.responses ?? []), response],
      updatedAt: now,
    };
    if (!isInternal && !ticket.firstResponseAt) {
      nextFields.firstResponseAt = now.toISOString();
    }
    if (!isInternal && !ticket.assignedTo) {
      nextFields.assignedTo = req.user.userId;
      if (ticket.status === 'open') nextFields.status = 'in_progress';
    }
    await supportTickets.updateOne({ ticketId: req.params.id }, { $set: nextFields });
    await adminLogs.insertOne({
      id: uid(),
      action: isInternal ? 'add_internal_ticket_note' : 'reply_support_ticket',
      performedBy: requestActorId(req),
      timestamp: now,
      details: { ticketId: req.params.id, responseId: response.responseId, isInternal },
    });
    res.status(201).json({ success: true, response });
    emitAdminEvent('support', 'ticket_replied', req.params.id);
  } catch (error) {
    console.error('Support ticket reply failed:', error);
    res.status(500).json({ success: false, message: 'Could not send support response' });
  }
});

app.post('/api/support/tickets/:id/csat', authMiddleware, async (req: any, res) => {
  try {
    const rating = Number(req.body?.rating);
    if (!Number.isInteger(rating) || rating < 1 || rating > 5) {
      return res.status(400).json({ success: false, message: 'Rating must be an integer between 1 and 5' });
    }
    const ticket = await supportTickets.findOne({ ticketId: req.params.id });
    if (!ticket) return res.status(404).json({ success: false, message: 'Support ticket not found' });
    if (ticket.userId !== req.user.userId) {
      return res.status(403).json({ success: false, message: 'You can only rate your own support ticket' });
    }
    if (ticket.status !== 'resolved' && ticket.status !== 'closed') {
      return res.status(409).json({ success: false, message: 'Only resolved or closed tickets can be rated' });
    }
    await supportTickets.updateOne({ ticketId: ticket.ticketId }, {
      $set: { csatRating: rating, updatedAt: new Date() },
    });
    emitAdminEvent('support', 'ticket_rated', ticket.ticketId);
    res.json({ success: true, csatRating: rating });
  } catch (error) {
    console.error('Support CSAT submission failed:', error);
    res.status(500).json({ success: false, message: 'Could not save support rating' });
  }
});

// ── Businesses & Advertisements ────────────────────────────────

async function removeDisabledSellerBusinesses(items: Business[]): Promise<Business[]> {
  const ownerIds = [...new Set(items
    .map(business => business.ownerId)
    .filter((id): id is string => typeof id === 'string' && id.length > 0))];
  if (!ownerIds.length) return items;
  const disabledOwners = await users.find(
    { id: { $in: ownerIds }, sellerModeEnabled: false },
    { projection: { id: 1 } },
  ).toArray();
  const disabledOwnerIds = new Set(disabledOwners.map(owner => owner.id));
  return items.filter(business => !business.ownerId || !disabledOwnerIds.has(business.ownerId));
}

app.get('/api/businesses', async (req, res) => {
  try {
    const { type, category, search, sponsored } = req.query as Record<string, string>;
    let query: any = {};
    const cat = type || category;
    if (cat && cat !== 'All Categories' && cat !== 'All') {
      query.category = cat;
    }
    if (sponsored === 'true') {
      query.isSponsored = true;
    }
    let list = await removeDisabledSellerBusinesses(await businesses.find(query).toArray());
    if (databaseProvider === 'supabase') {
      list = list.filter(business => !PRODUCTION_FIXTURE_BUSINESS_IDS.has(String(business.id)));
    }
    if (search && search.trim()) {
      const q = search.toLowerCase().trim();
      list = list.filter((b: any) =>
        b.name?.toLowerCase().includes(q) ||
        b.description?.toLowerCase().includes(q) ||
        b.category?.toLowerCase().includes(q) ||
        b.location?.toLowerCase().includes(q)
      );
    }
    res.json({ success: true, businesses: list, data: list });
  } catch (err: any) {
    res.status(500).json({ success: false, message: err.message });
  }
});

app.get('/api/advertisements', async (_req, res) => {
  try {
    const ads = await removeDisabledSellerBusinesses(
      (await businesses.find({ isSponsored: true }).toArray())
        .filter(business => databaseProvider !== 'supabase' || !PRODUCTION_FIXTURE_BUSINESS_IDS.has(String(business.id))),
    );
    res.json({ success: true, advertisements: ads, data: ads });
  } catch (err: any) {
    res.status(500).json({ success: false, message: err.message });
  }
});

app.get('/api/businesses/:id', async (req, res) => {
  try {
    const business = await businesses.findOne({ id: req.params.id });
    if (!business || (databaseProvider === 'supabase' && PRODUCTION_FIXTURE_BUSINESS_IDS.has(String(business.id)))) {
      return res.status(404).json({ success: false, message: 'Business not found' });
    }
    if (business.ownerId && (await users.findOne({ id: business.ownerId }))?.sellerModeEnabled === false) {
      return res.status(404).json({ success: false, message: 'Business not found' });
    }
    res.json({ success: true, business, data: business });
  } catch (err: any) {
    res.status(500).json({ success: false, message: err.message });
  }
});

app.post('/api/businesses/:id/track', async (req, res) => {
  const event = req.body?.event;
  if (event !== 'impression' && event !== 'click') {
    return res.status(400).json({ success: false, message: 'A valid merchant analytics event is required' });
  }
  const now = Date.now();
  for (const [key, window] of businessAnalyticsLimits) {
    if (now - window.startedAt >= 60_000) businessAnalyticsLimits.delete(key);
  }
  const rateLimitKey = `${req.ip || req.socket.remoteAddress || 'unknown'}:${req.params.id}:${event}`;
  const rateWindow = businessAnalyticsLimits.get(rateLimitKey);
  if (rateWindow && now - rateWindow.startedAt < 60_000 && rateWindow.count >= 120) {
    return res.status(429).json({ success: false, message: 'Too many merchant analytics events' });
  }
  if (!rateWindow || now - rateWindow.startedAt >= 60_000) {
    businessAnalyticsLimits.set(rateLimitKey, { startedAt: now, count: 1 });
  } else {
    rateWindow.count += 1;
  }
  try {
    const business = await businesses.findOne({ id: req.params.id });
    if (!business || !business.isSponsored) {
      return res.status(404).json({ success: false, message: 'Sponsored business not found' });
    }
    if (business.ownerId && (await users.findOne({ id: business.ownerId }))?.sellerModeEnabled === false) {
      return res.status(404).json({ success: false, message: 'Sponsored business not found' });
    }
    const metric = event === 'impression' ? 'impressions' : 'clicks';
    await businesses.updateOne(
      { id: business.id },
      { $inc: { [`adMetrics.${metric}`]: 1 } },
    );
    res.json({ success: true });
  } catch (error) {
    console.error('Merchant analytics event could not be recorded:', error);
    res.status(500).json({ success: false, message: 'Could not record merchant analytics' });
  }
});

app.post('/api/businesses', authMiddleware, requireFeature('business_features'), async (req: any, res) => {
  try {
    const { name, category, description, phone, email, website, location, image, hours, isSponsored, adHeadline, adTag } = req.body;
    if (!name || !category || !description) {
      return res.status(400).json({ success: false, message: 'Name, category, and description are required' });
    }
    const userDoc = await users.findOne({ id: req.user.userId });
    if (!userDoc || !await getSellerModeEnabled(userDoc)) {
      return res.status(403).json({ success: false, message: 'Seller mode is off. Turn it on in Profile & Settings to create a business listing.' });
    }
    const newBiz: Business = {
      id: `biz_${Date.now()}`,
      name: name.trim(),
      category: category.trim(),
      rating: 5.0,
      reviews: 1,
      location: location?.trim() || userDoc?.location || 'Downtown Center',
      distance: '0.4 miles',
      image: image?.trim() || 'https://images.unsplash.com/photo-1497366216548-37526070297c?q=80&w=600&auto=format&fit=crop',
      description: description.trim(),
      phone: phone?.trim() || userDoc?.contactPhone || '+1 (555) 010-0000',
      email: email?.trim() || userDoc?.email || 'contact@buzzer.com',
      website: website?.trim() || '',
      hours: hours?.trim() || 'Mon-Fri: 9AM-6PM',
      verified: true,
      isSponsored: Boolean(isSponsored),
      adMetrics: { impressions: 0, clicks: 0 },
      adHeadline: adHeadline?.trim() || (isSponsored ? 'Featured Community Advertisement' : undefined),
      adTag: adTag?.trim() || (isSponsored ? 'Sponsored Partner' : undefined),
      ownerId: req.user.userId,
      ownerName: userDoc?.name || 'Community Business Owner',
      createdAt: new Date().toISOString(),
    };
    await businesses.insertOne(newBiz);
    res.status(201).json({ success: true, message: 'Business listed successfully', business: newBiz, data: newBiz });
  } catch (err: any) {
    res.status(500).json({ success: false, message: err.message });
  }
});

app.patch('/api/businesses/:id', authMiddleware, async (req: any, res) => {
  try {
    const biz = await businesses.findOne({ id: req.params.id });
    if (!biz) return res.status(404).json({ success: false, message: 'Business not found' });
    const userDoc = await users.findOne({ id: req.user.userId });
    if (biz.ownerId && biz.ownerId !== req.user.userId && userDoc?.role !== 'admin') {
      return res.status(403).json({ success: false, message: 'Not authorized to update this business' });
    }
    const allowed = ['name', 'category', 'description', 'phone', 'email', 'website', 'location', 'image', 'hours', 'isSponsored', 'adHeadline', 'adTag'];
    const update: any = {};
    for (const key of allowed) {
      if (req.body[key] !== undefined) update[key] = req.body[key];
    }
    await businesses.updateOne({ id: req.params.id }, { $set: update });
    const updated = await businesses.findOne({ id: req.params.id });
    res.json({ success: true, business: updated, data: updated });
  } catch (err: any) {
    res.status(500).json({ success: false, message: err.message });
  }
});

app.patch('/api/businesses/:id/sponsor', authMiddleware, async (req: any, res) => {
  try {
    const biz = await businesses.findOne({ id: req.params.id });
    if (!biz) return res.status(404).json({ success: false, message: 'Business not found' });
    const user = await users.findOne({ id: req.user.userId });
    const staffRole = user?.role === 'admin'
      ? user.staffRole
      : user?.role === 'moderator' ? 'moderator' : undefined;
    const validRoles = VALID_ADMIN_STAFF_ROLES;
    const mayManageAds = !!staffRole && validRoles.includes(staffRole) &&
      STAFF_ROLE_PERMISSIONS[staffRole].includes('ads:manage');
    if (biz.ownerId !== req.user.userId && !mayManageAds) {
      return res.status(403).json({ success: false, message: 'Only the business owner or authorized operations staff may change sponsorship' });
    }
    const newSponsored = !biz.isSponsored;
    await businesses.updateOne({ id: req.params.id }, {
      $set: {
        isSponsored: newSponsored,
        adTag: newSponsored ? (req.body.adTag || 'Sponsored Partner') : undefined,
        adHeadline: newSponsored ? (req.body.adHeadline || 'Featured Community Advertisement') : undefined,
      }
    });
    res.json({ success: true, isSponsored: newSponsored, message: `Business is now ${newSponsored ? 'sponsored' : 'standard'}` });
  } catch (err: any) {
    res.status(500).json({ success: false, message: err.message });
  }
});

app.delete('/api/businesses/:id', authMiddleware, async (req: any, res) => {
  try {
    const biz = await businesses.findOne({ id: req.params.id });
    if (!biz) return res.status(404).json({ success: false, message: 'Business not found' });
    const userDoc = await users.findOne({ id: req.user.userId });
    if (biz.ownerId && biz.ownerId !== req.user.userId && userDoc?.role !== 'admin') {
      return res.status(403).json({ success: false, message: 'Not authorized to delete this business' });
    }
    await businesses.deleteOne({ id: req.params.id });
    res.json({ success: true, message: 'Business deleted' });
  } catch (err: any) {
    res.status(500).json({ success: false, message: err.message });
  }
});

// ── Admin ─────────────────────────────────────────────────────

app.get('/api/admin/crm/overview', adminMiddleware, requirePermission('overview:read'), async (req: any, res) => {
  try {
    const role = req.staffRole as AdminStaffRole;
    const visibleMetrics = STAFF_OVERVIEW_METRICS[role];
    const includeMetric = (metric: (typeof visibleMetrics)[number]) => visibleMetrics.includes(metric);
    const includeSystemMetrics = STAFF_ROLE_PERMISSIONS[role].includes('system:health');
    const [totalUsers, activeListings, pendingModeration, pendingVerifications, openTickets, sponsoredBusinesses] = await Promise.all([
      includeMetric('totalUsers') ? users.countDocuments() : undefined,
      includeMetric('activeListings') ? listings.countDocuments({ status: 'active' }) : undefined,
      includeMetric('pendingModeration') ? listings.countDocuments({ status: 'pending_review' }) : undefined,
      includeMetric('pendingVerifications') ? verificationRequests.countDocuments({ status: 'pending' }) : undefined,
      includeMetric('openTickets') ? supportTickets.countDocuments({ status: 'open' }) : undefined,
      includeMetric('sponsoredBusinesses') ? businesses.countDocuments({ isSponsored: true }) : undefined,
    ]);
    const now = Date.now();
    const [activeTickets, openTasks] = await Promise.all([
      includeMetric('ticketsAging24h') || includeMetric('ticketsAging72h')
        ? supportTickets.find({ status: { $in: ['open', 'in_progress'] } }).toArray()
        : [],
      includeMetric('overdueFollowUps') ? crmTasks.find({ status: 'open' }).toArray() : [],
    ]);
    const ticketAges = activeTickets
      .map(ticket => now - new Date(ticket.createdAt).getTime())
      .filter(age => Number.isFinite(age) && age >= 0);
    const ticketsAging24h = includeMetric('ticketsAging24h')
      ? ticketAges.filter(age => age >= 24 * 60 * 60 * 1000).length
      : undefined;
    const ticketsAging72h = includeMetric('ticketsAging72h')
      ? ticketAges.filter(age => age >= 72 * 60 * 60 * 1000).length
      : undefined;
    const overdueFollowUps = includeMetric('overdueFollowUps')
      ? openTasks.filter(task => Date.parse(task.dueAt) < now).length
      : undefined;
    const [totalAuditLogs, dailyUsage] = includeSystemMetrics
      ? await Promise.all([
        adminLogs.countDocuments(),
        analytics.find().sort({ date: -1 }).limit(14).toArray(),
      ])
      : [undefined, []];
    const orderedUsage = dailyUsage.reverse().map(record => ({
      date: record.date,
      pageViews: Object.values(record.pageViews ?? {}).reduce((sum, count) => sum + (Number(count) || 0), 0),
      actions: Object.values(record.userActions ?? {}).reduce((sum, count) => sum + (Number(count) || 0), 0),
    }));
    res.json({
      success: true,
      kpis: {
        ...(totalUsers !== undefined ? { totalUsers } : {}),
        ...(activeListings !== undefined ? { activeListings } : {}),
        ...(pendingModeration !== undefined ? { pendingModeration } : {}),
        ...(pendingVerifications !== undefined ? { pendingVerifications } : {}),
        ...(openTickets !== undefined ? { openTickets } : {}),
        ...(sponsoredBusinesses !== undefined ? { sponsoredBusinesses } : {}),
        ...(ticketsAging24h !== undefined ? { ticketsAging24h } : {}),
        ...(ticketsAging72h !== undefined ? { ticketsAging72h } : {}),
        ...(overdueFollowUps !== undefined ? { overdueFollowUps } : {}),
        ...(includeSystemMetrics ? {
          totalAuditLogs,
          health: {
            status: process.env.NODE_ENV === 'production' && !supabaseAdmin ? 'degraded' : 'healthy',
            database: databaseProvider,
            authConfigured: Boolean(supabaseAdmin),
            sockets: 'in-memory',
            uptimeSeconds: Math.floor(process.uptime()),
            checkedAt: new Date().toISOString(),
          },
          dailyUsage: orderedUsage,
        } : {}),
      },
    });
  } catch (error) {
    console.error('CRM overview lookup failed:', error);
    res.status(500).json({ success: false, message: 'Could not load CRM overview' });
  }
});

app.get('/api/admin/search', adminMiddleware, requirePermission('users:read'), async (req: any, res) => {
  try {
    const query = typeof req.query.q === 'string' ? req.query.q.trim().slice(0, 80).toLocaleLowerCase() : '';
    if (query.length < 2) return res.json({ success: true, results: [] });
    const permissions = STAFF_ROLE_PERMISSIONS[req.staffRole as AdminStaffRole];
    const [allUsers, allListings, allBusinesses, allTickets] = await Promise.all([
      users.find().toArray(),
      permissions.includes('listings:review') ? listings.find().toArray() : [],
      permissions.includes('ads:manage') ? businesses.find().toArray() : [],
      permissions.includes('support:reply') ? supportTickets.find().toArray() : [],
    ]);
    const hiddenIds = await getHiddenAccountIds(req.staffRole);
    const includes = (value: unknown) => typeof value === 'string' && value.toLocaleLowerCase().includes(query);
    const maskEmail = (email?: string) => email?.replace(/^(.).+(@.*)$/, '$1••••$2');
    const results = [
      ...filterVisibleAccounts(req.staffRole, allUsers).filter(user => includes(user.name) || includes(user.email) || includes(user.id)).slice(0, 8)
        .map(user => ({ type: 'user', id: user.id, label: user.name, detail: maskEmail(user.email), href: `/admin?tab=users&user=${encodeURIComponent(user.id)}` })),
      ...allListings.filter(listing => !hiddenIds.has(listing.userId) &&
        (includes(listing.id) || includes(listing.section) || includes(listing.data?.title) || includes(listing.data?.name))).slice(0, 8)
        .map(listing => ({ type: 'listing', id: listing.id, label: listing.data?.title || listing.data?.name || 'Untitled listing', detail: listing.section, href: '/admin?tab=moderation' })),
      ...allBusinesses.filter(business => (typeof business.ownerId !== 'string' || !hiddenIds.has(business.ownerId)) &&
        (includes(business.name) || includes(business.category) || includes(business.id))).slice(0, 8)
        .map(business => ({ type: 'business', id: business.id, label: business.name, detail: business.category, href: '/admin?tab=merchants' })),
      ...allTickets.filter(ticket => !hiddenIds.has(ticket.userId) &&
        (includes(ticket.ticketId) || includes(ticket.subject) || includes(ticket.category))).slice(0, 8)
        .map(ticket => ({ type: 'ticket', id: ticket.ticketId, label: ticket.subject, detail: ticket.status, href: '/admin?tab=support' })),
    ].slice(0, 32);
    res.json({ success: true, results });
  } catch (error) {
    console.error('CRM search failed:', error);
    res.status(500).json({ success: false, message: 'Could not search CRM records' });
  }
});

app.get('/api/admin/crm/merchants', adminMiddleware, requirePermission('ads:manage'), async (req: any, res) => {
  try {
    const hiddenIds = await getHiddenAccountIds(req.staffRole);
    const merchants = (await businesses.find().toArray())
      .filter(business => typeof business.ownerId !== 'string' || !hiddenIds.has(business.ownerId));
    res.json({
      success: true,
      merchants: merchants.map(business => ({
        ...business,
        impressions: business.adMetrics?.impressions ?? 0,
        clicks: business.adMetrics?.clicks ?? 0,
        ctr: business.adMetrics?.impressions
          ? `${((business.adMetrics.clicks ?? 0) / business.adMetrics.impressions * 100).toFixed(1)}%`
          : '—',
        leadsGenerated: null,
        tier: business.isSponsored ? 'Premium Partner' : 'Standard Merchant',
      })),
    });
  } catch (error) {
    console.error('CRM merchant lookup failed:', error);
    res.status(500).json({ success: false, message: 'Could not load business partners' });
  }
});

app.get('/api/admin/moderation/queue', adminMiddleware, requirePermission('listings:review'), async (req: any, res) => {
  try {
    const requestedStatus = typeof req.query.status === 'string' ? req.query.status : 'all';
    const allowedStatuses: Record<string, string[]> = {
      pending: ['pending_review'],
      flagged: ['flagged'],
      reviewed: ['active', 'rejected'],
      all: ['pending_review', 'flagged'],
    };
    const statuses = allowedStatuses[requestedStatus];
    if (!statuses) return res.status(400).json({ success: false, message: 'Invalid moderation status filter' });
    const [allQueueItems, hiddenIds] = await Promise.all([
      listings.find({ status: { $in: statuses } }).sort({ createdAt: -1 }).toArray(),
      getHiddenAccountIds(req.staffRole),
    ]);
    const queueItems = allQueueItems
      .filter(listing => !hiddenIds.has(listing.userId))
      .filter(listing => isVerticalAllowedForStaff(req.staffRole, req.moderationVerticals, listing.section));
    const ownerIds = [...new Set(queueItems.map(listing => listing.userId))];
    const claimerIds = [...new Set(queueItems.map(listing => listing.claimedBy).filter((id): id is string => Boolean(id)))];
    const [owners, claimers] = await Promise.all([
      users.find({ id: { $in: ownerIds } }, { projection: { id: 1, name: 1, profileImageUrl: 1 } }).toArray(),
      claimerIds.length ? users.find({ id: { $in: claimerIds } }, { projection: { id: 1, name: 1, role: 1, staffRole: 1 } }).toArray() : Promise.resolve([]),
    ]);
    const ownerMap = new Map(owners.map(owner => [owner.id, owner]));
    const claimerMap = new Map(claimers.map(cl => [cl.id, cl]));
    const restrictions = await userRestrictions.find({ status: 'active' }).toArray();
    const restrictionCounts = new Map<string, number>();
    for (const restriction of restrictions) {
      const expiration = restriction.endDate ?? restriction.expiresAt;
      if (expiration && new Date(expiration).getTime() <= Date.now()) continue;
      restrictionCounts.set(restriction.userId, (restrictionCounts.get(restriction.userId) ?? 0) + 1);
    }
    const items = queueItems.map(listing => {
      const claimer = listing.claimedBy ? claimerMap.get(listing.claimedBy) : undefined;
      const claimerRole = claimer?.role === 'admin' ? claimer.staffRole : claimer?.role === 'moderator' ? 'moderator' : undefined;
      return {
        ...listing,
        seller: ownerMap.get(listing.userId)?.name ?? 'Community member',
        sellerAvatar: ownerMap.get(listing.userId)?.profileImageUrl,
        activeRestrictionCount: restrictionCounts.get(listing.userId) ?? 0,
        riskScore: listing.riskScore ?? null,
        riskFlags: listing.riskFlags ?? [],
        riskSummary: listing.riskSummary ?? 'No automated risk assessment recorded',
        claimedByName: claimer?.name,
        claimedByDepartment: claimerRole ? getDepartmentForRole(claimerRole).label : undefined,
      };
    });
    res.json({ success: true, items, total: items.length });
  } catch (error) {
    console.error('Moderation queue lookup failed:', error);
    res.status(500).json({ success: false, message: 'Could not load moderation queue' });
  }
});

app.get('/api/admin/listing-reports', adminMiddleware, requirePermission('listings:review'), async (req: any, res) => {
  try {
    const requestedStatus = typeof req.query.status === 'string' ? req.query.status : 'pending';
    const statuses: ListingReport['status'][] = requestedStatus === 'pending'
      ? ['pending']
      : requestedStatus === 'all'
        ? ['pending', 'reviewed', 'dismissed']
        : requestedStatus === 'reviewed'
          ? ['reviewed', 'dismissed']
          : [];
    if (!statuses.length) {
      return res.status(400).json({ success: false, message: 'Invalid report status filter' });
    }

    const [allReports, hiddenIds] = await Promise.all([
      listingReports.find({ status: { $in: statuses } }).sort({ createdAt: -1 }).toArray(),
      getHiddenAccountIds(req.staffRole),
    ]);
    const reports = allReports.filter(report =>
      !hiddenIds.has(report.reporterId) && !hiddenIds.has(report.listingOwnerId),
    );
    const listingIds = [...new Set(reports.map(report => report.listingId))];
    const userIds = [...new Set(reports.flatMap(report => [report.reporterId, report.listingOwnerId]))];
    const [reportedListings, reportUsers] = await Promise.all([
      listings.find({ id: { $in: listingIds } }).toArray(),
      users.find({ id: { $in: userIds } }, {
        projection: { id: 1, name: 1, profileImageUrl: 1 },
      }).toArray(),
    ]);
    const listingsById = new Map(reportedListings.map(listing => [listing.id, listing]));
    const usersById = new Map(reportUsers.map(user => [user.id, user]));
    const items = reports.map(report => {
      const listing = listingsById.get(report.listingId);
      return {
        ...report,
        listingTitle: listing?.data?.title ?? listing?.data?.name ?? 'Listing no longer available',
        section: listing?.section ?? 'unknown',
        listingStatus: listing?.status ?? 'removed',
        listingImage: listing?.data?.image,
        reporterName: usersById.get(report.reporterId)?.name ?? 'Community member',
        sellerName: usersById.get(report.listingOwnerId)?.name ?? 'Community member',
      };
    });
    res.json({ success: true, items, total: items.length });
  } catch (error) {
    console.error('Listing report queue lookup failed:', error);
    res.status(500).json({ success: false, message: 'Could not load listing reports' });
  }
});

app.patch('/api/admin/listing-reports/:id', adminMiddleware, requirePermission('listings:review'), async (req: any, res) => {
  try {
    const { action, notes } = req.body;
    if (!['dismiss', 'flag_listing'].includes(action)) {
      return res.status(400).json({ success: false, message: 'Choose a valid report review action' });
    }
    if (typeof notes !== 'undefined' && typeof notes !== 'string') {
      return res.status(400).json({ success: false, message: 'Review notes must be text' });
    }
    const report = await listingReports.findOne({ id: req.params.id });
    if (!report) return res.status(404).json({ success: false, message: 'Report not found' });
    const hiddenIds = await getHiddenAccountIds(req.staffRole);
    const reportListing = await listings.findOne({ id: report.listingId });
    if (hiddenIds.has(report.reporterId) || hiddenIds.has(report.listingOwnerId) ||
        (reportListing && hiddenIds.has(reportListing.userId))) {
      return res.status(404).json({ success: false, message: 'Report not found' });
    }
    if (report.status !== 'pending') {
      return res.status(409).json({ success: false, message: 'This report has already been reviewed' });
    }
    if (report.claimedBy && report.claimedBy !== req.user.userId) {
      const owner = await users.findOne({ id: report.claimedBy });
      return res.status(409).json({
        success: false,
        message: `This report is claimed by ${owner?.name ?? 'another moderator'}. Request a handover or use Manager Take Over first.`,
      });
    }

    const now = new Date().toISOString();
    await listingReports.updateOne({ id: report.id }, { $set: {
      status: action === 'dismiss' ? 'dismissed' : 'reviewed',
      reviewedAt: now,
      reviewedBy: req.user.userId,
      reviewNotes: typeof notes === 'string' ? notes.trim().slice(0, 500) : '',
    } });
    if (action === 'flag_listing') {
      const listing = await listings.findOne({ id: report.listingId });
      if (listing?.status === 'active') {
        await listings.updateOne({ id: listing.id }, { $set: { status: 'flagged' } });
      }
    }
    await adminLogs.insertOne({
      id: uid(),
      action: action === 'dismiss' ? 'listing_report_dismissed' : 'listing_report_escalated',
      performedBy: requestActorId(req),
      timestamp: new Date(),
      details: { reportId: report.id, listingId: report.listingId, notes: typeof notes === 'string' ? notes.trim().slice(0, 500) : '' },
    });
    res.json({ success: true, status: action === 'dismiss' ? 'dismissed' : 'reviewed' });
  } catch (error) {
    console.error('Listing report review failed:', error);
    res.status(500).json({ success: false, message: 'Could not review listing report' });
  }
});

app.post('/api/admin/moderation/decide', adminMiddleware, requirePermission('listings:review'), async (req: any, res) => {
  try {
    const { listingId, decision, reason, escalateDepartment, escalateMinTier } = req.body;
    if (typeof listingId !== 'string' || !['approve', 'reject', 'flag', 'escalate'].includes(decision)) {
      return res.status(400).json({ success: false, message: 'Provide a listing and valid moderation decision' });
    }
    const listing = await listings.findOne({ id: listingId });
    if (!listing) return res.status(404).json({ success: false, message: 'Listing not found' });
    if ((await getHiddenAccountIds(req.staffRole)).has(listing.userId)) {
      return res.status(404).json({ success: false, message: 'Listing not found' });
    }
    if (!isVerticalAllowedForStaff(req.staffRole, req.moderationVerticals, listing.section)) {
      return res.status(403).json({ success: false, message: `Your moderation scope does not include the "${listing.section}" vertical` });
    }
    if (!['pending_review', 'flagged'].includes(listing.status)) {
      return res.status(409).json({ success: false, message: 'Listing is no longer awaiting moderation' });
    }
    if (listing.claimedBy && listing.claimedBy !== req.user.userId && decision !== 'escalate') {
      const claimer = await users.findOne({ id: listing.claimedBy });
      return res.status(409).json({
        success: false,
        code: 'CASE_ALREADY_OWNED',
        ownerName: claimer?.name ?? 'another moderator',
        message: `This listing is currently claimed by ${claimer?.name ?? 'another moderator'}. Request a handover or use Manager Take Over with a reason.`,
      });
    }
    const status = decision === 'approve' ? 'active' : decision === 'reject' ? 'rejected' : 'flagged';
    const cleanReason = typeof reason === 'string' ? reason.trim().slice(0, 500) : 'Moderation decision recorded';
    const targetDept = typeof escalateDepartment === 'string' ? getDepartmentById(escalateDepartment) : undefined;
    const minTier: StaffTier = escalateMinTier === 1 || escalateMinTier === 2 || escalateMinTier === 3 ? escalateMinTier : 2;
    const nowIso = new Date().toISOString();

    await listings.updateOne({ id: listingId }, {
      $set: {
        status,
        moderatedBy: req.user.userId,
        moderatedAt: nowIso,
        moderationReason: cleanReason,
        ...(decision === 'escalate' ? {
          escalatedToDepartment: targetDept?.id ?? 'trust_safety',
          escalatedMinTier: minTier,
          escalationReason: cleanReason,
        } : {}),
      },
      ...(decision === 'approve' || decision === 'reject' ? { $unset: { claimedBy: '', claimedAt: '' } } : {}),
    });

    if (decision === 'escalate') {
      const actor = await users.findOne({ id: req.user.userId });
      const deptId = targetDept?.id ?? 'trust_safety';
      const escalation: CaseHandoverRecord = {
        id: `esc_${uid()}`,
        entityType: 'listing',
        entityId: listing.id,
        entityTitle: String(listing.data?.title ?? listing.data?.name ?? `Listing ${listing.id}`),
        kind: 'escalation',
        fromUserId: req.user.userId,
        fromUserName: actor?.name || 'Moderator',
        fromDepartment: getDepartmentForRole(req.staffRole).label,
        toDepartment: deptId,
        toDepartmentLabel: targetDept?.label ?? 'Trust & Safety',
        toMinTier: minTier,
        reason: cleanReason,
        summary: `Escalated from moderation queue (${listing.section}).`,
        status: 'pending',
        createdAt: nowIso,
      };
      await caseHandovers.insertOne(escalation);
      await appendCaseTimelineEvent(caseNotes, uid, {
        entityType: 'listing',
        entityId: listing.id,
        actorId: req.user.userId,
        actorName: actor?.name || 'Moderator',
        actorRole: req.staffRole,
        content: `Escalated listing to ${escalation.toDepartmentLabel} (Tier ${minTier}+). Reason: ${cleanReason}`,
      });
      const staff = await users.find({ role: { $in: ['admin', 'moderator'] } }).toArray();
      for (const m of staff) {
        if (m.id === req.user.userId || m.deletedAt) continue;
        const role = m.role === 'admin' ? m.staffRole : 'moderator';
        if (role === 'superadmin' || (getDepartmentForRole(role).id === deptId && getEffectiveStaffTier(role, m.staffTier) >= minTier)) {
          await notifyStaff(staffNotifications, uid, emitAdminEvent, {
            recipientId: m.id,
            type: 'case_escalated',
            title: `Listing escalated: ${escalation.entityTitle}`,
            body: cleanReason,
            href: buildCaseHref('listing', listing.id),
            entityType: 'listing',
            entityId: listing.id,
          });
        }
      }
    }

    await adminLogs.insertOne({
      id: uid(), action: `listing_${decision}`, performedBy: requestActorId(req), timestamp: new Date(),
      details: { listingId, decision, reason: cleanReason, escalatedToDepartment: decision === 'escalate' ? (targetDept?.id ?? 'trust_safety') : undefined },
    });
    emitAdminEvent('moderation', `listing_${decision}`, listingId);
    res.json({ success: true, status, message: decision === 'escalate' ? `Escalated to ${targetDept?.label ?? 'Trust & Safety'}` : `Listing marked as ${status}` });
  } catch (error) {
    console.error('Moderation decision failed:', error);
    res.status(500).json({ success: false, message: 'Could not record moderation decision' });
  }
});

app.post('/api/admin/moderation/bulk-decide', adminMiddleware, requirePermission('listings:review'), async (req: any, res) => {
  try {
    const { listingIds, decision, reason } = req.body;
    if (!Array.isArray(listingIds) || listingIds.length === 0 || listingIds.length > 100 ||
        listingIds.some((id: unknown) => typeof id !== 'string') || !['approve', 'reject'].includes(decision)) {
      return res.status(400).json({ success: false, message: 'Provide 1 to 100 listing IDs and an approve/reject decision' });
    }
    const modifiedIds: string[] = [];
    const failedIds: string[] = [];
    const claimedSkippedIds: string[] = [];
    const status = decision === 'approve' ? 'active' : 'rejected';
    const hiddenIds = await getHiddenAccountIds(req.staffRole);
    for (const id of [...new Set(listingIds as string[])]) {
      const listing = await listings.findOne({ id });
      if (
        !listing ||
        hiddenIds.has(listing.userId) ||
        !isVerticalAllowedForStaff(req.staffRole, req.moderationVerticals, listing.section) ||
        !['pending_review', 'flagged'].includes(listing.status)
      ) {
        failedIds.push(id);
        continue;
      }
      if (listing.claimedBy && listing.claimedBy !== req.user.userId) {
        claimedSkippedIds.push(id);
        failedIds.push(id);
        continue;
      }
      await listings.updateOne({ id }, { $set: {
        status,
        moderatedBy: req.user.userId,
        moderatedAt: new Date().toISOString(),
        moderationReason: typeof reason === 'string' ? reason.slice(0, 500) : 'Bulk moderation decision',
      } });
      modifiedIds.push(id);
    }
    await adminLogs.insertOne({
      id: uid(), action: `bulk_listing_${decision}`, performedBy: requestActorId(req), timestamp: new Date(),
      details: { modifiedIds, failedIds, claimedSkippedIds },
    });
    emitAdminEvent('moderation', `bulk_listing_${decision}`);
    const claimedNote = claimedSkippedIds.length > 0 ? ` (${claimedSkippedIds.length} skipped because claimed by another moderator)` : '';
    res.json({
      success: true,
      modifiedIds,
      failedIds,
      claimedSkippedIds,
      message: `Processed ${modifiedIds.length} listings; ${failedIds.length} were skipped${claimedNote}`,
    });
  } catch (error) {
    console.error('Bulk moderation decision failed:', error);
    res.status(500).json({ success: false, message: 'Could not process moderation decisions' });
  }
});

app.get('/api/admin/verifications', adminMiddleware, requirePermission('verification:review'), async (req: any, res) => {
  try {
    const hiddenIds = await getHiddenAccountIds(req.staffRole);
    const requests = (await verificationRequests.find().sort({ submittedAt: -1 }).toArray())
      .filter(request => !hiddenIds.has(request.userId));
    res.json({ success: true, requests });
  } catch (error) {
    console.error('Verification queue lookup failed:', error);
    res.status(500).json({ success: false, message: 'Could not load verification requests' });
  }
});

app.post('/api/admin/verifications/decide', adminMiddleware, requirePermission('verification:review'), async (req: any, res) => {
  try {
    const { requestId, decision, notes } = req.body;
    if (typeof requestId !== 'string' || !['approved', 'rejected'].includes(decision)) {
      return res.status(400).json({ success: false, message: 'Provide a verification request and valid decision' });
    }
    const request = await verificationRequests.findOne({ id: requestId });
    if (!request) return res.status(404).json({ success: false, message: 'Verification request not found' });
    if ((await getHiddenAccountIds(req.staffRole)).has(request.userId)) {
      return res.status(404).json({ success: false, message: 'Verification request not found' });
    }
    if (request.status !== 'pending') return res.status(409).json({ success: false, message: 'Request has already been reviewed' });
    await verificationRequests.updateOne({ id: requestId }, { $set: {
      status: decision,
      reviewedBy: req.user.userId,
      reviewedAt: new Date().toISOString(),
      reviewNotes: typeof notes === 'string' ? notes.slice(0, 1000) : '',
    } });
    if (decision === 'approved') {
      await users.updateOne({ id: request.userId }, { $set: { verified: true, verifiedBadge: request.badgeTitle } });
      for (const listing of await listings.find({ userId: request.userId }).toArray()) {
        await listings.updateOne({ id: listing.id }, { $set: { 'data.verified': true } });
      }
    }
    await adminLogs.insertOne({
      id: uid(), action: `verification_${decision}`, performedBy: requestActorId(req), timestamp: new Date(),
      details: { requestId, userId: request.userId, vertical: request.vertical, decision },
    });
    res.json({ success: true, message: `Verification request ${decision}` });
  } catch (error) {
    console.error('Verification decision failed:', error);
    res.status(500).json({ success: false, message: 'Could not record verification decision' });
  }
});

app.get('/api/admin/users/:id/timeline', adminMiddleware, requirePermission('users:read'), async (req: any, res) => {
  try {
    const target = await users.findOne({ id: req.params.id });
    if (!target || !canViewStaffAccount(req.staffRole, target)) return res.status(404).json({ success: false, message: 'User not found' });
    const hiddenIds = await getHiddenAccountIds(req.staffRole);
    const [userListings, restrictions, tickets, verifications, logs, buyerOrders, sellerOrdersForUser, interactions, sentMessages, receivedMessages] = await Promise.all([
      listings.find({ userId: req.params.id }).toArray(),
      userRestrictions.find({ userId: req.params.id }).toArray(),
      supportTickets.find({ userId: req.params.id }).toArray(),
      verificationRequests.find({ userId: req.params.id }).toArray(),
      adminLogs.find().toArray(),
      sellerOrders.find({ buyerId: req.params.id }).toArray(),
      sellerOrders.find({ sellerId: req.params.id }).toArray(),
      listingInteractions.find({ actorId: req.params.id }).toArray(),
      messages.find({ senderId: req.params.id }).toArray(),
      messages.find({ recipientId: req.params.id }).toArray(),
    ]);
    const allTimeline = [
      ...userListings.map(listing => ({ id: `listing-${listing.id}`, type: 'listing', timestamp: listing.createdAt, summary: `Listing created: ${listing.data?.title || listing.data?.name || listing.section}`, status: listing.status })),
      ...restrictions.map(restriction => ({ id: `restriction-${restriction.id}`, type: 'restriction', timestamp: restriction.createdAt, summary: `${restriction.type} restriction: ${restriction.reason}`, status: restriction.status })),
      ...tickets.map(ticket => ({ id: `ticket-${ticket.ticketId}`, type: 'support', timestamp: ticket.createdAt, summary: `Support ticket: ${ticket.subject}`, status: ticket.status })),
      ...verifications.map(request => ({ id: `verification-${request.id}`, type: 'verification', timestamp: request.submittedAt, summary: `Verification submitted: ${request.badgeTitle}`, status: request.status })),
      ...[...buyerOrders, ...sellerOrdersForUser].map(order => ({
        id: `order-${order.id}`,
        type: 'marketplace order',
        timestamp: order.updatedAt || order.createdAt,
        summary: `${order.buyerId === req.params.id ? 'Purchased' : 'Sold'}: ${order.listingTitle}`,
        status: order.status,
      })),
      ...interactions.filter(item => item.type === 'inquiry').map(item => ({
        id: `inquiry-${item.id}`,
        type: 'marketplace inquiry',
        timestamp: item.createdAt,
        summary: 'Contacted a seller about a listing',
        status: 'recorded',
      })),
      ...[...sentMessages, ...receivedMessages]
        .filter(message => !hiddenIds.has(message.senderId) &&
          (typeof message.recipientId !== 'string' || !hiddenIds.has(message.recipientId)) &&
          (!message.participantIds || message.participantIds.every(id => !hiddenIds.has(id))))
        .map(message => ({
        id: `message-${message.id}`,
        type: message.senderId === req.params.id ? 'message sent' : 'message received',
        timestamp: message.timestamp,
        summary: message.senderId === req.params.id ? 'Sent an in-app message' : 'Received an in-app message',
        status: message.status,
        })),
      ...logs.filter(log => log.details?.userId === req.params.id || log.details?.targetUserId === req.params.id)
        .map(log => ({ id: `audit-${log.id}`, type: 'staff action', timestamp: log.timestamp, summary: log.action, status: 'recorded' })),
    ].sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime());
    const requestedPage = Number.parseInt(req.query.page, 10);
    const pageSize = 50;
    const pageCount = Math.max(1, Math.ceil(allTimeline.length / pageSize));
    const page = Math.min(Number.isFinite(requestedPage) && requestedPage > 0 ? requestedPage : 1, pageCount);
    res.json({
      success: true,
      account: { id: target.id, name: target.name, email: target.email?.replace(/^(.).+(@.*)$/, '$1••••$2'), role: target.staffRole ?? target.role, createdAt: target.createdAt },
      timeline: allTimeline.slice((page - 1) * pageSize, page * pageSize),
      page,
      pageCount,
    });
  } catch (error) {
    console.error('User CRM timeline lookup failed:', error);
    res.status(500).json({ success: false, message: 'Could not load user activity' });
  }
});

app.get('/api/admin/activity', adminMiddleware, requirePermission('system:audit_logs'), async (req: any, res) => {
  try {
    const requestedLimit = Number.parseInt(req.query.limit as string, 10);
    const limit = Number.isFinite(requestedLimit) ? Math.min(Math.max(requestedLimit, 1), 500) : 200;
    const requestedUserId = typeof req.query.userId === 'string' ? req.query.userId : undefined;
    const hiddenIds = await getHiddenAccountIds(req.staffRole);
    if (requestedUserId && hiddenIds.has(requestedUserId)) {
      return res.status(404).json({ success: false, message: 'Account not found' });
    }
    const logs = await adminLogs.find().sort({ timestamp: -1 }).limit(limit).toArray();
    const activities = logs
      .filter(log => !logReferencesHiddenAccount(log, hiddenIds))
      .filter(log => !requestedUserId ||
        log.details?.targetUserId === requestedUserId ||
        log.details?.userId === requestedUserId ||
        log.performedBy === requestedUserId)
      .map(log => ({
        userId: log.details?.targetUserId ?? log.details?.userId ?? log.performedBy,
        action: log.action,
        timestamp: log.timestamp,
        details: log.details ?? {},
      }));
    res.json({ success: true, activities });
  } catch (error) {
    console.error('Admin activity lookup failed:', error);
    res.status(500).json({ success: false, message: 'Could not load admin activity' });
  }
});

app.get('/api/admin/stats', adminMiddleware, requirePermission('system:audit_logs'), async (_req, res) => {
  try {
    const [totalUsers, totalMessages, totalGroups, totalListings] = await Promise.all([
      users.countDocuments(),
      messages.countDocuments(),
      groups.countDocuments(),
      listings.countDocuments({ status: 'active' }),
    ]);
    res.json({ success: true, data: { totalUsers, totalMessages, totalGroups, totalListings, lastUpdated: new Date() } });
  } catch (err: any) { res.status(500).json({ message: err.message }); }
});

app.get('/api/admin/messages', adminMiddleware, requirePermission('messaging:audit'), sensitiveAdminRateLimiter.middleware('messages_audit'), async (req: any, res) => {
  try {
    const auditReason = typeof req.query.reason === 'string' ? req.query.reason.trim().slice(0, 300) : '';
    if (auditReason.length < 5) {
      return res.status(400).json({ success: false, message: 'Provide a short investigation reason (at least 5 characters) to audit messages' });
    }
    const [hiddenIds, recentMessages, totalMessages, sentMessages, readMessages, rules] = await Promise.all([
      getHiddenAccountIds(req.staffRole),
      messages.find().sort({ timestamp: -1 }).limit(500).toArray(),
      messages.countDocuments(),
      messages.countDocuments({ status: 'sent' }),
      messages.countDocuments({ status: 'read' }),
      riskRules.find({ enabled: true }).toArray(),
    ]);
    await adminLogs.insertOne({
      id: uid(),
      action: 'audit_read_messages',
      performedBy: requestActorId(req),
      timestamp: new Date(),
      details: { reason: auditReason },
    });
    const alertTerms = rules
      .filter(r => r.type === 'keyword' || r.type === 'off_platform_contact')
      .flatMap(r => r.pattern.split(',').map(t => t.trim().toLowerCase()).filter(Boolean));
    const visibleMessages = recentMessages
      .filter(message =>
        !hiddenIds.has(message.senderId) &&
        !(typeof message.recipientId === 'string' && hiddenIds.has(message.recipientId)) &&
        !(Array.isArray(message.participantIds) && message.participantIds.some((id: string) => hiddenIds.has(id))),
      )
      .slice(0, 100);
    const senderIds = [...new Set(visibleMessages.map(message => message.senderId))];
    const senders = await users.find(
      { id: { $in: senderIds } },
      { projection: { id: 1, name: 1 } },
    ).toArray();
    const senderNames = new Map(senders.map(sender => [sender.id, sender.name]));
    res.json({
      success: true,
      messages: visibleMessages.map(message => {
        const lower = typeof message.content === 'string' ? message.content.toLowerCase() : '';
        const matchedKeywords = alertTerms.filter(term => lower.includes(term));
        return {
          ...message,
          senderName: senderNames.get(message.senderId) ?? 'Deleted user',
          flaggedKeywords: matchedKeywords,
        };
      }),
      stats: { totalMessages, sentMessages, readMessages },
    });
  } catch (err: any) { res.status(500).json({ message: err.message }); }
});

app.get('/api/admin/groups', adminMiddleware, requirePermission('messaging:audit'), async (req: any, res) => {
  try {
    const [hiddenIds, storedGroups] = await Promise.all([
      getHiddenAccountIds(req.staffRole),
      groups.find().sort({ createdAt: -1 }).toArray(),
    ]);
    const allGroups = storedGroups.filter(group =>
      !hiddenIds.has(group.createdBy) &&
      !group.members.some((memberId: string) => hiddenIds.has(memberId)),
    );
    const creatorIds = [...new Set(allGroups.map(group => group.createdBy))];
    const creators = await users.find(
      { id: { $in: creatorIds } },
      { projection: { id: 1, name: 1 } },
    ).toArray();
    const creatorNames = new Map(creators.map(creator => [creator.id, creator.name]));
    res.json({
      success: true,
      groups: allGroups.map(group => ({
        id: group.id,
        name: group.name,
        memberCount: group.members.length,
        createdBy: creatorNames.get(group.createdBy) ?? 'Deleted user',
        createdAt: group.createdAt,
      })),
    });
  } catch (err: any) { res.status(500).json({ message: err.message }); }
});

app.get('/api/admin/db-stats', adminMiddleware, requirePermission('system:health'), async (_req, res) => {
  try {
    const [usersCount, messagesCount, groupsCount, listingsCount, storiesCount, ticketsCount] = await Promise.all([
      users.countDocuments(),
      messages.countDocuments(),
      groups.countDocuments(),
      listings.countDocuments(),
      stories.countDocuments(),
      supportTickets.countDocuments(),
    ]);
    res.json({ success: true, stats: { users: usersCount, messages: messagesCount, groups: groupsCount, listings: listingsCount, stories: storiesCount, support_tickets: ticketsCount } });
  } catch (err: any) { res.status(500).json({ message: err.message }); }
});

app.get('/api/admin/staff', adminMiddleware, requirePermission('staff:read'), async (req: any, res) => {
  try {
    const validStaffRoles = VALID_ADMIN_STAFF_ROLES;
    const [adminUsers, legacyModerators, openTickets, openDisputes, openListings] = await Promise.all([
      users.find({ role: 'admin' }).sort({ createdAt: -1 }).toArray(),
      users.find({ role: 'moderator' }).sort({ createdAt: -1 }).toArray(),
      supportTickets.find({ status: { $in: ['open', 'in_progress', 'waiting_user', 'escalated'] } }).toArray(),
      disputes.find({ status: { $in: ['open', 'investigating', 'escalated'] } }).toArray(),
      listings.find({ status: { $in: ['pending_review', 'flagged'] } }).toArray(),
    ]);
    const loadCount = (staffId: string) =>
      openTickets.filter(t => t.assignedTo === staffId).length +
      openDisputes.filter(d => d.assignedTo === staffId).length +
      openListings.filter(l => l.claimedBy === staffId).length;
    const staff = [
      ...adminUsers.flatMap(user => {
        if (!user.staffRole || !validStaffRoles.includes(user.staffRole) || !canViewStaffAccount(req.staffRole, user)) return [];
        return [{
          id: user.id,
          name: user.name,
          email: user.email,
          staffRole: user.staffRole,
          staffTier: getEffectiveStaffTier(user.staffRole, user.staffTier),
          staffTitle: user.staffTitle,
          availabilityStatus: user.availabilityStatus ?? 'online',
          availabilityNote: user.availabilityNote,
          openWorkload: loadCount(user.id),
          createdAt: user.createdAt,
          setupPending: Boolean(user.staffSetupPending),
          moderationVerticals: user.moderationVerticals ?? [],
          sessionsRevokedAt: user.sessionsRevokedAt,
          mfaEnrolled: Boolean(user.mfaEnrolled),
          leaveStart: user.leaveStart,
          leaveEnd: user.leaveEnd,
          backupStaffId: user.backupStaffId,
          shiftNote: user.shiftNote,
          inviteSentAt: user.inviteSentAt,
          inviteExpiresAt: user.inviteExpiresAt,
          lastSeenAt: user.lastSeenAt,
        }];
      }),
      ...legacyModerators.filter(user => canViewStaffAccount(req.staffRole, user)).map(user => ({
        id: user.id,
        name: user.name,
        email: user.email,
        staffRole: 'moderator' as const,
        staffTier: getEffectiveStaffTier('moderator', user.staffTier),
        staffTitle: user.staffTitle,
        availabilityStatus: user.availabilityStatus ?? 'online',
        availabilityNote: user.availabilityNote,
        openWorkload: loadCount(user.id),
        createdAt: user.createdAt,
        mfaEnrolled: Boolean(user.mfaEnrolled),
        leaveStart: user.leaveStart,
        leaveEnd: user.leaveEnd,
        backupStaffId: user.backupStaffId,
        shiftNote: user.shiftNote,
      })),
    ].sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
    res.json({ success: true, staff });
  } catch (err: any) { res.status(500).json({ message: err.message }); }
});

app.get('/api/admin/crm/insights', adminMiddleware, requirePermission('users:crm'), async (req: any, res) => {
  try {
    const [context, profiles, tasks, interactions, recentMessages, orders, recentListings, tickets, staff] = await Promise.all([
      getAccountDirectoryContext(),
      crmProfiles.find().toArray(),
      crmTasks.find().toArray(),
      listingInteractions.find().toArray(),
      messages.find().toArray(),
      sellerOrders.find().toArray(),
      listings.find().toArray(),
      supportTickets.find().toArray(),
      getCrmStaffOptions(req.staffRole, req.user.userId),
    ]);
    const visibleUsers = filterVisibleAccounts(req.staffRole, context.allUsers);
    const visibleUserIds = new Set(visibleUsers.map(user => user.id));
    const visibleProfiles = profiles.filter(profile => visibleUserIds.has(profile.userId));
    const visibleTasks = tasks.filter(task => visibleUserIds.has(task.userId));
    const visibleInteractions = interactions.filter(item => visibleUserIds.has(item.actorId));
    const visibleMessages = recentMessages.filter(message =>
      visibleUserIds.has(message.senderId) &&
      (!message.recipientId || visibleUserIds.has(message.recipientId)) &&
      (!message.participantIds || message.participantIds.every(id => visibleUserIds.has(id))),
    );
    const visibleOrders = orders.filter(order =>
      visibleUserIds.has(order.buyerId) && visibleUserIds.has(order.sellerId),
    );
    const visibleListings = recentListings.filter(listing => visibleUserIds.has(listing.userId));
    const visibleTickets = tickets.filter(ticket =>
      typeof ticket.userId !== 'string' || visibleUserIds.has(ticket.userId),
    );
    const now = Date.now();
    const thirtyDaysAgo = now - 30 * 24 * 60 * 60 * 1000;
    const activeIds = new Set<string>();
    for (const interaction of visibleInteractions) {
      if (Date.parse(interaction.createdAt) >= thirtyDaysAgo) activeIds.add(interaction.actorId);
    }
    for (const message of visibleMessages) {
      if (Date.parse(message.timestamp) < thirtyDaysAgo) continue;
      activeIds.add(message.senderId);
      if (message.recipientId) activeIds.add(message.recipientId);
    }
    for (const order of visibleOrders) {
      if (Date.parse(order.updatedAt || order.createdAt) < thirtyDaysAgo) continue;
      activeIds.add(order.buyerId);
      activeIds.add(order.sellerId);
    }
    for (const listing of visibleListings) {
      if (Date.parse(listing.createdAt) >= thirtyDaysAgo) activeIds.add(listing.userId);
    }
    for (const ticket of visibleTickets) {
      if (Date.parse(String(ticket.updatedAt ?? ticket.createdAt)) >= thirtyDaysAgo) activeIds.add(ticket.userId);
    }
    const customerIds = new Set(visibleUsers
      .filter(user => ['customers', 'sellers'].includes(getAdminAccountCategory(user, context.sellerIds)))
      .map(user => user.id));
    const crmAccounts = visibleUsers.filter(user =>
      ['customers', 'sellers'].includes(getAdminAccountCategory(user, context.sellerIds)),
    );
    const segmentCounts = Object.fromEntries(CRM_SEGMENTS.map(segment => [
      segment,
      crmAccounts.filter(user => (context.profilesByUser.get(user.id)?.segment ?? 'unassigned') === segment).length,
    ]));
    const activeOrders = visibleOrders.filter(order => order.status !== 'cancelled');
    const ordersByBuyer = new Map<string, number>();
    for (const order of activeOrders) ordersByBuyer.set(order.buyerId, (ordersByBuyer.get(order.buyerId) ?? 0) + 1);
    const inquiryUsers = new Set(visibleInteractions.filter(item => item.type === 'inquiry').map(item => item.actorId));
    const buyersWithInquiry = [...inquiryUsers].filter(id => (ordersByBuyer.get(id) ?? 0) > 0).length;
    const cohortStart = new Date();
    cohortStart.setDate(1);
    cohortStart.setHours(0, 0, 0, 0);
    cohortStart.setMonth(cohortStart.getMonth() - 5);
    const monthlyRegistrations = Array.from({ length: 6 }, (_, index) => {
      const monthDate = new Date(cohortStart.getFullYear(), cohortStart.getMonth() + index, 1);
      const monthKey = monthDate.toISOString().slice(0, 7);
      const nextMonth = new Date(monthDate.getFullYear(), monthDate.getMonth() + 1, 1).getTime();
      return {
        month: monthKey,
        count: visibleUsers.filter(user => {
          const createdAt = Date.parse(user.createdAt);
          return createdAt >= monthDate.getTime() && createdAt < nextMonth;
        }).length,
      };
    });
    const openTasks = visibleTasks.filter(task => task.status === 'open');
    res.json({
      success: true,
      insights: {
        newAccounts30d: visibleUsers.filter(user => Date.parse(user.createdAt) >= thirtyDaysAgo).length,
        activeAccounts30d: [...activeIds].filter(id => customerIds.has(id)).length,
        repeatBuyers: [...ordersByBuyer.values()].filter(count => count > 1).length,
        inquiryToOrderRate: inquiryUsers.size ? Math.round((buyersWithInquiry / inquiryUsers.size) * 100) : null,
        openFollowUps: openTasks.length,
        overdueFollowUps: openTasks.filter(task => Date.parse(task.dueAt) < now).length,
        optedInAccounts: visibleProfiles.filter(profile =>
          profile.marketingConsent === 'opted-in' && Boolean(profile.consentEvidence?.trim()),
        ).length,
        segmentCounts,
        monthlyRegistrations,
      },
      staff,
    });
  } catch (error) {
    console.error('CRM insights lookup failed:', error);
    res.status(500).json({ success: false, message: 'Could not load CRM insights' });
  }
});

app.get('/api/admin/users', adminMiddleware, requirePermission('users:read'), async (req: any, res) => {
  try {
    const { allUsers, sellerIds, profilesByUser } = await getAccountDirectoryContext();
    const visibleUsers = filterVisibleAccounts(req.staffRole, allUsers);
    const assignedToFilter = typeof req.query.assignedTo === 'string' ? req.query.assignedTo : '';
    if (assignedToFilter && assignedToFilter !== 'unassigned' &&
        !canAssignToStaff(req.staffRole, req.user.userId, assignedToFilter)) {
      return res.status(403).json({ success: false, message: 'You may only filter by your own assignment or unassigned accounts' });
    }
    const mayViewPii = STAFF_ROLE_PERMISSIONS[req.staffRole as AdminStaffRole].includes('users:pii');
    const mayViewCrm = STAFF_ROLE_PERMISSIONS[req.staffRole as AdminStaffRole].includes('users:crm');
    const includePii = req.query.includePii === 'true';
    if (includePii && !mayViewPii) {
      return res.status(403).json({ success: false, message: 'Permission required: users:pii' });
    }
    if (!mayViewCrm && ['segment', 'tag', 'assignedTo', 'joinedFrom', 'joinedTo'].some(key => req.query[key])) {
      return res.status(403).json({ success: false, message: 'Permission required: users:crm' });
    }
    const page = buildAdminAccountPage(
      visibleUsers,
      req.query,
      sellerIds,
      mayViewCrm ? profilesByUser : new Map<string, CrmProfile>(),
    );
    res.json({
      success: true,
      ...page,
      data: page.data.map(user => ({
        ...maskAdminAccountPii(safeUser(user), includePii),
        ...(mayViewCrm ? { crmProfile: (() => {
          const profile = profilesByUser.get(user.id);
          return {
            segment: profile?.segment ?? 'unassigned',
            tags: profile?.tags ?? [],
            ...(profile?.assignedTo && (req.staffRole === 'superadmin' || profile.assignedTo === req.user.userId)
              ? { assignedTo: profile.assignedTo }
              : {}),
            ...(profile?.assignedTo && req.staffRole !== 'superadmin' && profile.assignedTo !== req.user.userId
              ? { assignedToOtherStaff: true }
              : {}),
            marketingConsent: profile?.marketingConsent ?? 'unknown',
          };
        })() } : {}),
      })),
    });
  } catch (err: any) { res.status(500).json({ message: err.message }); }
});

app.get('/api/admin/users/export', adminMiddleware, requirePermission('system:export'), requirePermission('users:crm'), sensitiveAdminRateLimiter.middleware('users_export'), async (req: any, res) => {
  try {
    const { allUsers, sellerIds, profilesByUser } = await getAccountDirectoryContext();
    const visibleUsers = filterVisibleAccounts(req.staffRole, allUsers);
    const mayViewPii = STAFF_ROLE_PERMISSIONS[req.staffRole as AdminStaffRole].includes('users:pii');
    const includePii = req.query.includePii === 'true';
    if (includePii && !mayViewPii) {
      return res.status(403).json({ success: false, message: 'Permission required: users:pii' });
    }
    const result = buildAdminAccountPage(visibleUsers, req.query, sellerIds, profilesByUser, true);
    if (result.filteredTotal > 10000) {
      return res.status(413).json({ success: false, message: 'Narrow the filters to export 10,000 accounts or fewer' });
    }
    const staff = await getCrmStaffOptions(req.staffRole, req.user.userId);
    const staffNames = new Map(staff.map(member => [member.id, member.name]));
    const csvCell = (value: unknown) => {
      let text = value == null ? '' : String(value);
      if (/^[=+\-@\t\r]/.test(text)) text = `'${text}`;
      return `"${text.replace(/"/g, '""')}"`;
    };
    const rows = [
      ['Account ID', 'Name', 'Email', 'Phone', 'Role', 'Segment', 'Tags', 'Assigned staff', 'Marketing consent', 'Joined'],
      ...result.data.map(account => {
        const profile = profilesByUser.get(account.id);
        const visible = maskAdminAccountPii(safeUser(account), includePii);
        return [
          visible.id,
          visible.name,
          visible.email,
          visible.phoneNumber,
          visible.staffRole ?? visible.role,
          profile?.segment ?? 'unassigned',
          (profile?.tags ?? []).join(', '),
          profile?.assignedTo ? staffNames.get(profile.assignedTo) ?? 'Former staff member' : '',
          profile?.marketingConsent ?? 'unknown',
          visible.createdAt,
        ];
      }),
    ];
    await adminLogs.insertOne({
      id: uid(),
      action: 'export_crm_accounts',
      performedBy: requestActorId(req),
      timestamp: new Date(),
      details: { accountCount: result.filteredTotal, includePii, filters: {
        filter: req.query.filter,
        segment: req.query.segment,
        tag: req.query.tag,
        assignedTo: req.query.assignedTo,
        joinedFrom: req.query.joinedFrom,
        joinedTo: req.query.joinedTo,
      } },
    });
    const csv = rows.map(row => row.map(csvCell).join(',')).join('\r\n');
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="buzzer-accounts-${new Date().toISOString().slice(0, 10)}.csv"`);
    res.send(`\uFEFF${csv}`);
  } catch (error) {
    console.error('CRM account export failed:', error);
    res.status(500).json({ success: false, message: 'Could not export CRM accounts' });
  }
});

app.get('/api/admin/users/:id/profile', adminMiddleware, requirePermission('users:read'), async (req: any, res) => {
  try {
    const target = await users.findOne({ id: req.params.id });
    if (!target || !canViewStaffAccount(req.staffRole, target)) return res.status(404).json({ success: false, message: 'User not found' });
    const mayViewPii = STAFF_ROLE_PERMISSIONS[req.staffRole as AdminStaffRole].includes('users:pii');
    const includePii = req.query.includePii === 'true';
    if (includePii && !mayViewPii) {
      return res.status(403).json({ success: false, message: 'Permission required: users:pii' });
    }

    const [accountListings, listingCount, buyerOrders, sellerOrdersForAccount, accountTickets, accountRestrictions, ownedBusinesses] = await Promise.all([
      listings.find({ userId: target.id }).sort({ createdAt: -1 }).limit(50).toArray(),
      listings.countDocuments({ userId: target.id }),
      sellerOrders.find({ buyerId: target.id }).toArray(),
      sellerOrders.find({ sellerId: target.id }).toArray(),
      supportTickets.find({ userId: target.id }).toArray(),
      userRestrictions.find({ userId: target.id }).toArray(),
      businesses.find({ ownerId: target.id }).toArray(),
    ]);

    const sellerModeEnabled = await getSellerModeEnabled(target);
    const accountFields = {
      id: target.id,
      name: target.name,
      email: target.email,
      phoneNumber: target.phoneNumber,
      role: target.role,
      staffRole: target.staffRole,
      accountViewAccess: target.accountViewAccess ?? 'none',
      sellerModeEnabled,
      staffTitle: target.staffTitle,
      staffSetupPending: target.staffSetupPending,
      createdAt: target.createdAt,
      deletedAt: target.deletedAt,
      profileImageUrl: target.profileImageUrl,
      bio: target.bio,
      location: target.location,
      contactPhone: target.contactPhone,
      whatsapp: target.whatsapp,
      viber: target.viber,
      telegram: target.telegram,
      signal: target.signal,
      messenger: target.messenger,
      storeName: target.storeName,
      storeSlug: target.storeSlug,
      storeTagline: target.storeTagline,
      storeDescription: target.storeDescription,
      storeLogoUrl: target.storeLogoUrl,
      storeBannerUrl: target.storeBannerUrl,
      storeWebsite: target.storeWebsite,
      storeContactPhone: target.storeContactPhone,
      storeEmail: target.storeEmail,
    };
    const account = maskAdminAccountPii(accountFields, includePii);
    if (!includePii) {
      const mask = (value?: string) => value ? '••••••' : undefined;
      account.contactPhone = mask(target.contactPhone);
      account.storeContactPhone = mask(target.storeContactPhone);
      account.storeEmail = maskAdminAccountPii({ email: target.storeEmail }, false).email;
    }

    const accountType = target.role === 'admin' || target.role === 'moderator' || target.staffRole
      ? 'staff'
      : sellerModeEnabled ? 'seller' : 'customer';
    const maskBusinessContact = (value?: string) => includePii || !value ? value : '••••••';
    const businessProfiles = ownedBusinesses.map(business => ({
      id: business.id,
      name: business.name,
      category: business.category,
      location: business.location,
      description: business.description,
      phone: maskBusinessContact(business.phone),
      email: maskAdminAccountPii({ email: business.email }, includePii).email,
      website: business.website,
      image: business.image,
      verified: business.verified,
      isSponsored: business.isSponsored,
      createdAt: business.createdAt,
    }));
    const restrictions = STAFF_ROLE_PERMISSIONS[req.staffRole as AdminStaffRole].includes('users:ban')
      ? accountRestrictions.map(restriction => {
        const endDate = restriction.endDate ?? restriction.expiresAt;
        const expired = restriction.status === 'active' && endDate && Date.parse(String(endDate)) <= Date.now();
        return {
          id: restriction.id,
          type: restriction.type,
          reason: restriction.reason,
          status: expired ? 'expired' : restriction.status,
          startDate: restriction.startDate ?? restriction.createdAt,
          endDate,
        };
      })
      : [];
    const listingSummaries = accountListings.map(listing => {
      const data = listing.data && typeof listing.data === 'object' ? listing.data : {};
      const title = [data.title, data.name, data.jobTitle, data.position]
        .find(value => typeof value === 'string' && value.trim()) ?? `${listing.section} listing`;
      return {
        id: listing.id,
        section: listing.section,
        title: String(title).slice(0, 180),
        status: listing.status,
        createdAt: listing.createdAt,
      };
    });

    await adminLogs.insertOne({
      id: uid(),
      action: 'view_admin_account_profile',
      performedBy: requestActorId(req),
      timestamp: new Date(),
      details: { targetUserId: target.id, includePii },
    });

    res.json({
      success: true,
      profile: {
        account,
        accountType,
        summary: {
          listings: listingCount,
          buyerOrders: buyerOrders.length,
          sellerOrders: sellerOrdersForAccount.length,
          supportTickets: accountTickets.length,
          activeRestrictions: accountRestrictions.filter(item => {
            const endDate = item.endDate ?? item.expiresAt;
            return item.status === 'active' && (!endDate || Date.parse(String(endDate)) > Date.now());
          }).length,
        },
        listings: listingSummaries,
        businesses: businessProfiles,
        restrictions,
      },
    });
  } catch (error) {
    console.error('Admin account profile lookup failed:', error);
    res.status(500).json({ success: false, message: 'Could not load account profile' });
  }
});

app.patch('/api/admin/users/:id/seller-mode', adminMiddleware, requirePermission('users:write'), async (req: any, res) => {
  try {
    if (typeof req.body?.enabled !== 'boolean') {
      return res.status(400).json({ success: false, message: 'Choose whether seller mode should be enabled' });
    }
    const target = await users.findOne({ id: req.params.id });
    if (!target) return res.status(404).json({ success: false, message: 'User not found' });
    if (target.role !== 'user' && target.role !== 'seller') {
      return res.status(400).json({ success: false, message: 'Seller mode is only available for customer accounts' });
    }
    if (target.deletedAt) {
      return res.status(409).json({ success: false, message: 'Restore the account before changing seller mode' });
    }

    const enabled = req.body.enabled as boolean;
    const wasEnabled = await getSellerModeEnabled(target);
    if (wasEnabled !== enabled || target.sellerModeEnabled !== enabled) {
      await users.updateOne({ id: target.id }, { $set: { sellerModeEnabled: enabled } });
      await adminLogs.insertOne({
        id: uid(),
        action: enabled ? 'seller_mode_enabled' : 'seller_mode_disabled',
        performedBy: requestActorId(req),
        timestamp: new Date(),
        details: { targetUserId: target.id, via: 'crm', previousEnabled: wasEnabled },
      });
    }
    const updated = await users.findOne({ id: target.id });
    res.json({
      success: true,
      user: safeUser({ ...updated!, sellerModeEnabled: enabled }),
    });
  } catch (error) {
    console.error('CRM seller mode update failed:', error);
    res.status(500).json({ success: false, message: 'Could not update seller mode' });
  }
});

app.post('/api/admin/users/:id/account-view', adminMiddleware, async (req: any, res) => {
  try {
    const actor = await users.findOne({ id: req.user.userId });
    const target = await users.findOne({ id: req.params.id });
    if (!actor) return res.status(403).json({ success: false, message: 'Your staff profile could not be verified' });
    if (!target) return res.status(404).json({ success: false, message: 'User not found' });

    const reason = normalizeAccountViewReason(req.body?.reason);
    if (!reason) {
      return res.status(400).json({ success: false, message: 'Enter an account-access reason between 10 and 500 characters' });
    }
    if (!canEnterAccountView({
      actorId: actor.id,
      actorStaffRole: req.staffRole,
      actorAccessLevel: actor.accountViewAccess,
      target,
    })) {
      return res.status(403).json({ success: false, message: 'You do not have access to view this account' });
    }
    if (!supabaseAdmin) {
      return res.status(503).json({ success: false, message: 'Supabase Auth is not configured on the server' });
    }

    const { data: authData, error: authError } = await supabaseAdmin.auth.admin.getUserById(target.authUserId ?? target.id);
    if (authError) {
      console.error('Target account auth lookup failed before account view:', authError);
      return res.status(409).json({ success: false, message: 'This account has not completed sign-in setup' });
    }
    if (!authData.user) {
      return res.status(409).json({ success: false, message: 'This account has not completed sign-in setup' });
    }

    const accountView = createAccountViewToken(SUPABASE_SERVICE_ROLE_KEY, actor.id, target.id);
    await accountViewSessions.insertOne({
      id: accountView.sessionId,
      actorId: actor.id,
      targetId: target.id,
      issuedAt: accountView.issuedAt,
      expiresAt: Date.parse(accountView.expiresAt),
    });
    await adminLogs.insertOne({
      id: uid(),
      action: 'start_account_view',
      performedBy: actor.id,
      timestamp: new Date(),
      details: {
        targetUserId: target.id,
        targetRole: target.staffRole ?? target.role,
        reason,
        readOnly: true,
        expiresAt: accountView.expiresAt,
      },
    });

    res.json({
      success: true,
      token: accountView.token,
      expiresAt: accountView.expiresAt,
      user: safeUser({ ...target, sellerModeEnabled: await getSellerModeEnabled(target) }),
    });
  } catch (error) {
    console.error('Could not start account view:', error);
    res.status(500).json({ success: false, message: 'Could not start account view' });
  }
});

app.patch('/api/admin/users/:id/account-view-access', adminMiddleware, requirePermission('staff:manage'), async (req: any, res) => {
  try {
    const target = await users.findOne({ id: req.params.id });
    if (!target) return res.status(404).json({ success: false, message: 'User not found' });
    const isStaff = target.role === 'admin' || target.role === 'moderator' || Boolean(target.staffRole);
    if (!isStaff || target.staffRole === 'superadmin') {
      return res.status(400).json({ success: false, message: 'Account-view access can only be granted to non-superadmin staff accounts' });
    }
    const accessLevel = req.body?.accessLevel;
    if (accessLevel !== 'none' && accessLevel !== 'customers-sellers') {
      return res.status(400).json({ success: false, message: 'Choose a valid account-view access level' });
    }

    await users.updateOne({ id: target.id }, { $set: { accountViewAccess: accessLevel } });
    await adminLogs.insertOne({
      id: uid(),
      action: 'update_staff_account_view_access',
      performedBy: requestActorId(req),
      timestamp: new Date(),
      details: { targetUserId: target.id, accessLevel },
    });
    res.json({ success: true, accountViewAccess: accessLevel });
  } catch (error) {
    console.error('Could not update staff account-view access:', error);
    res.status(500).json({ success: false, message: 'Could not update staff account-view access' });
  }
});

app.post('/api/account-view/end', authMiddleware, async (req: any, res) => {
  if (!req.impersonation) {
    return res.status(400).json({ success: false, message: 'No account-view session is active' });
  }
  try {
    await accountViewSessions.updateOne(
      { id: req.impersonation.sessionId },
      { $set: { endedAt: Date.now() } },
    );
    await adminLogs.insertOne({
      id: uid(),
      action: 'end_account_view',
      performedBy: req.actorUserId,
      timestamp: new Date(),
      details: { targetUserId: req.user.userId, startedAt: req.impersonation.issuedAt },
    });
    res.json({ success: true });
  } catch (error) {
    console.error('Could not audit account-view exit:', error);
    res.status(500).json({ success: false, message: 'Could not record account-view exit' });
  }
});

app.patch('/api/admin/users/:id/profile', adminMiddleware, requirePermission('users:write'), async (req: any, res) => {
  try {
    const target = await users.findOne({ id: req.params.id });
    if (!target) return res.status(404).json({ success: false, message: 'User not found' });
    if (!canViewStaffAccount(req.staffRole, target)) return res.status(404).json({ success: false, message: 'User not found' });
    if (!canModifyStaffAccount(req.staffRole, target)) return res.status(403).json({ success: false, message: 'Staff profiles are read-only for your role' });
    const result = validateAdminAccountProfileUpdate(req.body);
    if (result.error || !result.updates) {
      return res.status(400).json({ success: false, message: result.error ?? 'Invalid profile update' });
    }
    if (typeof result.updates.storeSlug === 'string' && result.updates.storeSlug) {
      const duplicate = (await users.find().toArray()).find(user =>
        user.id !== target.id &&
        (user.storeSlug === result.updates?.storeSlug || user.id === result.updates?.storeSlug),
      );
      if (duplicate) return res.status(409).json({ success: false, message: 'That store URL is already taken' });
    }

    await users.updateOne({ id: target.id }, { $set: result.updates });
    const updated = await users.findOne({ id: target.id });
    if (!updated) throw new Error('Updated account could not be reloaded');
    await adminLogs.insertOne({
      id: uid(),
      action: 'update_admin_account_profile',
      performedBy: requestActorId(req),
      timestamp: new Date(),
      details: { targetUserId: target.id, fields: Object.keys(result.updates) },
    });
    res.json({ success: true, account: { id: updated.id, name: updated.name } });
  } catch (error) {
    console.error('Admin account profile update failed:', error);
    res.status(500).json({ success: false, message: 'Could not update account profile' });
  }
});

app.get('/api/admin/users/:id/crm-profile', adminMiddleware, requirePermission('users:crm'), async (req: any, res) => {
  try {
    const target = await users.findOne({ id: req.params.id });
    if (!target || !canViewStaffAccount(req.staffRole, target)) return res.status(404).json({ success: false, message: 'User not found' });
    const includePii = req.query.includePii === 'true';
    const mayViewPii = STAFF_ROLE_PERMISSIONS[req.staffRole as AdminStaffRole].includes('users:pii');
    if (includePii && !mayViewPii) {
      return res.status(403).json({ success: false, message: 'Permission required: users:pii' });
    }
    const [existingProfile, notes, tasks, accountListings, buyerOrders, sellerOrdersForAccount, interactions, tickets, restrictions, staff] = await Promise.all([
      req.impersonation
        ? crmProfiles.findOne({ userId: target.id }).then(profile => profile ?? defaultCrmProfile(target.id))
        : getOrCreateCrmProfile(target.id, requestActorId(req)),
      crmNotes.find({ userId: target.id }).sort({ createdAt: -1 }).limit(100).toArray(),
      crmTasks.find({ userId: target.id }).sort({ dueAt: 1 }).toArray(),
      listings.find({ userId: target.id }).toArray(),
      sellerOrders.find({ buyerId: target.id }).toArray(),
      sellerOrders.find({ sellerId: target.id }).toArray(),
      listingInteractions.find({ actorId: target.id }).toArray(),
      supportTickets.find({ userId: target.id }).toArray(),
      userRestrictions.find({ userId: target.id }).toArray(),
      getCrmStaffOptions(req.staffRole, req.user.userId),
    ]);
    const profile: CrmProfile = {
      ...defaultCrmProfile(target.id),
      ...existingProfile,
      segment: existingProfile?.segment ?? 'unassigned',
      tags: existingProfile?.tags ?? [],
      marketingConsent: existingProfile?.marketingConsent ?? 'unknown',
    };
    const staffNames = new Map(staff.map(member => [member.id, member.name]));
    const notesWithAuthors = await Promise.all(notes.map(async ({ createdBy, ...note }) => ({
      ...note,
      createdByName: staffNames.get(createdBy) ?? (req.staffRole === 'superadmin'
        ? (await users.findOne({ id: createdBy }))?.name ?? 'Former staff member'
        : 'Another staff member'),
    })));
    const { updatedBy, ...profileWithoutUpdater } = profile;
    const visibleProfile = {
      ...profileWithoutUpdater,
      ...(req.staffRole === 'superadmin' ? { updatedBy } : {}),
      ...(!profile.assignedTo || req.staffRole === 'superadmin' || profile.assignedTo === req.user.userId
        ? {}
        : { assignedTo: undefined, assignedToOtherStaff: true }),
    };
    res.json({
      success: true,
      account: maskAdminAccountPii(safeUser(target), includePii),
      profile: visibleProfile,
      notes: notesWithAuthors,
      tasks: tasks.map(({ assignedTo, createdBy, ...task }) => ({
        ...task,
        ...(req.staffRole === 'superadmin' ? { createdBy } : {}),
        ...(!assignedTo || req.staffRole === 'superadmin' || assignedTo === req.user.userId ? { assignedTo } : {}),
        ...(assignedTo && req.staffRole !== 'superadmin' && assignedTo !== req.user.userId
          ? { assignedToOtherStaff: true }
          : {}),
        assignedToName: assignedTo
          ? staffNames.get(assignedTo) ?? (req.staffRole === 'superadmin' ? 'Former staff member' : 'Assigned to another staff member')
          : 'Unassigned',
      })),
      staff,
      summary: {
        listings: accountListings.length,
        buyerOrders: buyerOrders.length,
        sellerOrders: sellerOrdersForAccount.length,
        marketplaceInteractions: interactions.length,
        supportTickets: tickets.length,
        activeRestrictions: restrictions.filter(item => item.status === 'active').length,
      },
    });
  } catch (error) {
    console.error('CRM account profile lookup failed:', error);
    res.status(500).json({ success: false, message: 'Could not load CRM account profile' });
  }
});

app.patch('/api/admin/users/:id/crm-profile', adminMiddleware, requirePermission('users:crm'), async (req: any, res) => {
  try {
    const target = await users.findOne({ id: req.params.id });
    if (!target || !canViewStaffAccount(req.staffRole, target)) return res.status(404).json({ success: false, message: 'User not found' });
    if (!canModifyStaffAccount(req.staffRole, target)) return res.status(403).json({ success: false, message: 'Staff CRM profiles are read-only for your role' });
    const body = req.body as Record<string, unknown>;
    const update: Partial<CrmProfile> = {};
    if (Object.hasOwn(body, 'segment')) {
      if (typeof body.segment !== 'string' || !CRM_SEGMENTS.includes(body.segment as CrmSegment)) {
        return res.status(400).json({ success: false, message: 'Choose a valid customer segment' });
      }
      update.segment = body.segment as CrmSegment;
    }
    if (Object.hasOwn(body, 'tags')) {
      const tags = normalizeCrmTags(body.tags);
      if (!tags) return res.status(400).json({ success: false, message: 'Use up to 12 text tags, each no longer than 32 characters' });
      update.tags = tags;
    }
    if (Object.hasOwn(body, 'assignedTo')) {
      if (body.assignedTo === null || body.assignedTo === '') {
        update.assignedTo = undefined;
      } else if (typeof body.assignedTo === 'string') {
        const staff = await users.findOne({ id: body.assignedTo });
        const validRoles: readonly AdminStaffRole[] = VALID_ADMIN_STAFF_ROLES;
        if (!staff || staff.deletedAt || !((staff.role === 'admin' && validRoles.includes(staff.staffRole as AdminStaffRole)) || staff.role === 'moderator')) {
          return res.status(400).json({ success: false, message: 'Assign the account to an active staff member' });
        }
        if (!canAssignToStaff(req.staffRole, req.user.userId, staff.id)) {
          return res.status(403).json({ success: false, message: 'You may only assign accounts to yourself or leave them unassigned' });
        }
        update.assignedTo = staff.id;
      } else {
        return res.status(400).json({ success: false, message: 'Choose a valid account owner' });
      }
    }
    if (Object.hasOwn(body, 'marketingConsent')) {
      if (!['unknown', 'opted-in', 'opted-out'].includes(String(body.marketingConsent))) {
        return res.status(400).json({ success: false, message: 'Choose a valid communication preference' });
      }
      update.marketingConsent = body.marketingConsent as CrmConsent;
      const evidence = typeof body.consentEvidence === 'string' ? body.consentEvidence.trim().slice(0, 500) : '';
      if (update.marketingConsent === 'opted-in' && evidence.length < 3) {
        return res.status(400).json({ success: false, message: 'Record where documented opt-in consent was obtained' });
      }
      update.consentEvidence = update.marketingConsent === 'unknown' ? undefined : evidence;
      update.consentUpdatedAt = new Date().toISOString();
    } else if (Object.hasOwn(body, 'consentEvidence')) {
      return res.status(400).json({ success: false, message: 'Communication preference must be updated with its consent evidence' });
    }
    if (!Object.keys(update).length) {
      return res.status(400).json({ success: false, message: 'No valid CRM profile fields were provided' });
    }
    const previous = await getOrCreateCrmProfile(target.id, req.user.userId);
    const now = new Date().toISOString();
    const next: CrmProfile = {
      ...previous,
      ...update,
      id: target.id,
      userId: target.id,
      updatedAt: now,
      updatedBy: req.user.userId,
    };
    if (Object.hasOwn(body, 'marketingConsent') && next.marketingConsent !== 'opted-in') {
      next.consentEvidence = update.consentEvidence;
    }
    const profileSet = Object.fromEntries(Object.entries(next).filter(([, value]) => value !== undefined));
    const profileUnset = {
      ...(Object.hasOwn(body, 'assignedTo') && update.assignedTo === undefined ? { assignedTo: '' } : {}),
      ...(Object.hasOwn(body, 'marketingConsent') && update.consentEvidence === undefined ? { consentEvidence: '' } : {}),
    };
    await crmProfiles.updateOne({ id: target.id }, {
      $set: profileSet,
      ...(Object.keys(profileUnset).length ? { $unset: profileUnset } : {}),
    });
    await adminLogs.insertOne({
      id: uid(),
      action: 'update_crm_profile',
      performedBy: requestActorId(req),
      timestamp: new Date(),
      details: { targetUserId: target.id, fields: Object.keys(update) },
    });
    const { updatedBy, ...visibleNext } = next;
    res.json({
      success: true,
      profile: {
        ...visibleNext,
        ...(req.staffRole === 'superadmin' ? { updatedBy } : {}),
        ...(!next.assignedTo || req.staffRole === 'superadmin' || next.assignedTo === req.user.userId
          ? {}
          : { assignedTo: undefined, assignedToOtherStaff: true }),
      },
    });
  } catch (error) {
    console.error('CRM account profile update failed:', error);
    res.status(500).json({ success: false, message: 'Could not update CRM account profile' });
  }
});

app.post('/api/admin/users/:id/crm-notes', adminMiddleware, requirePermission('users:crm'), async (req: any, res) => {
  try {
    const target = await users.findOne({ id: req.params.id });
    if (!target || !canViewStaffAccount(req.staffRole, target)) return res.status(404).json({ success: false, message: 'User not found' });
    if (!canModifyStaffAccount(req.staffRole, target)) return res.status(403).json({ success: false, message: 'Staff CRM profiles are read-only for your role' });
    const content = typeof req.body.content === 'string' ? req.body.content.trim() : '';
    if (!content || content.length > 2000) {
      return res.status(400).json({ success: false, message: 'A note between 1 and 2,000 characters is required' });
    }
    const note: CrmNote = {
      id: uid(),
      userId: target.id,
      content,
      createdBy: req.user.userId,
      createdAt: new Date().toISOString(),
    };
    await crmNotes.insertOne(note);
    await adminLogs.insertOne({
      id: uid(),
      action: 'add_crm_note',
      performedBy: requestActorId(req),
      timestamp: new Date(),
      details: { targetUserId: target.id, noteId: note.id },
    });
    res.status(201).json({ success: true, note });
  } catch (error) {
    console.error('CRM note creation failed:', error);
    res.status(500).json({ success: false, message: 'Could not save CRM note' });
  }
});

app.post('/api/admin/crm/tasks', adminMiddleware, requirePermission('users:crm'), async (req: any, res) => {
  try {
    const { userId, title, description, dueAt, assignedTo } = req.body;
    if (typeof userId !== 'string' || typeof title !== 'string' || title.trim().length < 3 || title.trim().length > 120) {
      return res.status(400).json({ success: false, message: 'Choose an account and provide a task title of 3 to 120 characters' });
    }
    if (typeof dueAt !== 'string' || !Number.isFinite(Date.parse(dueAt))) {
      return res.status(400).json({ success: false, message: 'Provide a valid follow-up date and time' });
    }
    if (assignedTo !== undefined && assignedTo !== null && typeof assignedTo !== 'string') {
      return res.status(400).json({ success: false, message: 'Choose a valid staff owner' });
    }
    const requestedOwnerId = typeof assignedTo === 'string' ? assignedTo.trim() : '';
    const [target, owner] = await Promise.all([
      users.findOne({ id: userId }),
      requestedOwnerId ? users.findOne({ id: requestedOwnerId }) : Promise.resolve(null),
    ]);
    if (!target || !canViewStaffAccount(req.staffRole, target)) return res.status(404).json({ success: false, message: 'User not found' });
    if (!canModifyStaffAccount(req.staffRole, target)) return res.status(403).json({ success: false, message: 'Staff CRM records are read-only for your role' });
    const validRoles: readonly AdminStaffRole[] = VALID_ADMIN_STAFF_ROLES;
    if (requestedOwnerId && (!owner || owner.deletedAt || !((owner.role === 'admin' && validRoles.includes(owner.staffRole as AdminStaffRole)) || owner.role === 'moderator'))) {
      return res.status(400).json({ success: false, message: 'Assign the follow-up to an active staff member' });
    }
    if (!canAssignToStaff(req.staffRole, req.user.userId, owner?.id ?? null)) {
      return res.status(403).json({ success: false, message: 'You may only assign follow-ups to yourself or leave them unassigned' });
    }
    if (typeof description !== 'undefined' && (typeof description !== 'string' || description.length > 1000)) {
      return res.status(400).json({ success: false, message: 'Task details must be 1,000 characters or fewer' });
    }
    const now = new Date().toISOString();
    const task: CrmTask = {
      id: uid(),
      userId: target.id,
      title: title.trim(),
      ...(typeof description === 'string' && description.trim() ? { description: description.trim() } : {}),
      dueAt: new Date(dueAt).toISOString(),
      ...(owner ? { assignedTo: owner.id } : {}),
      status: 'open',
      createdBy: req.user.userId,
      createdAt: now,
    };
    await crmTasks.insertOne(task);
    await adminLogs.insertOne({
      id: uid(),
      action: 'create_crm_follow_up',
      performedBy: requestActorId(req),
      timestamp: new Date(),
      details: { targetUserId: target.id, taskId: task.id, dueAt: task.dueAt, assignedTo: owner?.id ?? null },
    });
    res.status(201).json({ success: true, task });
  } catch (error) {
    console.error('CRM follow-up creation failed:', error);
    res.status(500).json({ success: false, message: 'Could not create CRM follow-up' });
  }
});

app.patch('/api/admin/crm/tasks/:id', adminMiddleware, requirePermission('users:crm'), async (req: any, res) => {
  try {
    const task = await crmTasks.findOne({ id: req.params.id });
    if (!task) return res.status(404).json({ success: false, message: 'Follow-up not found' });
    if (!canAssignToStaff(req.staffRole, req.user.userId, task.assignedTo ?? null)) {
      return res.status(404).json({ success: false, message: 'Follow-up not found' });
    }
    const target = await users.findOne({ id: task.userId });
    if (!target || !canViewStaffAccount(req.staffRole, target)) {
      return res.status(404).json({ success: false, message: 'Follow-up not found' });
    }
    if (!canModifyStaffAccount(req.staffRole, target)) {
      return res.status(403).json({ success: false, message: 'Staff CRM records are read-only for your role' });
    }
    const update: Partial<CrmTask> = {};
    if (Object.hasOwn(req.body, 'status')) {
      if (!['open', 'completed', 'canceled'].includes(String(req.body.status))) {
        return res.status(400).json({ success: false, message: 'Choose a valid follow-up status' });
      }
      update.status = req.body.status;
      update.completedAt = update.status === 'completed' ? new Date().toISOString() : undefined;
    }
    if (Object.hasOwn(req.body, 'dueAt')) {
      if (typeof req.body.dueAt !== 'string' || !Number.isFinite(Date.parse(req.body.dueAt))) {
        return res.status(400).json({ success: false, message: 'Provide a valid follow-up date and time' });
      }
      update.dueAt = new Date(req.body.dueAt).toISOString();
    }
    if (!Object.keys(update).length) {
      return res.status(400).json({ success: false, message: 'Provide a status or due date to update' });
    }
    const next = { ...task, ...update };
    await crmTasks.updateOne({ id: task.id }, {
      $set: Object.fromEntries(Object.entries(update).filter(([, value]) => value !== undefined)),
      ...(update.completedAt === undefined && update.status ? { $unset: { completedAt: '' } } : {}),
    });
    await adminLogs.insertOne({
      id: uid(),
      action: 'update_crm_follow_up',
      performedBy: requestActorId(req),
      timestamp: new Date(),
      details: { targetUserId: task.userId, taskId: task.id, status: next.status },
    });
    const { assignedTo, ...visibleTask } = next;
    res.json({
      success: true,
      task: {
        ...visibleTask,
        ...(assignedTo && (req.staffRole === 'superadmin' || assignedTo === req.user.userId) ? { assignedTo } : {}),
        ...(assignedTo && req.staffRole !== 'superadmin' && assignedTo !== req.user.userId
          ? { assignedToOtherStaff: true }
          : {}),
      },
    });
  } catch (error) {
    console.error('CRM follow-up update failed:', error);
    res.status(500).json({ success: false, message: 'Could not update CRM follow-up' });
  }
});

app.patch('/api/admin/crm/profiles/bulk', adminMiddleware, requirePermission('users:crm'), async (req: any, res) => {
  try {
    const userIds = uniqueStringIds(req.body.userIds);
    if (!userIds.length || userIds.length > 100) {
      return res.status(400).json({ success: false, message: 'Select between 1 and 100 accounts for a bulk update' });
    }
    const body = req.body as Record<string, unknown>;
    const segment = body.segment;
    if (typeof segment !== 'undefined' && (typeof segment !== 'string' || !CRM_SEGMENTS.includes(segment as CrmSegment))) {
      return res.status(400).json({ success: false, message: 'Choose a valid customer segment' });
    }
    const tag = typeof body.tag === 'string' ? body.tag.trim().replace(/\s+/g, ' ').toLocaleLowerCase() : '';
    const tagAction = body.tagAction;
    if (typeof tagAction !== 'undefined' && (!tag || tag.length > 32 || !['add', 'remove'].includes(String(tagAction)))) {
      return res.status(400).json({ success: false, message: 'Provide a valid tag and add/remove action' });
    }
    const ownerId = body.assignedTo;
    if (typeof ownerId !== 'undefined' && ownerId !== null && typeof ownerId !== 'string') {
      return res.status(400).json({ success: false, message: 'Choose a valid staff owner' });
    }
    if (typeof ownerId === 'string') {
      const owner = await users.findOne({ id: ownerId });
      const validRoles: readonly AdminStaffRole[] = VALID_ADMIN_STAFF_ROLES;
      if (!owner || owner.deletedAt || !((owner.role === 'admin' && validRoles.includes(owner.staffRole as AdminStaffRole)) || owner.role === 'moderator')) {
        return res.status(400).json({ success: false, message: 'Assign accounts to an active staff member' });
      }
      if (!canAssignToStaff(req.staffRole, req.user.userId, owner.id)) {
        return res.status(403).json({ success: false, message: 'You may only assign accounts to yourself or leave them unassigned' });
      }
    }
    if (typeof segment === 'undefined' && typeof tagAction === 'undefined' && typeof ownerId === 'undefined') {
      return res.status(400).json({ success: false, message: 'Choose a segment, tag, or owner change' });
    }
    const modifiedIds: string[] = [];
    const failedIds: string[] = [];
    const tagLimitIds: string[] = [];
    const now = new Date().toISOString();
    for (const userId of userIds) {
      const target = await users.findOne({ id: userId });
      if (!target || !canViewStaffAccount(req.staffRole, target) || !canModifyStaffAccount(req.staffRole, target)) {
        failedIds.push(userId);
        continue;
      }
      const profile = await getOrCreateCrmProfile(userId, req.user.userId);
      const update: Partial<CrmProfile> = { updatedAt: now, updatedBy: req.user.userId };
      if (typeof segment === 'string') update.segment = segment as CrmSegment;
      if (typeof tagAction === 'string') {
        const tags = new Set<string>(profile.tags ?? []);
        if (tagAction === 'add' && !tags.has(tag) && tags.size >= 12) {
          failedIds.push(userId);
          tagLimitIds.push(userId);
          continue;
        }
        if (tagAction === 'add') tags.add(tag);
        else tags.delete(tag);
        update.tags = [...tags];
      }
      if (ownerId === null) update.assignedTo = undefined;
      else if (typeof ownerId === 'string') update.assignedTo = ownerId;
      await crmProfiles.updateOne({ id: profile.id }, {
        $set: Object.fromEntries(Object.entries(update).filter(([, value]) => value !== undefined)),
        ...(update.assignedTo === undefined && ownerId === null ? { $unset: { assignedTo: '' } } : {}),
      });
      modifiedIds.push(userId);
    }
    await adminLogs.insertOne({
      id: uid(),
      action: 'bulk_update_crm_profiles',
      performedBy: requestActorId(req),
      timestamp: new Date(),
      details: { modifiedIds, failedIds, segment, tagAction, tag, assignedTo: ownerId },
    });
    res.status(failedIds.length ? 207 : 200).json({
      success: failedIds.length === 0,
      modifiedIds,
      failedIds,
      tagLimitIds,
    });
  } catch (error) {
    console.error('CRM bulk update failed:', error);
    res.status(500).json({ success: false, message: 'Could not update selected CRM accounts' });
  }
});

app.post('/api/admin/crm/outreach', adminMiddleware, requirePermission('users:outreach'), async (req: any, res) => {
  try {
    if (!(await isFeatureEnabled('messaging'))) {
      return res.status(403).json({ success: false, message: 'In-app messaging is currently disabled' });
    }
    const userIds = uniqueStringIds(req.body.userIds);
    const content = typeof req.body.content === 'string' ? req.body.content.trim() : '';
    if (!userIds.length || userIds.length > 100 || content.length < 1 || content.length > 2000) {
      return res.status(400).json({ success: false, message: 'Select 1–100 accounts and provide a message up to 2,000 characters' });
    }
    const campaignId = typeof req.body.campaignId === 'string' && /^[a-zA-Z0-9_-]{1,80}$/.test(req.body.campaignId)
      ? req.body.campaignId
      : uid();
    const sentIds: string[] = [];
    const skippedIds: string[] = [];
    const failedIds: string[] = [];
    for (const userId of userIds) {
      try {
        const [recipient, profile] = await Promise.all([
          users.findOne({ id: userId }),
          crmProfiles.findOne({ userId }),
        ]);
        if (!recipient || !canViewStaffAccount(req.staffRole, recipient) ||
            !canModifyStaffAccount(req.staffRole, recipient) ||
            recipient.deletedAt || profile?.marketingConsent !== 'opted-in' || !profile.consentEvidence?.trim()) {
          skippedIds.push(userId);
          continue;
        }
        const chatId = [req.user.userId, recipient.id].sort().join('-');
        const messageId = `crm_${campaignId}_${recipient.id}`;
        const existing = await messages.findOne({ id: messageId });
        if (existing) {
          if (existing.senderId !== req.user.userId || existing.chatId !== chatId) {
            return res.status(409).json({ success: false, message: 'Campaign identifier conflicts with an existing message' });
          }
          sentIds.push(userId);
          continue;
        }
        const message: Message = {
          id: messageId,
          chatId,
          senderId: req.user.userId,
          recipientId: recipient.id,
          participantIds: [req.user.userId, recipient.id],
          content,
          timestamp: new Date().toISOString(),
          status: 'sent',
        };
        await messages.insertOne(message);
        socketServer?.to(chatId).emit('new-message', { ...message, roomId: chatId });
        sentIds.push(userId);
      } catch (error) {
        console.error(`CRM outreach message failed for account ${userId}:`, error);
        failedIds.push(userId);
      }
    }
    await adminLogs.insertOne({
      id: uid(),
      action: 'send_consent_based_crm_outreach',
      performedBy: requestActorId(req),
      timestamp: new Date(),
      details: { campaignId, sentIds, skippedIds, failedIds, contentLength: content.length },
    });
    res.status(failedIds.length ? 207 : 200).json({
      success: failedIds.length === 0,
      sentIds,
      skippedIds,
      failedIds,
      campaignId,
    });
  } catch (error) {
    console.error('Consent-based CRM outreach failed:', error);
    res.status(500).json({ success: false, message: 'Could not send CRM outreach' });
  }
});

app.patch('/api/admin/users/:id/role', adminMiddleware, requirePermission('staff:manage'), async (req: any, res) => {
  try {
    const target = await users.findOne({ id: req.params.id });
    if (!target) return res.status(404).json({ message: 'User not found' });
    if (target.id === req.user.userId) return res.status(400).json({ message: 'You cannot change your own access level' });
    if (target.deletedAt) return res.status(409).json({ message: 'Restore the account before changing staff access' });

    const { role, staffRole } = req.body;
    const validStaffRoles = VALID_ADMIN_STAFF_ROLES;
    let nextStaffRole: AdminStaffRole | null = null;
    if (role === 'user') {
      if (target.role === 'admin' && !target.staffRole) {
        return res.status(409).json({ message: 'Legacy administrator access cannot be removed through this action' });
      }
      if (target.staffRole === 'superadmin' &&
          (await users.countDocuments({ role: 'admin', staffRole: 'superadmin' })) <= 1) {
        return res.status(409).json({ message: 'The last superadmin cannot be removed through this action' });
      }
      await users.updateOne({ id: target.id }, { $set: { role: 'user' }, $unset: { staffRole: '' } });
    } else {
      nextStaffRole = staffRole ?? (validStaffRoles.includes(role) ? role : undefined);
      if (!nextStaffRole || !validStaffRoles.includes(nextStaffRole)) return res.status(400).json({ message: 'Invalid staff role' });
      if (target.staffRole === 'superadmin' && nextStaffRole !== 'superadmin' &&
          (await users.countDocuments({ role: 'admin', staffRole: 'superadmin' })) <= 1) {
        return res.status(409).json({ message: 'The last superadmin cannot be demoted' });
      }
      if (target.staffRole === 'superadmin' && req.staffRole !== 'superadmin') {
        return res.status(403).json({ message: 'Only a superadmin can change superadmin access' });
      }
      await users.updateOne({ id: target.id }, { $set: { role: 'admin', staffRole: nextStaffRole } });
    }
    await adminLogs.insertOne({
      id: uid(),
      action: 'update_user_role',
      performedBy: requestActorId(req),
      timestamp: new Date(),
      details: { targetUserId: req.params.id, previousRole: target.role, previousStaffRole: target.staffRole ?? null, role, staffRole: nextStaffRole },
    });
    res.json({ success: true });
  } catch (err: any) { res.status(500).json({ message: err.message }); }
});

app.post('/api/admin/users/:id/deactivate', adminMiddleware, requirePermission('users:deactivate'), async (req: any, res) => {
  try {
    const target = await users.findOne({ id: req.params.id });
    if (!target) return res.status(404).json({ message: 'User not found' });
    if (target.id === req.user.userId) return res.status(400).json({ message: 'You cannot deactivate your own account' });
    if (target.staffRole === 'superadmin' || (target.role === 'admin' && !target.staffRole)) {
      return res.status(400).json({ message: 'Superadmin and unassigned admin accounts cannot be deactivated through this action' });
    }
    if (target.deletedAt) return res.status(409).json({ message: 'This account is already deactivated' });
    const deletedAt = new Date().toISOString();
    await users.updateOne({ id: target.id }, { $set: { deletedAt, deletedBy: req.user.userId } });
    await adminLogs.insertOne({
      id: uid(),
      action: 'deactivate_user',
      performedBy: requestActorId(req),
      timestamp: new Date(),
      details: { targetUserId: target.id, previousRole: target.role, previousStaffRole: target.staffRole ?? null },
    });
    res.json({ success: true, deletedAt });
  } catch (err: any) { res.status(500).json({ message: err.message }); }
});

app.post('/api/admin/users/:id/restore', adminMiddleware, requirePermission('users:deactivate'), async (req: any, res) => {
  try {
    const target = await users.findOne({ id: req.params.id });
    if (!target) return res.status(404).json({ message: 'User not found' });
    if (!target.deletedAt) return res.status(409).json({ message: 'This account is already active' });

    await users.updateOne({ id: target.id }, { $unset: { deletedAt: '', deletedBy: '' } });
    await adminLogs.insertOne({
      id: uid(),
      action: 'restore_user',
      performedBy: requestActorId(req),
      timestamp: new Date(),
      details: { targetUserId: target.id },
    });
    res.json({ success: true });
  } catch (err: any) { res.status(500).json({ message: err.message }); }
});

app.post('/api/admin/users/:id/restrict', adminMiddleware, requirePermission('users:ban'), async (req: any, res) => {
  try {
    const { type, reason, endDate } = req.body;
    if (!['ban', 'suspend', 'restrict'].includes(type) || typeof reason !== 'string' || reason.trim().length < 10) {
      return res.status(400).json({ message: 'Provide a valid restriction type and a reason of at least 10 characters' });
    }
    const target = await users.findOne({ id: req.params.id });
    if (!target || !canViewStaffAccount(req.staffRole, target)) return res.status(404).json({ message: 'User not found' });
    if (target.deletedAt) return res.status(409).json({ message: 'Cannot restrict a deactivated account' });
    let expiration: Date | undefined;
    if (type !== 'ban') {
      expiration = new Date(endDate);
      if (!endDate || Number.isNaN(expiration.getTime()) || expiration <= new Date()) {
        return res.status(400).json({ message: 'A future end date is required for temporary restrictions' });
      }
    }
    const restriction: UserRestriction = {
      id: uid(),
      userId: target.id,
      type,
      reason: reason.trim().slice(0, 1000),
      status: 'active',
      createdBy: req.user.userId,
      createdAt: new Date(),
      startDate: new Date(),
      ...(expiration ? { endDate: expiration, expiresAt: expiration } : {}),
    };
    await userRestrictions.insertOne(restriction);
    await adminLogs.insertOne({ id: uid(), action: 'restrict_user', performedBy: requestActorId(req), timestamp: new Date(), details: { targetUserId: req.params.id, restriction } });
    res.json({ success: true, restriction });
  } catch (err: any) { res.status(500).json({ message: err.message }); }
});

app.get('/api/admin/users/:id/restrictions', adminMiddleware, requirePermission('users:ban'), async (req: any, res) => {
  try {
    const target = await users.findOne({ id: req.params.id });
    if (!target || !canViewStaffAccount(req.staffRole, target)) {
      return res.status(404).json({ success: false, message: 'User not found' });
    }
    const restrictions = await userRestrictions.find({ userId: req.params.id }).toArray();
    const presentRestrictions = restrictions.map(restriction => {
      const endDate = restriction.endDate ?? restriction.expiresAt;
      const isExpired = restriction.status === 'active' && endDate && new Date(endDate).getTime() <= Date.now();
      return { ...restriction, endDate, status: isExpired ? 'expired' : restriction.status };
    });
    res.json({ success: true, restrictions: presentRestrictions });
  } catch (err: any) { res.status(500).json({ message: err.message }); }
});

app.get('/api/account/restrictions', authMiddleware, async (req: any, res) => {
  try {
    const restrictions = await userRestrictions.find({ userId: req.user.userId }).sort({ createdAt: -1 }).toArray();
    res.json({
      success: true,
      restrictions: restrictions.map(restriction => {
        const endDate = restriction.endDate ?? restriction.expiresAt;
        const isExpired = restriction.status === 'active' && endDate && Date.parse(String(endDate)) <= Date.now();
        return {
          id: restriction.id,
          type: restriction.type,
          reason: restriction.reason,
          status: isExpired ? 'expired' : restriction.status,
          startDate: restriction.startDate ?? restriction.createdAt,
          endDate,
          appeal: restriction.appeal,
        };
      }),
    });
  } catch (error) {
    console.error('Account restriction lookup failed:', error);
    res.status(500).json({ success: false, message: 'Could not load account restrictions' });
  }
});

app.post('/api/account/restrictions/:id/appeals', authMiddleware, async (req: any, res) => {
  try {
    const reason = typeof req.body?.reason === 'string' ? req.body.reason.trim() : '';
    if (reason.length < 20 || reason.length > 2000) {
      return res.status(400).json({ success: false, message: 'An appeal explanation between 20 and 2,000 characters is required' });
    }
    const restriction = await userRestrictions.findOne({ id: req.params.id, userId: req.user.userId });
    if (!restriction) return res.status(404).json({ success: false, message: 'Restriction not found' });
    const endsAt = restriction.endDate ?? restriction.expiresAt;
    if (restriction.status !== 'active' || (endsAt && Date.parse(String(endsAt)) <= Date.now())) {
      return res.status(409).json({ success: false, message: 'Only active restrictions can be appealed' });
    }
    if (restriction.appeal) {
      return res.status(409).json({ success: false, message: 'An appeal has already been submitted for this restriction' });
    }
    const appeal = {
      id: uid(),
      reason,
      status: 'pending' as const,
      submittedAt: new Date(),
    };
    await userRestrictions.updateOne({ id: restriction.id }, { $set: { appeal } });
    res.status(201).json({ success: true, appeal });
  } catch (error) {
    console.error('Restriction appeal submission failed:', error);
    res.status(500).json({ success: false, message: 'Could not submit the restriction appeal' });
  }
});

app.get('/api/admin/restrictions', adminMiddleware, requirePermission('users:ban'), async (req: any, res) => {
  try {
    const allRestrictions = await userRestrictions.find().sort({ createdAt: -1 }).toArray();
    const userIds = [...new Set(allRestrictions.map(restriction => restriction.userId))];
    const restrictedUsers = await users.find({ id: { $in: userIds } }, { projection: { id: 1, name: 1, role: 1, staffRole: 1 } }).toArray();
    const visibleUsers = filterVisibleAccounts(req.staffRole, restrictedUsers);
    const visibleUserIds = new Set(visibleUsers.map(user => user.id));
    const restrictions = allRestrictions.filter(restriction => visibleUserIds.has(restriction.userId));
    const names = new Map(restrictedUsers.map(user => [user.id, user.name]));
    res.json({ success: true, restrictions: restrictions.map(restriction => {
      const endDate = restriction.endDate ?? restriction.expiresAt;
      const isExpired = restriction.status === 'active' && endDate && new Date(endDate).getTime() <= Date.now();
      return { ...restriction, endDate, status: isExpired ? 'expired' : restriction.status, userName: names.get(restriction.userId) ?? 'Deleted user' };
    }) });
  } catch (err: any) { res.status(500).json({ message: err.message }); }
});

app.patch('/api/admin/restrictions/:id/lift', adminMiddleware, requirePermission('users:ban'), async (req: any, res) => {
  try {
    const restriction = await userRestrictions.findOne({ id: req.params.id });
    if (!restriction) return res.status(404).json({ message: 'Restriction not found' });
    const target = await users.findOne({ id: restriction.userId });
    if (!target || !canViewStaffAccount(req.staffRole, target)) return res.status(404).json({ message: 'Restriction not found' });
    await userRestrictions.updateOne({ id: req.params.id }, { $set: { status: 'lifted', liftedAt: new Date(), liftedBy: req.user.userId } });
    await adminLogs.insertOne({ id: uid(), action: 'lift_restriction', performedBy: requestActorId(req), timestamp: new Date(), details: { restrictionId: req.params.id, userId: restriction.userId } });
    res.json({ success: true });
  } catch (err: any) { res.status(500).json({ message: err.message }); }
});

app.patch('/api/admin/restrictions/:id/appeal', adminMiddleware, requirePermission('users:ban'), async (req: any, res) => {
  try {
    const { decision } = req.body ?? {};
    const decisionNote = typeof req.body?.decisionNote === 'string' ? req.body.decisionNote.trim() : '';
    if (!['granted', 'denied'].includes(decision) || decisionNote.length < 10 || decisionNote.length > 1000) {
      return res.status(400).json({ success: false, message: 'Choose a decision and provide a 10 to 1,000 character review note' });
    }
    const restriction = await userRestrictions.findOne({ id: req.params.id });
    if (!restriction) return res.status(404).json({ success: false, message: 'Restriction not found' });
    const target = await users.findOne({ id: restriction.userId });
    if (!target || !canViewStaffAccount(req.staffRole, target)) {
      return res.status(404).json({ success: false, message: 'Restriction not found' });
    }
    if (restriction.appeal?.status !== 'pending') {
      return res.status(409).json({ success: false, message: 'This restriction has no pending appeal' });
    }
    const reviewedAt = new Date();
    const appeal = {
      ...restriction.appeal,
      status: decision as 'granted' | 'denied',
      reviewedAt,
      reviewedBy: req.user.userId,
      decisionNote,
    };
    const restrictionUpdate = decision === 'granted'
      ? { status: 'lifted', liftedAt: reviewedAt, liftedBy: req.user.userId, appeal }
      : { appeal };
    await userRestrictions.updateOne({ id: restriction.id }, { $set: restrictionUpdate });
    await adminLogs.insertOne({
      id: uid(),
      action: `restriction_appeal_${decision}`,
      performedBy: requestActorId(req),
      timestamp: reviewedAt,
      details: { restrictionId: restriction.id, userId: restriction.userId, decisionNote },
    });
    res.json({ success: true, restriction: { ...restriction, ...restrictionUpdate } });
  } catch (error) {
    console.error('Restriction appeal review failed:', error);
    res.status(500).json({ success: false, message: 'Could not record the appeal decision' });
  }
});

app.get('/api/admin/logs', adminMiddleware, requirePermission('system:audit_logs'), async (req: any, res) => {
  try {
    const actorFilter = typeof req.query.actor === 'string' ? req.query.actor.trim().toLowerCase() : '';
    const actionFilter = typeof req.query.action === 'string' ? req.query.action.trim().toLowerCase() : '';
    const fromMs = typeof req.query.from === 'string' && req.query.from ? Date.parse(req.query.from) : NaN;
    const toMs = typeof req.query.to === 'string' && req.query.to ? Date.parse(`${req.query.to}T23:59:59.999Z`) : NaN;
    const hiddenIds = await getHiddenAccountIds(req.staffRole);
    const rawLogs = await adminLogs.find().sort({ timestamp: -1 }).toArray();
    const filtered = rawLogs
      .filter(log => !logReferencesHiddenAccount(log, hiddenIds))
      .filter(log => !actorFilter || String(log.performedBy ?? '').toLowerCase().includes(actorFilter))
      .filter(log => !actionFilter || String(log.action ?? '').toLowerCase().includes(actionFilter))
      .filter(log => {
        const ts = new Date(log.timestamp).getTime();
        if (Number.isFinite(fromMs) && ts < fromMs) return false;
        if (Number.isFinite(toMs) && ts > toMs) return false;
        return true;
      });
    const paged = paginateItems(filtered, req.query.page, req.query.limit, 100, 500);
    res.json({ success: true, logs: paged.items, total: paged.total, page: paged.page, pageCount: paged.pageCount });
  } catch (err: any) { res.status(500).json({ message: err.message }); }
});

app.post('/api/admin/logs', adminMiddleware, requirePermission('system:audit_logs'), async (req: any, res) => {
  try {
    const { action, details } = req.body;
    const log: AdminLog = { id: uid(), action, performedBy: requestActorId(req), timestamp: new Date(), details: details || {} };
    await adminLogs.insertOne(log);
    res.json({ success: true, log });
  } catch (err: any) { res.status(500).json({ message: err.message }); }
});

app.get('/api/admin/features', adminMiddleware, requirePermission('system:flags'), async (req: any, res) => {
  try {
    const flags = await featureFlags.find().toArray();
    const hiddenIds = await getHiddenAccountIds(req.staffRole);
    res.json({
      success: true,
      features: flags.map(flag => ({
        ...flag,
        ...(typeof flag.modifiedBy === 'string' && hiddenIds.has(flag.modifiedBy) ? { modifiedBy: undefined } : {}),
        ...(Array.isArray(flag.targetUsers) ? { targetUsers: flag.targetUsers.filter((id: string) => !hiddenIds.has(id)) } : {}),
      })),
    });
  } catch (err: any) { res.status(500).json({ message: err.message }); }
});

app.post('/api/admin/features/:name', adminMiddleware, requirePermission('system:flags'), async (req: any, res) => {
  try {
    const { name } = req.params;
    const { enabled, scope, targetUsers } = req.body;
    if (!name || typeof enabled !== 'boolean') {
      return res.status(400).json({ success: false, message: 'Feature name and boolean enabled value are required' });
    }
    if (scope !== undefined && !['global', 'user'].includes(scope)) {
      return res.status(400).json({ success: false, message: 'Feature scope must be global or user' });
    }
    if (targetUsers !== undefined && (!Array.isArray(targetUsers) || targetUsers.some((id: unknown) => typeof id !== 'string'))) {
      return res.status(400).json({ success: false, message: 'targetUsers must be an array of user IDs' });
    }
    let visibleTargetUsers: string[] = Array.isArray(targetUsers) ? targetUsers : [];
    if (req.staffRole !== 'superadmin') {
      const hiddenIds = await getHiddenAccountIds(req.staffRole);
      if (visibleTargetUsers.some(id => hiddenIds.has(id))) {
        return res.status(403).json({ success: false, message: 'Superadmin accounts cannot be targeted' });
      }
      const existing = await featureFlags.findOne({ name });
      const preservedHiddenTargets = (existing?.targetUsers ?? []).filter((id: string) => hiddenIds.has(id));
      visibleTargetUsers = [...new Set([...visibleTargetUsers, ...preservedHiddenTargets])];
    }
    const existingFlag = await featureFlags.findOne({ name });
    const previousEnabled = existingFlag?.enabled ?? true;
    await featureFlags.updateOne(
      { name },
      { $set: { name, enabled, scope: scope || 'global', targetUsers: visibleTargetUsers, lastModified: new Date(), modifiedBy: req.user.userId } },
      { upsert: true }
    );
    await adminLogs.insertOne({
      id: uid(),
      action: 'toggle_feature',
      performedBy: requestActorId(req),
      timestamp: new Date(),
      details: {
        name,
        enabled,
        diff: previousEnabled !== enabled ? [{ field: 'enabled', before: previousEnabled, after: enabled }] : [],
      },
    });
    res.json({ success: true });
  } catch (err: any) { res.status(500).json({ message: err.message }); }
});

// ── User profile update ───────────────────────────────────────

app.patch('/api/users/me/seller-mode', authMiddleware, async (req: any, res) => {
  try {
    if (req.impersonation) {
      return res.status(403).json({ success: false, message: 'Seller mode cannot be changed during read-only account view' });
    }
    if (typeof req.body?.enabled !== 'boolean') {
      return res.status(400).json({ success: false, message: 'Choose whether seller mode should be enabled' });
    }
    const user = await users.findOne({ id: req.user.userId });
    if (!user) return res.status(404).json({ success: false, message: 'User not found' });
    if (user.role !== 'user' && user.role !== 'seller') {
      return res.status(403).json({ success: false, message: 'Seller mode is only available for customer accounts' });
    }

    const enabled = req.body.enabled as boolean;
    const wasEnabled = await getSellerModeEnabled(user);
    if (wasEnabled !== enabled || user.sellerModeEnabled !== enabled) {
      await users.updateOne({ id: user.id }, { $set: { sellerModeEnabled: enabled } });
      await adminLogs.insertOne({
        id: uid(),
        action: enabled ? 'seller_mode_enabled' : 'seller_mode_disabled',
        performedBy: user.id,
        timestamp: new Date(),
        details: { targetUserId: user.id, via: 'self-service', previousEnabled: wasEnabled },
      });
    }
    const updated = await users.findOne({ id: user.id });
    res.json({ success: true, user: safeUser({ ...updated!, sellerModeEnabled: enabled }) });
  } catch (error) {
    console.error('Self-service seller mode update failed:', error);
    res.status(500).json({ success: false, message: 'Could not update seller mode' });
  }
});

app.get('/api/users/me', authMiddleware, async (req: any, res) => {
  try {
    const user = await users.findOne({ id: req.user.userId });
    if (!user) return res.status(404).json({ message: 'User not found' });
    const sellerModeEnabled = await getSellerModeEnabled(user);
    res.json({ success: true, user: safeUser({ ...user, sellerModeEnabled }) });
  } catch (err: any) { res.status(500).json({ message: err.message }); }
});

app.patch('/api/users/me', authMiddleware, async (req: any, res) => {
  try {
    const allowed = ['name', 'bio', 'location', 'profileImageUrl', 'contactPhone',
      'whatsapp', 'viber', 'telegram', 'signal', 'messenger',
      'storeName', 'storeSlug', 'storeTagline', 'storeDescription', 'storeLogoUrl',
      'storeBannerUrl', 'storeWebsite', 'storeContactPhone', 'storeEmail'];
    const updates: Record<string, any> = {};
    for (const key of allowed) {
      if (!(key in req.body)) continue;
      const value = req.body[key];
      if (key === 'whatsapp' || key === 'viber' || key === 'telegram' || key === 'signal' || key === 'messenger') {
        if (typeof value !== 'boolean') return res.status(400).json({ message: `${key} must be a boolean` });
      } else if (typeof value !== 'string') {
        return res.status(400).json({ message: `${key} must be text` });
      } else {
        const maxLength = key === 'storeDescription' || key === 'bio' ? 2000 : key === 'storeBannerUrl' || key === 'storeLogoUrl' || key === 'profileImageUrl' ? 2048 : 300;
        if (value.length > maxLength) return res.status(400).json({ message: `${key} is too long` });
        updates[key] = value.trim();
      }
    }
    if (Object.keys(updates).length === 0) return res.status(400).json({ message: 'No valid fields to update' });

    if (typeof updates.storeSlug === 'string' && updates.storeSlug !== '') {
      if (!/^[a-z0-9](?:[a-z0-9-]{1,30}[a-z0-9])?$/.test(updates.storeSlug)) {
        return res.status(400).json({ message: 'Store URL must be 3–32 lowercase letters, numbers, or hyphens' });
      }
      const duplicate = (await users.find().toArray()).find(user =>
        user.id !== req.user.userId &&
        (user.storeSlug === updates.storeSlug || user.id === updates.storeSlug),
      );
      if (duplicate) return res.status(409).json({ message: 'That store URL is already taken' });
    }
    for (const key of ['storeWebsite', 'storeLogoUrl', 'storeBannerUrl'] as const) {
      const value = updates[key];
      if (typeof value !== 'string' || value === '') continue;
      try {
        const url = new URL(value);
        if (url.protocol !== 'https:' && url.protocol !== 'http:') {
          return res.status(400).json({ message: `${key} must use http or https` });
        }
      } catch {
        return res.status(400).json({ message: `${key} must be a valid URL` });
      }
    }
    if (typeof updates.storeEmail === 'string' && updates.storeEmail !== '' &&
        !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(updates.storeEmail)) {
      return res.status(400).json({ message: 'Store email must be a valid email address' });
    }

    await users.updateOne({ id: req.user.userId }, { $set: updates });
    const updated = await users.findOne({ id: req.user.userId });
    const sellerModeEnabled = await getSellerModeEnabled(updated!);
    res.json({ success: true, user: safeUser({ ...updated!, sellerModeEnabled }) });
  } catch (err: any) { res.status(500).json({ message: err.message }); }
});

app.post('/api/admin/users/add-admin', adminMiddleware, requirePermission('staff:manage'), async (req: any, res) => {
  try {
    const email = typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : '';
    const name = typeof req.body?.name === 'string' ? req.body.name.trim() : '';
    const { staffRole = 'operations' } = req.body ?? {};
    const rawDeliveryMode = req.body?.deliveryMode;
    const deliveryMode = rawDeliveryMode === undefined ? 'invite' : rawDeliveryMode;
    if (deliveryMode !== 'invite' && deliveryMode !== 'password') {
      return res.status(400).json({ message: 'Choose invitation email or direct password setup' });
    }
    const rawPassword: unknown = req.body?.password;
    const directPassword = deliveryMode === 'password' && typeof rawPassword === 'string'
      ? rawPassword
      : null;
    if (deliveryMode === 'password') {
      const passwordError = getStaffPasswordValidationError(directPassword);
      if (passwordError) return res.status(400).json({ message: passwordError });
    } else if (req.body?.password !== undefined) {
      return res.status(400).json({ message: 'Do not include a password when sending an invitation' });
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return res.status(400).json({ message: 'Enter a valid email address' });
    const validStaffRoles = VALID_ADMIN_STAFF_ROLES;
    if (typeof staffRole !== 'string' || !validStaffRoles.includes(staffRole as AdminStaffRole)) {
      return res.status(400).json({ message: 'Invalid staff role' });
    }
    const selectedRole = staffRole as AdminStaffRole;
    if (selectedRole === 'superadmin' && req.staffRole !== 'superadmin') {
      return res.status(403).json({ message: 'Only a superadmin can grant superadmin access' });
    }
    const existingUsers = await users.find().toArray();
    const target = existingUsers.find(user => user.email?.trim().toLowerCase() === email);
    if (!target && (name.length < 2 || name.length > 100)) {
      return res.status(400).json({ message: 'Enter a name between 2 and 100 characters for a new staff profile' });
    }
    let invitationSent = false;
    let passwordSet = false;
    if (target) {
      if (target.id === req.user.userId) return res.status(400).json({ message: 'You cannot change your own staff access' });
      if (target.deletedAt) return res.status(409).json({ message: 'Restore the account before granting staff access' });
      if (target.staffRole === 'superadmin' && selectedRole !== 'superadmin' &&
          (await users.countDocuments({ role: 'admin', staffRole: 'superadmin' })) <= 1) {
        return res.status(409).json({ message: 'The last superadmin cannot be demoted' });
      }
      if (deliveryMode === 'password') {
        if (!supabaseAdmin) {
          return res.status(503).json({ message: 'Direct staff passwords require Supabase Auth administration to be configured' });
        }
        if (directPassword === null) {
          return res.status(400).json({ message: 'Set an initial password before continuing' });
        }
        const { data, error } = await provisionStaffAuthAccount(supabaseAdmin.auth.admin, {
          mode: 'password',
          email,
          name: target.name || name,
          password: directPassword,
          existingUserId: target.id,
        });
        if (error || !data.user) {
          console.error('Direct staff password update failed:', {
            code: error?.code,
            status: error?.status,
          });
          return res.status(502).json({
            success: false,
            code: error?.code,
            message: 'Supabase could not set this account password. No email was sent.',
          });
        }
        passwordSet = true;
      }
      await users.updateOne({ id: target.id }, {
        $set: {
          role: 'admin',
          staffRole: selectedRole,
          ...(deliveryMode === 'password' ? { staffSetupPending: false } : {}),
        },
      });
    } else {
      if (!supabaseAdmin) {
        return res.status(503).json({ message: 'Staff account provisioning requires Supabase Auth administration to be configured' });
      }
      let authResult: Awaited<ReturnType<typeof provisionStaffAuthAccount>>;
      if (deliveryMode === 'password') {
        if (directPassword === null) {
          return res.status(400).json({ message: 'Set an initial password before continuing' });
        }
        authResult = await provisionStaffAuthAccount(supabaseAdmin.auth.admin, {
          mode: 'password',
          email,
          name,
          password: directPassword,
        });
      } else {
        const redirectTo = resolveStaffInviteRedirectTo({
          configuredAppUrl: process.env.PUBLIC_APP_URL,
          requestOrigin: req.get('origin'),
          requestHost: req.get('host'),
          allowedOrigins,
          production: process.env.NODE_ENV === 'production',
        });
        if (!redirectTo) {
          return res.status(503).json({
            success: false,
            code: 'STAFF_INVITE_REDIRECT_NOT_CONFIGURED',
            message: 'Staff invitations need a trusted public app URL. Set PUBLIC_APP_URL or allow the Buzzer site origin in CORS_ORIGIN.',
          });
        }
        authResult = await provisionStaffAuthAccount(supabaseAdmin.auth.admin, {
          mode: 'invite',
          email,
          name,
          redirectTo,
        });
      }
      const { data, error } = authResult;
      if (error) {
        const alreadyRegistered = ['email_exists', 'user_already_exists'].includes(error.code ?? '') ||
          /already\s+(registered|exists)|user.*exists/i.test(error.message);
        if (alreadyRegistered) {
          return res.status(409).json({
            success: false,
            code: 'STAFF_EMAIL_ALREADY_REGISTERED',
            message: deliveryMode === 'password'
              ? `${email} already has a Supabase Auth account. No email was sent. Have them sign in to Buzzer once, then retry direct password setup from the staff directory.`
              : `${email} already has a Supabase Auth account. No invitation email was sent. Ask them to sign in to Buzzer once, then grant staff access to their existing account.`,
          });
        }
        const isRateLimited = error.status === 429 || /rate.?limit/i.test(error.code ?? '');
        console.error('Staff account provisioning failed:', {
          code: error.code,
          status: error.status,
        });
        return res.status(isRateLimited ? 429 : 502).json({
          success: false,
          code: error.code,
          message: deliveryMode === 'password'
            ? 'Supabase could not create the account with a password. No email was sent.'
            : isRateLimited
            ? 'Supabase is temporarily limiting invitation emails. Wait before retrying.'
            : 'Supabase could not send the invitation email. Check Auth email/SMTP settings, then retry.',
        });
      }
      if (!data.user) {
        console.error('Staff account provisioning returned no Auth user');
        return res.status(502).json({
          success: false,
          message: deliveryMode === 'password'
            ? 'Supabase did not return the created account. No email was sent.'
            : 'The invitation provider did not return a user account',
        });
      }
      const profileId = data.user.id;
      invitationSent = deliveryMode === 'invite';
      passwordSet = deliveryMode === 'password';
      const createdAt = new Date().toISOString();
      const staffProfile: User = {
        id: profileId,
        email,
        name,
        role: 'admin',
        staffRole: selectedRole,
        staffSetupPending: deliveryMode === 'invite',
        createdAt,
      };
      try {
        await users.updateOne({ id: profileId }, { $set: staffProfile }, { upsert: true });
      } catch (error) {
        if (deliveryMode === 'password') {
          const { error: rollbackError } = await supabaseAdmin.auth.admin.deleteUser(profileId);
          if (rollbackError) {
            console.error('Direct staff account rollback failed:', {
              userId: profileId,
              code: rollbackError.code,
              status: rollbackError.status,
            });
          }
        }
        throw error;
      }
    }
    const directPasswordMode = deliveryMode === 'password';
    await adminLogs.insertOne({
      id: uid(),
      action: directPasswordMode
        ? target ? 'set_staff_password' : 'create_staff_account_with_password'
        : target ? 'grant_staff_access' : 'invite_staff_member',
      performedBy: requestActorId(req),
      timestamp: new Date(),
      details: {
        targetUserId: target?.id ?? null,
        email,
        previousRole: target?.role ?? null,
        previousStaffRole: target?.staffRole ?? null,
        staffRole: selectedRole,
        passwordSet: directPasswordMode,
      },
    });
    const setupPending = directPasswordMode ? false : !target || Boolean(target.staffSetupPending);
    const message = directPasswordMode
      ? target
        ? `Password set for ${email}. No email was sent. Share the password through your approved secure channel.`
        : `Staff account created for ${email}. No email was sent. Share the password through your approved secure channel.`
      : target
      ? setupPending
        ? `Staff access is already pending for ${email}. No invitation email was sent; they can sign in to link their Buzzer account.`
        : `${email} was granted ${selectedRole} access. They can sign in with their existing Buzzer account; no invitation email was sent.`
      : `Staff invitation email sent to ${email}`;
    res.status(target ? 200 : 201).json({
      success: true,
      message,
      invitationSent,
      passwordSet,
      setupPending,
    });
  } catch (err: any) { res.status(500).json({ message: err.message }); }
});

// ── Analytics ─────────────────────────────────────────────────

app.get('/api/admin/analytics', adminMiddleware, requirePermission('system:audit_logs'), async (req: any, res) => {
  try {
    const requestedLimit = req.query.limit === undefined ? 30 : Number(req.query.limit);
    if (!Number.isInteger(requestedLimit) || requestedLimit < 1 || requestedLimit > 90) {
      return res.status(400).json({ success: false, message: 'Analytics limit must be between 1 and 90 days' });
    }
    const limit = requestedLimit;
    const records = await analytics.find().sort({ date: -1 }).limit(limit).toArray();
    res.json({ success: true, analytics: records });
  } catch (err: any) { res.status(500).json({ message: err.message }); }
});

app.post('/api/admin/analytics/pageview', async (req, res) => {
  try {
    const { page } = req.body ?? {};
    if (!isAllowedAnalyticsPage(page)) {
      return res.status(400).json({ success: false, message: 'Choose a recognized page category' });
    }
    const rateLimitKey = `${req.ip || req.socket.remoteAddress || 'unknown'}:pageview`;
    if (isPublicAnalyticsRateLimited(rateLimitKey)) {
      return res.status(429).json({ success: false, message: 'Page-view event limit reached; try again shortly' });
    }
    const today = new Date().toISOString().split('T')[0];
    await analytics.updateOne(
      { date: today },
      { $inc: { [`pageViews.${page}`]: 1 }, $setOnInsert: { date: today, metrics: { activeUsers: 0, newUsers: 0, messagesSent: 0, avgResponseTime: 0, errorRate: 0 }, userActions: {} } } as any,
      { upsert: true }
    );
    res.json({ success: true });
  } catch (err: any) { res.status(500).json({ message: err.message }); }
});

app.post('/api/admin/analytics/action', async (req, res) => {
  try {
    const { action } = req.body ?? {};
    if (!isAllowedAnalyticsAction(action)) {
      return res.status(400).json({ success: false, message: 'Choose a recognized action category' });
    }
    const rateLimitKey = `${req.ip || req.socket.remoteAddress || 'unknown'}:action`;
    if (isPublicAnalyticsRateLimited(rateLimitKey)) {
      return res.status(429).json({ success: false, message: 'Action event limit reached; try again shortly' });
    }
    const today = new Date().toISOString().split('T')[0];
    await analytics.updateOne(
      { date: today },
      { $inc: { [`userActions.${action}`]: 1 }, $setOnInsert: { date: today, metrics: { activeUsers: 0, newUsers: 0, messagesSent: 0, avgResponseTime: 0, errorRate: 0 }, pageViews: {} } } as any,
      { upsert: true }
    );
    res.json({ success: true });
  } catch (err: any) { res.status(500).json({ message: err.message }); }
});

// ── Health & Database Status Endpoints ─────────────────────────

app.get('/health', async (_req, res) => {
  const startedAt = Date.now();
  try {
    await users.countDocuments();
    const productionConfigReady = process.env.NODE_ENV !== 'production' ||
      (databaseProvider === 'supabase' && Boolean(supabaseAdmin));
    res.status(productionConfigReady ? 200 : 503).json({
      status: productionConfigReady ? 'ok' : 'degraded',
      ready: productionConfigReady,
      database: databaseProvider === 'supabase' ? 'supabase' : 'local-development',
      databaseStatus: 'online',
      databaseProbeMs: Date.now() - startedAt,
      authConfigured: Boolean(supabaseAdmin),
      sockets: 'in-memory',
      uptimeSeconds: Math.floor(process.uptime()),
      checkedAt: new Date().toISOString(),
    });
  } catch (error) {
    console.error('Readiness probe failed:', error);
    res.status(503).json({
      status: 'degraded',
      ready: false,
      database: databaseProvider === 'supabase' ? 'supabase' : 'local-development',
      databaseStatus: 'offline',
      authConfigured: Boolean(supabaseAdmin),
      sockets: 'in-memory',
      uptimeSeconds: Math.floor(process.uptime()),
      checkedAt: new Date().toISOString(),
    });
  }
});

app.get('/api/database/status', adminMiddleware, requirePermission('system:health'), async (_req, res) => {
  try {
    const userCount = await users.countDocuments();
    const listingCount = await listings.countDocuments();
    res.json({
      success: true,
      database: {
        status: databaseProvider === 'supabase' ? 'online' : 'local-development',
        storage: databaseProvider === 'supabase' ? 'Supabase Postgres' : 'Local JSON development store',
        totalUsers: userCount,
        totalListings: listingCount,
        checkedAt: new Date().toISOString(),
      },
    });
  } catch (err: any) {
    res.status(500).json({ success: false, message: err.message });
  }
});

// ── Start Server & Mount Vite ─────────────────────────────────

const PORT = Number(process.env.PORT) || 3000;

async function start() {
  await initializeDatabase();
  await setupSocketIO();

  registerAdminBackofficeRoutes({
    app,
    adminMiddleware,
    requirePermission,
    getHiddenAccountIds,
    requestActorId,
    uid,
    emitAdminEvent,
    collections: {
      users,
      listings,
      listingInteractions,
      listingReports,
      businesses,
      sellerOrders,
      messages,
      groups,
      stories,
      reels,
      reelComments,
      supportTickets,
      analytics,
      verificationRequests,
      userRestrictions,
      adminLogs,
      crmProfiles,
      disputes,
      categories,
      riskRules,
      adCampaigns,
      cmsItems,
      notificationTemplates,
      approvalRequests,
      gdprRequests,
      staffNotifications,
      caseNotes,
      caseHandovers,
    },
  });

  registerAdminCollaborationRoutes({
    app,
    adminMiddleware,
    requirePermission,
    getHiddenAccountIds,
    requestActorId,
    uid,
    emitAdminEvent,
    collections: {
      users,
      supportTickets,
      disputes,
      listings,
      listingReports,
      verificationRequests,
      gdprRequests,
      userRestrictions,
      crmTasks,
      adminLogs,
      staffNotifications,
      caseNotes,
      caseHandovers,
    },
  });

  // Run scheduled maintenance every 15 minutes (unref so tests/shutdown exit cleanly).
  void runScheduledBackofficeCleanup({ adCampaigns, listings, stories });
  const cleanupTimer = setInterval(() => {
    void runScheduledBackofficeCleanup({ adCampaigns, listings, stories });
  }, 15 * 60_000);
  cleanupTimer.unref?.();

  // Run automated SLA warning & urgent breach escalation sweep every 10 minutes.
  const slaSweepCollections = {
    users,
    supportTickets,
    staffNotifications,
    caseNotes,
    caseHandovers,
    adminLogs,
  };
  void runSlaEscalationSweep({ collections: slaSweepCollections, uid, emitAdminEvent }).catch(err => {
    console.warn('Initial SLA sweep failed:', err);
  });
  const slaSweepTimer = setInterval(() => {
    void runSlaEscalationSweep({ collections: slaSweepCollections, uid, emitAdminEvent }).catch(err => {
      console.warn('Scheduled SLA sweep failed:', err);
    });
  }, 10 * 60_000);
  slaSweepTimer.unref?.();

  app.use('/api', (_req, res) => {
    res.status(404).json({ success: false, message: 'API route not found' });
  });

  if (process.env.NODE_ENV === 'production') {
    const distPath = path.resolve(__dirname, 'registropolis-main/dist');
    app.use(express.static(distPath));
    app.use((_req, res) => {
      res.sendFile(path.resolve(distPath, 'index.html'));
    });
  } else {
    const vite = await createViteServer({
      server: { middlewareMode: true, host: '0.0.0.0', hmr: false, allowedHosts: true, proxy: {} },
      appType: 'spa',
      root: path.resolve(__dirname, 'registropolis-main'),
    });
    app.use(vite.middlewares);
  }

  server.listen(PORT, '0.0.0.0', () => {
    console.log(`Buzzer full-stack server running on http://0.0.0.0:${PORT}`);
  });
}

start().catch(err => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
