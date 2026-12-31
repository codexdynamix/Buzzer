import type { Express } from 'express';
import type { RecordCollection } from './supabaseStore';
import type { AdminPermission } from './registropolis-main/src/config/adminAccess';
import {
  createSlidingWindowRateLimiter,
  isSafeHttpUrl,
  isVerticalAllowedForStaff,
  paginateItems,
  renderNotificationTemplate,
} from './adminEnforcementPolicy';
import {
  canPubliclyActOnOwnedCase,
  canPublishLegalPolicy,
  canRequestApprovalAction,
  canTakeOverCase,
  evaluateApprovalDecision,
  evaluateTicketSla,
  getDepartmentForRole,
  getEffectiveStaffTier,
} from './adminWorkflowPolicy';
import type {
  CaseHandoverRecord,
  CaseNoteRecord,
  StaffNotificationRecord,
} from './adminCollaborationRoutes';

export { renderNotificationTemplate };

export const SUPPORTED_VERTICALS = ['marketplace', 'real-estate', 'job', 'transport', 'service', 'event'] as const;
export type Vertical = (typeof SUPPORTED_VERTICALS)[number];

export type ListingEditSnapshot = {
  editedAt: string;
  editedBy: string;
  previousTitle?: string;
  newTitle?: string;
  previousPrice?: number | string;
  newPrice?: number | string;
  previousStatus?: string;
  newStatus?: string;
};

export type DisputeRecord = {
  id: string;
  orderId: string;
  listingId?: string;
  listingTitle?: string;
  reporterId: string;
  reporterName?: string;
  againstUserId?: string;
  againstUserName?: string;
  reason: 'no_show' | 'item_mismatch' | 'wrong_details' | 'harassment' | 'scam_attempt' | 'other';
  details: string;
  status: 'open' | 'investigating' | 'escalated' | 'resolved' | 'dismissed';
  assignedTo?: string;
  ownerName?: string;
  ownerDepartment?: string;
  escalatedToDepartment?: string;
  escalatedMinTier?: 1 | 2 | 3;
  escalationReason?: string;
  pendingHandoverId?: string;
  resolutionNote?: string;
  createdAt: string;
  updatedAt: string;
};

export type CategoryAttributeRecord = {
  key: string;
  label: string;
  type: 'text' | 'number' | 'select' | 'boolean';
  required: boolean;
  options?: string[];
};

export type CategoryRecord = {
  id: string;
  vertical: Vertical;
  slug: string;
  name: string;
  description?: string;
  enabled: boolean;
  autoReviewThreshold?: number;
  prohibitedKeywords: string[];
  attributes: CategoryAttributeRecord[];
  updatedAt: string;
};

export type RiskRuleRecord = {
  id: string;
  name: string;
  type: 'keyword' | 'off_platform_contact' | 'price_anomaly' | 'velocity';
  pattern: string;
  severity: 'low' | 'medium' | 'high';
  action: 'flag' | 'hold_review' | 'alert';
  enabled: boolean;
  hitCount: number;
  updatedAt: string;
};

export type AdCampaignRecord = {
  id: string;
  businessId: string;
  slot: 'hero_banner' | 'feed_card' | 'search_top' | 'sidebar_spotlight';
  tag: string;
  headline: string;
  targetVerticals: string[];
  startDate: string;
  endDate: string;
  status: 'draft' | 'pending' | 'active' | 'paused' | 'ended';
  impressions: number;
  clicks: number;
  updatedAt: string;
};

export type CmsItemRecord = {
  id: string;
  type: 'hero_banner' | 'announcement_bar' | 'featured_collection' | 'legal_policy';
  slug: string;
  title: string;
  body: string;
  ctaLabel?: string;
  ctaUrl?: string;
  placement: string;
  active: boolean;
  workflowStatus?: 'draft' | 'pending_review' | 'published';
  version: number;
  updatedBy?: string;
  updatedAt: string;
};

export type NotificationTemplateRecord = {
  id?: string;
  key: string;
  channel: 'in_app' | 'email' | 'push';
  subject: string;
  body: string;
  variables: string[];
  updatedAt: string;
};

export type ApprovalRequestRecord = {
  id: string;
  actionType: 'mass_outreach' | 'bulk_delete_listings' | 'permanent_ban' | 'gdpr_erasure' | 'legal_policy_publish';
  summary: string;
  targetId?: string;
  payload?: Record<string, unknown>;
  requestedBy: string;
  status: 'pending' | 'approved' | 'rejected';
  reviewedBy?: string;
  reviewNote?: string;
  breakGlass?: boolean;
  createdAt: string;
  reviewedAt?: string;
};

export type GdprRequestRecord = {
  id: string;
  userId: string;
  type: 'export' | 'erasure';
  status: 'pending' | 'in_progress' | 'completed' | 'rejected';
  reason?: string;
  note?: string;
  requestedAt: string;
  processedAt?: string;
  processedBy?: string;
};

export type BackofficeDeps = {
  app: Express;
  adminMiddleware: any;
  requirePermission: (permission: AdminPermission) => any;
  getHiddenAccountIds: (role: string | undefined) => Promise<Set<string>>;
  requestActorId: (req: any) => string;
  uid: () => string;
  emitAdminEvent?: (module: string, action: string, id?: string) => void;
  collections: {
    users: RecordCollection<any>;
    listings: RecordCollection<any>;
    listingInteractions: RecordCollection<any>;
    listingReports: RecordCollection<any>;
    businesses: RecordCollection<any>;
    sellerOrders: RecordCollection<any>;
    messages: RecordCollection<any>;
    groups: RecordCollection<any>;
    stories: RecordCollection<any>;
    reels: RecordCollection<any>;
    reelComments: RecordCollection<any>;
    supportTickets: RecordCollection<any>;
    analytics: RecordCollection<any>;
    verificationRequests: RecordCollection<any>;
    userRestrictions: RecordCollection<any>;
    adminLogs: RecordCollection<any>;
    crmProfiles: RecordCollection<any>;
    disputes: RecordCollection<DisputeRecord>;
    categories: RecordCollection<CategoryRecord>;
    riskRules: RecordCollection<RiskRuleRecord>;
    adCampaigns: RecordCollection<AdCampaignRecord>;
    cmsItems: RecordCollection<CmsItemRecord>;
    notificationTemplates: RecordCollection<NotificationTemplateRecord>;
    approvalRequests: RecordCollection<ApprovalRequestRecord>;
    gdprRequests: RecordCollection<GdprRequestRecord>;
    staffNotifications?: RecordCollection<StaffNotificationRecord>;
    caseNotes?: RecordCollection<CaseNoteRecord>;
    caseHandovers?: RecordCollection<CaseHandoverRecord>;
  };
};

export async function evaluateListingRisk(
  listing: { section: string; userId: string; data: any },
  deps: {
    riskRules: RecordCollection<RiskRuleRecord>;
    categories: RecordCollection<CategoryRecord>;
    listings: RecordCollection<any>;
  },
): Promise<{ riskScore: number; riskFlags: string[]; riskSummary: string; shouldHoldReview: boolean; matchedRuleIds: string[] }> {
  const [rules, cats, recentByUser] = await Promise.all([
    deps.riskRules.find({ enabled: true }).toArray(),
    deps.categories.find({ vertical: listing.section }).toArray(),
    deps.listings.find({ userId: listing.userId }).toArray(),
  ]);

  const title = String(listing.data?.title ?? listing.data?.name ?? '');
  const description = String(listing.data?.description ?? '');
  const haystack = `${title} ${description}`.toLowerCase();
  const numericPrice = Number(listing.data?.price);

  let score = 0;
  let shouldHoldReview = false;
  const flags: string[] = [];
  const matchedRuleIds: string[] = [];

  for (const rule of rules) {
    let matched = false;
    const severityPoints = rule.severity === 'high' ? 35 : rule.severity === 'medium' ? 20 : 10;
    if (rule.type === 'keyword' && rule.pattern.trim()) {
      const terms = rule.pattern.split(',').map(t => t.trim().toLowerCase()).filter(Boolean);
      if (terms.some(term => haystack.includes(term))) {
        score += severityPoints;
        flags.push(`keyword:${rule.name}`);
        matched = true;
      }
    } else if (rule.type === 'off_platform_contact' && rule.pattern.trim()) {
      const terms = rule.pattern.split(',').map(t => t.trim().toLowerCase()).filter(Boolean);
      if (terms.some(term => haystack.includes(term))) {
        score += severityPoints;
        flags.push(`off_platform:${rule.name}`);
        matched = true;
      }
    } else if (rule.type === 'price_anomaly') {
      const threshold = Number(rule.pattern);
      if (Number.isFinite(threshold) && threshold > 0 && Number.isFinite(numericPrice) && numericPrice > 0 && numericPrice < threshold) {
        score += severityPoints;
        flags.push(`price_anomaly:${rule.name}`);
        matched = true;
      }
    } else if (rule.type === 'velocity') {
      const maxPerDay = Number(rule.pattern) || 10;
      const dayAgo = Date.now() - 86_400_000;
      const count24h = recentByUser.filter(item => Date.parse(item.createdAt) >= dayAgo).length;
      if (count24h >= maxPerDay) {
        score += severityPoints;
        flags.push(`velocity:${count24h}_in_24h`);
        matched = true;
      }
    }
    if (matched) {
      matchedRuleIds.push(rule.id);
      if (rule.action === 'hold_review') shouldHoldReview = true;
      await deps.riskRules.updateOne({ id: rule.id }, { $set: { hitCount: (rule.hitCount ?? 0) + 1 } });
    }
  }

  for (const cat of cats) {
    const hits = (cat.prohibitedKeywords ?? []).filter(kw => kw.trim() && haystack.includes(kw.trim().toLowerCase()));
    if (hits.length > 0) {
      score += 25 * hits.length;
      flags.push(`prohibited:${hits.slice(0, 3).join(',')}`);
      shouldHoldReview = true;
    }
    if (typeof cat.autoReviewThreshold === 'number' && score >= cat.autoReviewThreshold) {
      shouldHoldReview = true;
    }
  }

  const normalizedTitle = title.trim().toLowerCase();
  if (normalizedTitle.length >= 6) {
    const dupes = recentByUser.filter(item => String(item.data?.title ?? item.data?.name ?? '').trim().toLowerCase() === normalizedTitle);
    if (dupes.length >= 1) {
      score += 20;
      flags.push('duplicate_title');
    }
  }

  const clamped = Math.min(100, score);
  return {
    riskScore: clamped,
    riskFlags: [...new Set(flags)],
    shouldHoldReview,
    matchedRuleIds,
    riskSummary: clamped === 0
      ? 'No automated risk triggers matched'
      : clamped >= 60
        ? `High risk (${clamped}/100): ${flags.slice(0, 3).join(', ')}`
        : `Moderate risk (${clamped}/100): ${flags.slice(0, 3).join(', ')}`,
  };
}

export async function runScheduledBackofficeCleanup(collections: Pick<BackofficeDeps['collections'], 'adCampaigns' | 'listings' | 'stories'>) {
  const now = Date.now();
  const todayIso = new Date(now).toISOString().slice(0, 10);
  let endedCampaigns = 0;
  let clearedPromotions = 0;
  let expiredStories = 0;

  try {
    const campaigns = await collections.adCampaigns.find({ status: 'active' }).toArray();
    for (const campaign of campaigns) {
      if (campaign.endDate && campaign.endDate < todayIso) {
        await collections.adCampaigns.updateOne({ id: campaign.id }, { $set: { status: 'ended', updatedAt: new Date(now).toISOString() } });
        endedCampaigns += 1;
      }
    }
  } catch (err) {
    console.error('Scheduled campaign expiry failed:', err);
  }

  try {
    const allListings = await collections.listings.find().toArray();
    for (const listing of allListings) {
      if (listing.promotionEndAt && Date.parse(String(listing.promotionEndAt)) <= now) {
        await collections.listings.updateOne({ id: listing.id }, { $unset: { promotionEndAt: '' } });
        clearedPromotions += 1;
      }
    }
  } catch (err) {
    console.error('Scheduled promotion cleanup failed:', err);
  }

  try {
    const allStories = await collections.stories.find().toArray();
    for (const story of allStories) {
      if (!story.isExpired && story.timestamp && now - Date.parse(String(story.timestamp)) >= 86_400_000) {
        await collections.stories.updateOne({ id: story.id }, { $set: { isExpired: true } });
        expiredStories += 1;
      }
    }
  } catch (err) {
    console.error('Scheduled story expiry failed:', err);
  }

  return { endedCampaigns, clearedPromotions, expiredStories };
}

const DEFAULT_CATEGORIES: Omit<CategoryRecord, 'updatedAt'>[] = [
  {
    id: 'cat_marketplace',
    vertical: 'marketplace',
    slug: 'general-marketplace',
    name: 'General Marketplace',
    description: 'Physical goods, electronics, furniture, and local finds.',
    enabled: true,
    autoReviewThreshold: 40,
    prohibitedKeywords: ['counterfeit', 'stolen', 'replica'],
    attributes: [
      { key: 'condition', label: 'Condition', type: 'select', required: true, options: ['New', 'Like New', 'Good', 'Fair'] },
      { key: 'brand', label: 'Brand', type: 'text', required: false },
      { key: 'pickupAvailable', label: 'Local Pickup', type: 'boolean', required: false },
    ],
  },
  {
    id: 'cat_real_estate',
    vertical: 'real-estate',
    slug: 'residential-property',
    name: 'Real Estate & Rentals',
    description: 'Apartments, houses, commercial leases, and shared rooms.',
    enabled: true,
    autoReviewThreshold: 35,
    prohibitedKeywords: ['wire deposit only', 'western union'],
    attributes: [
      { key: 'bedrooms', label: 'Bedrooms', type: 'number', required: true },
      { key: 'areaSqm', label: 'Area (sqm)', type: 'number', required: true },
      { key: 'furnished', label: 'Furnished', type: 'boolean', required: false },
    ],
  },
  {
    id: 'cat_job',
    vertical: 'job',
    slug: 'jobs-careers',
    name: 'Jobs & Careers',
    description: 'Full-time, part-time, contract, and remote openings.',
    enabled: true,
    autoReviewThreshold: 30,
    prohibitedKeywords: ['easy money', 'pyramid', 'pay upfront fee'],
    attributes: [
      { key: 'employmentType', label: 'Employment Type', type: 'select', required: true, options: ['Full-time', 'Part-time', 'Contract', 'Remote'] },
      { key: 'salary', label: 'Compensation', type: 'text', required: false },
    ],
  },
  {
    id: 'cat_transport',
    vertical: 'transport',
    slug: 'vehicles-rides',
    name: 'Transport & Vehicles',
    description: 'Cars, motorcycles, delivery vans, and ride services.',
    enabled: true,
    autoReviewThreshold: 40,
    prohibitedKeywords: ['salvage hidden', 'no title'],
    attributes: [
      { key: 'year', label: 'Year', type: 'number', required: true },
      { key: 'mileage', label: 'Mileage', type: 'number', required: false },
    ],
  },
  {
    id: 'cat_service',
    vertical: 'service',
    slug: 'local-services',
    name: 'Local Services',
    description: 'Home repair, tutoring, design, consulting, and wellness.',
    enabled: true,
    autoReviewThreshold: 45,
    prohibitedKeywords: ['unlicensed medical', 'guaranteed cure'],
    attributes: [
      { key: 'serviceArea', label: 'Service Area', type: 'text', required: true },
      { key: 'responseTime', label: 'Typical Response', type: 'text', required: false },
    ],
  },
  {
    id: 'cat_event',
    vertical: 'event',
    slug: 'community-events',
    name: 'Events & Meetups',
    description: 'Workshops, concerts, networking, and neighborhood gatherings.',
    enabled: true,
    autoReviewThreshold: 45,
    prohibitedKeywords: ['fake ticket', 'unverified resale'],
    attributes: [
      { key: 'eventDate', label: 'Event Date', type: 'text', required: true },
      { key: 'venue', label: 'Venue', type: 'text', required: true },
    ],
  },
];

const DEFAULT_RISK_RULES: Omit<RiskRuleRecord, 'updatedAt'>[] = [
  {
    id: 'rule_scam_keywords',
    name: 'Upfront wire / crypto solicitation',
    type: 'keyword',
    pattern: 'western union, wire transfer, gift card, crypto only, send deposit first',
    severity: 'high',
    action: 'hold_review',
    enabled: true,
    hitCount: 0,
  },
  {
    id: 'rule_off_platform',
    name: 'Off-platform redirect keywords',
    type: 'off_platform_contact',
    pattern: 'telegram me, whatsapp only, message me outside, dm on ig',
    severity: 'medium',
    action: 'flag',
    enabled: true,
    hitCount: 0,
  },
  {
    id: 'rule_velocity_spike',
    name: 'High listing velocity (>10 / 24h)',
    type: 'velocity',
    pattern: '10',
    severity: 'medium',
    action: 'alert',
    enabled: true,
    hitCount: 0,
  },
  {
    id: 'rule_low_price',
    name: 'Ultra-low bait price (<5)',
    type: 'price_anomaly',
    pattern: '5',
    severity: 'low',
    action: 'flag',
    enabled: true,
    hitCount: 0,
  },
];

const DEFAULT_CMS_ITEMS: Omit<CmsItemRecord, 'updatedAt'>[] = [
  {
    id: 'cms_hero_main',
    type: 'hero_banner',
    slug: 'home-primary-hero',
    title: 'Discover trusted local listings in one place',
    body: 'Browse verified sellers, jobs, services, homes, transport, and events directly in your city.',
    ctaLabel: 'Explore Marketplace',
    ctaUrl: '/dashboard/marketplace',
    placement: 'home_top',
    active: true,
    version: 1,
    updatedBy: 'system',
  },
  {
    id: 'cms_policy_tos',
    type: 'legal_policy',
    slug: 'terms-of-service',
    title: 'Terms of Service',
    body: 'Buzzer connects buyers and sellers directly. Buzzer does not process, hold, or guarantee peer-to-peer payments between users.',
    placement: 'footer_legal',
    active: true,
    version: 1,
    updatedBy: 'system',
  },
  {
    id: 'cms_policy_privacy',
    type: 'legal_policy',
    slug: 'privacy-policy',
    title: 'Privacy Policy',
    body: 'We honor data access, export, and erasure requests under our Privacy & Compliance procedures.',
    placement: 'footer_legal',
    active: true,
    version: 1,
    updatedBy: 'system',
  },
];

const DEFAULT_TEMPLATES: Omit<NotificationTemplateRecord, 'updatedAt'>[] = [
  {
    key: 'listing_approved',
    channel: 'in_app',
    subject: 'Your listing is live',
    body: 'Great news, {{name}}! Your listing "{{listingTitle}}" has been approved and is now visible.',
    variables: ['name', 'listingTitle'],
  },
  {
    key: 'listing_rejected',
    channel: 'in_app',
    subject: 'Listing needs changes',
    body: 'Hi {{name}}, "{{listingTitle}}" could not be published. Reason: {{reason}}',
    variables: ['name', 'listingTitle', 'reason'],
  },
  {
    key: 'verification_approved',
    channel: 'email',
    subject: 'Verification approved',
    body: 'Hello {{name}}, your {{vertical}} verification badge is now active on your profile.',
    variables: ['name', 'vertical'],
  },
  {
    key: 'dispute_opened',
    channel: 'in_app',
    subject: 'Order inquiry opened',
    body: 'A support specialist is reviewing the non-payment dispute for order {{orderId}}.',
    variables: ['orderId', 'reason'],
  },
];

async function ensureSeeded(deps: BackofficeDeps['collections']) {
  const now = new Date().toISOString();
  if ((await deps.categories.countDocuments()) === 0) {
    for (const cat of DEFAULT_CATEGORIES) {
      await deps.categories.insertOne({ ...cat, updatedAt: now });
    }
  }
  if ((await deps.riskRules.countDocuments()) === 0) {
    for (const rule of DEFAULT_RISK_RULES) {
      await deps.riskRules.insertOne({ ...rule, updatedAt: now });
    }
  }
  if ((await deps.cmsItems.countDocuments()) === 0) {
    for (const item of DEFAULT_CMS_ITEMS) {
      await deps.cmsItems.insertOne({ ...item, updatedAt: now });
    }
  }
  if ((await deps.notificationTemplates.countDocuments()) === 0) {
    for (const tpl of DEFAULT_TEMPLATES) {
      await deps.notificationTemplates.insertOne({ id: tpl.key, ...tpl, updatedAt: now });
    }
  }
}

export function registerAdminBackofficeRoutes(deps: BackofficeDeps) {
  const { app, adminMiddleware, requirePermission, getHiddenAccountIds, requestActorId, uid, collections: c } = deps;
  const emit = (module: string, action: string, id?: string) => deps.emitAdminEvent?.(module, action, id);
  const exportLimiter = createSlidingWindowRateLimiter({ max: 20, windowMs: 60_000 });

  const logAction = async (req: any, action: string, details: Record<string, unknown>) => {
    try {
      await c.adminLogs.insertOne({
        id: uid(),
        action,
        performedBy: requestActorId(req),
        timestamp: new Date(),
        details,
      });
    } catch (error) {
      console.error('Failed to write admin log:', action, error);
    }
  };

  const renderSavedTemplate = async (key: string, vars: Record<string, string | number | undefined>) => {
    try {
      await ensureSeeded(c);
      const tpl = await c.notificationTemplates.findOne({ key });
      if (!tpl) return null;
      return {
        channel: tpl.channel,
        subject: renderNotificationTemplate(tpl.subject, vars),
        body: renderNotificationTemplate(tpl.body, vars),
      };
    } catch {
      return null;
    }
  };

  // ── 0. Public Delivery Endpoints (Live CMS, Categories, Campaigns) ────
  app.get('/api/public/cms', async (req, res) => {
    try {
      await ensureSeeded(c);
      const type = typeof req.query.type === 'string' ? req.query.type : undefined;
      const slug = typeof req.query.slug === 'string' ? req.query.slug : undefined;
      const items = (await c.cmsItems.find({ active: true }).sort({ updatedAt: -1 }).toArray())
        .filter(item => (!type || item.type === type) && (!slug || item.slug === slug))
        .map(({ id, type: itemType, slug: itemSlug, title, body, ctaLabel, ctaUrl, placement, version, updatedAt }) => ({
          id,
          type: itemType,
          slug: itemSlug,
          title,
          body,
          ctaLabel,
          ctaUrl: ctaUrl && isSafeHttpUrl(ctaUrl) ? ctaUrl : undefined,
          placement,
          version,
          updatedAt,
        }));
      res.json({ success: true, items });
    } catch (err: any) {
      res.status(500).json({ success: false, message: err.message });
    }
  });

  app.get('/api/public/categories', async (req, res) => {
    try {
      await ensureSeeded(c);
      const vertical = typeof req.query.vertical === 'string' ? req.query.vertical : undefined;
      const items = (await c.categories.find({ enabled: true }).sort({ vertical: 1 }).toArray())
        .filter(cat => !vertical || cat.vertical === vertical)
        .map(({ id, vertical: v, slug, name, description, attributes }) => ({
          id,
          vertical: v,
          slug,
          name,
          description,
          attributes,
        }));
      res.json({ success: true, categories: items });
    } catch (err: any) {
      res.status(500).json({ success: false, message: err.message });
    }
  });

  app.get('/api/public/campaigns', async (req, res) => {
    try {
      const vertical = typeof req.query.vertical === 'string' ? req.query.vertical : undefined;
      const todayIso = new Date().toISOString().slice(0, 10);
      const [activeCampaigns, bizList] = await Promise.all([
        c.adCampaigns.find({ status: 'active' }).sort({ updatedAt: -1 }).toArray(),
        c.businesses.find({}, { projection: { id: 1, name: 1, category: 1, image: 1, location: 1 } }).toArray(),
      ]);
      const bizMap = new Map(bizList.map(b => [b.id, b]));
      const campaigns = activeCampaigns
        .filter(camp => (!camp.startDate || camp.startDate <= todayIso) && (!camp.endDate || camp.endDate >= todayIso))
        .filter(camp => !vertical || !camp.targetVerticals?.length || camp.targetVerticals.includes(vertical))
        .map(camp => {
          const biz = bizMap.get(camp.businessId);
          return {
            id: camp.id,
            businessId: camp.businessId,
            businessName: biz?.name ?? 'Sponsored Partner',
            businessCategory: biz?.category,
            businessImage: biz?.image,
            businessLocation: biz?.location,
            slot: camp.slot,
            tag: camp.tag,
            headline: camp.headline,
            targetVerticals: camp.targetVerticals,
          };
        });
      res.json({ success: true, campaigns });
    } catch (err: any) {
      res.status(500).json({ success: false, message: err.message });
    }
  });

  // ── 0b. Live Admin Sidebar Badge Counts ───────────────────────────────
  app.get('/api/admin/ops/badge-counts', adminMiddleware, requirePermission('overview:read'), async (req: any, res) => {
    try {
      const staffVerts = req.moderationVerticals as string[] | undefined;
      const actorId = req.user.userId as string;
      const actorRole = req.staffRole as string | undefined;
      const actorDept = getDepartmentForRole(actorRole).id;
      const actorUser = await c.users.findOne({ id: actorId });
      const actorTier = getEffectiveStaffTier(actorRole, actorUser?.staffTier);
      const isSuperadmin = actorRole === 'superadmin';

      const [
        allListings,
        openTickets,
        pendingReports,
        allDisputes,
        pendingVerif,
        pendingApprovals,
        openGdpr,
        pendingHandovers,
        unreadNotifs,
      ] = await Promise.all([
        c.listings.find({ status: { $in: ['pending_review', 'flagged'] } }).toArray(),
        c.supportTickets.find({ status: { $in: ['open', 'in_progress', 'escalated', 'waiting_user'] } }).toArray(),
        c.listingReports.find({ status: 'pending' }).toArray(),
        c.disputes.find({ status: { $in: ['open', 'investigating', 'escalated'] } }).toArray(),
        c.verificationRequests.find({ status: 'pending' }).toArray(),
        c.approvalRequests.find({ status: 'pending' }).toArray(),
        c.gdprRequests.find({ status: { $in: ['pending', 'in_progress'] } }).toArray(),
        c.caseHandovers ? c.caseHandovers.find({ status: 'pending' }).toArray() : Promise.resolve([]),
        c.staffNotifications ? c.staffNotifications.find({ recipientId: actorId, read: false }).toArray() : Promise.resolve([]),
      ]);
      const scopedListings = allListings.filter(l => isVerticalAllowedForStaff(actorRole, staffVerts, l.section));
      const actionableListings = scopedListings.filter(l => !l.claimedBy || l.claimedBy === actorId || isSuperadmin);
      const actionableTickets = openTickets.filter(t => t.status !== 'waiting_user' && (!t.assignedTo || t.assignedTo === actorId || isSuperadmin || t.status === 'escalated'));
      const actionableDisputes = allDisputes.filter(d => !d.assignedTo || d.assignedTo === actorId || isSuperadmin || d.status === 'escalated');
      const myHandovers = pendingHandovers.filter(h => h.kind === 'handover' && (h.toUserId === actorId || (!h.toUserId && h.toDepartment === actorDept)));
      const myEscalations = pendingHandovers.filter(h => h.kind === 'escalation' && (isSuperadmin || h.toUserId === actorId || ((!h.toDepartment || h.toDepartment === actorDept) && actorTier >= (h.toMinTier ?? 2))));
      const myAssignedCount =
        openTickets.filter(t => t.assignedTo === actorId).length +
        allDisputes.filter(d => d.assignedTo === actorId).length +
        scopedListings.filter(l => l.claimedBy === actorId).length;

      res.json({
        success: true,
        badges: {
          moderation: actionableListings.length,
          support: actionableTickets.length,
          reports: pendingReports.length,
          orders: actionableDisputes.length,
          verification: pendingVerif.length,
          approvals: pendingApprovals.length,
          compliance: openGdpr.length,
          myQueue: myAssignedCount + myHandovers.length + myEscalations.length,
          handovers: myHandovers.length,
          escalations: myEscalations.length,
          notifications: unreadNotifs.length,
        },
      });
    } catch (err: any) {
      res.status(500).json({ success: false, message: err.message });
    }
  });

  // ── 1. Orders & Non-Payment Disputes ──────────────────────────────────
  app.get('/api/admin/orders', adminMiddleware, requirePermission('orders:manage'), async (req: any, res) => {
    try {
      const statusFilter = typeof req.query.status === 'string' ? req.query.status : 'all';
      const [allOrders, allUsers, hiddenIds] = await Promise.all([
        c.sellerOrders.find().sort({ updatedAt: -1 }).toArray(),
        c.users.find({}, { projection: { id: 1, name: 1 } }).toArray(),
        getHiddenAccountIds(req.staffRole),
      ]);
      const nameMap = new Map(allUsers.map(u => [u.id, u.name]));
      const filtered = allOrders
        .filter(order => !hiddenIds.has(order.sellerId) && !hiddenIds.has(order.buyerId))
        .filter(order => statusFilter === 'all' || order.status === statusFilter)
        .map(order => ({ ...order, sellerName: nameMap.get(order.sellerId) ?? 'Seller' }));
      const paged = paginateItems(filtered, req.query.page, req.query.limit, 100, 300);
      res.json({ success: true, orders: paged.items, total: paged.total, page: paged.page, pageCount: paged.pageCount });
    } catch (err: any) {
      res.status(500).json({ success: false, message: err.message });
    }
  });

  app.patch('/api/admin/orders/:id/status', adminMiddleware, requirePermission('orders:manage'), async (req: any, res) => {
    try {
      const validStatuses = ['new', 'confirmed', 'fulfilled', 'cancelled'];
      const { status, note } = req.body ?? {};
      if (!validStatuses.includes(status)) {
        return res.status(400).json({ success: false, message: 'Invalid order status' });
      }
      const order = await c.sellerOrders.findOne({ id: req.params.id });
      if (!order) return res.status(404).json({ success: false, message: 'Order not found' });
      const updatedAt = new Date().toISOString();
      const history = [
        ...(order.statusHistory ?? [{ status: order.status, changedBy: order.sellerId, changedAt: order.createdAt }]),
        { status, changedBy: `staff:${requestActorId(req)}`, changedAt: updatedAt },
      ];
      await c.sellerOrders.updateOne({ id: order.id }, { $set: { status, updatedAt, statusHistory: history } });
      await logAction(req, 'admin_update_order_status', { orderId: order.id, previousStatus: order.status, status, note: typeof note === 'string' ? note.slice(0, 500) : '' });
      res.json({ success: true, order: { ...order, status, updatedAt, statusHistory: history } });
    } catch (err: any) {
      res.status(500).json({ success: false, message: err.message });
    }
  });

  app.get('/api/admin/disputes', adminMiddleware, requirePermission('orders:manage'), async (req: any, res) => {
    try {
      const [disputes, allUsers] = await Promise.all([
        c.disputes.find().sort({ updatedAt: -1 }).toArray(),
        c.users.find({}, { projection: { id: 1, name: 1, role: 1, staffRole: 1 } }).toArray(),
      ]);
      const nameMap = new Map(allUsers.map(u => [u.id, u.name]));
      const userMap = new Map(allUsers.map(u => [u.id, u]));
      const enriched = disputes.map(d => {
        const owner = d.assignedTo ? userMap.get(d.assignedTo) : undefined;
        const ownerRole = owner?.role === 'admin' ? owner.staffRole : owner?.role === 'moderator' ? 'moderator' : undefined;
        return {
          ...d,
          reporterName: nameMap.get(d.reporterId) ?? d.reporterId,
          againstUserName: d.againstUserId ? nameMap.get(d.againstUserId) ?? d.againstUserId : undefined,
          ownerName: owner?.name,
          ownerDepartment: ownerRole ? getDepartmentForRole(ownerRole).label : undefined,
        };
      });
      const paged = paginateItems(enriched, req.query.page, req.query.limit, 100, 300);
      res.json({
        success: true,
        disputes: paged.items,
        total: paged.total,
        page: paged.page,
        pageCount: paged.pageCount,
      });
    } catch (err: any) {
      res.status(500).json({ success: false, message: err.message });
    }
  });

  app.post('/api/admin/disputes', adminMiddleware, requirePermission('orders:manage'), async (req: any, res) => {
    try {
      const { orderId, reason, details, reporterId, againstUserId } = req.body ?? {};
      const validReasons = ['no_show', 'item_mismatch', 'wrong_details', 'harassment', 'scam_attempt', 'other'];
      if (typeof orderId !== 'string' || !orderId.trim() || !validReasons.includes(reason)) {
        return res.status(400).json({ success: false, message: 'Order ID and a valid dispute reason are required' });
      }
      const order = await c.sellerOrders.findOne({ id: orderId.trim() });
      if (!order) return res.status(404).json({ success: false, message: 'Order not found' });
      const now = new Date().toISOString();
      const dispute: DisputeRecord = {
        id: `dsp_${uid()}`,
        orderId: order.id,
        listingId: order.listingId,
        listingTitle: order.listingTitle,
        reporterId: typeof reporterId === 'string' && reporterId.trim() ? reporterId.trim() : order.buyerId,
        againstUserId: typeof againstUserId === 'string' && againstUserId.trim() ? againstUserId.trim() : order.sellerId,
        reason,
        details: typeof details === 'string' ? details.trim().slice(0, 2000) : '',
        status: 'open',
        assignedTo: requestActorId(req),
        createdAt: now,
        updatedAt: now,
      };
      await c.disputes.insertOne(dispute);
      const renderedNotice = await renderSavedTemplate('dispute_opened', { orderId: order.id, reason });
      await logAction(req, 'create_dispute', { disputeId: dispute.id, orderId: order.id, reason, noticeSubject: renderedNotice?.subject });
      emit('orders', 'dispute_created', dispute.id);
      res.status(201).json({ success: true, dispute });
    } catch (err: any) {
      res.status(500).json({ success: false, message: err.message });
    }
  });

  app.patch('/api/admin/disputes/:id', adminMiddleware, requirePermission('orders:manage'), async (req: any, res) => {
    try {
      const dispute = await c.disputes.findOne({ id: req.params.id });
      if (!dispute) return res.status(404).json({ success: false, message: 'Dispute not found' });
      const actorId = req.user.userId as string;
      const actorUser = await c.users.findOne({ id: actorId });
      const actorTier = getEffectiveStaffTier(req.staffRole, actorUser?.staffTier);
      const validStatuses = ['open', 'investigating', 'escalated', 'resolved', 'dismissed'];
      const previousOwnerId = dispute.assignedTo;

      if (previousOwnerId && previousOwnerId !== actorId) {
        const publicCheck = canPubliclyActOnOwnedCase({ actorId, actorRole: req.staffRole, ownerId: previousOwnerId });
        if (!publicCheck.allowed) {
          const ownerUser = await c.users.findOne({ id: previousOwnerId });
          const ownerRole = ownerUser?.role === 'admin' ? ownerUser.staffRole : ownerUser?.role === 'moderator' ? 'moderator' : undefined;
          const canTakeOver = canTakeOverCase({
            actorId,
            actorRole: req.staffRole,
            actorTier,
            ownerId: previousOwnerId,
            ownerRole,
            ownerTier: getEffectiveStaffTier(ownerRole, ownerUser?.staffTier),
          });
          const takeoverReason = typeof req.body?.takeoverReason === 'string' ? req.body.takeoverReason.trim() : '';
          if (!canTakeOver || takeoverReason.length < 10) {
            return res.status(409).json({
              success: false,
              code: 'CASE_ALREADY_OWNED',
              ownerName: ownerUser?.name ?? 'another staff member',
              message: `This dispute is actively owned by ${ownerUser?.name ?? 'another staff member'}. Add an internal note, request a handover, or use Manager Take Over with a reason.`,
            });
          }
        }
      }

      const updates: Partial<DisputeRecord> = { updatedAt: new Date().toISOString() };
      if (typeof req.body?.status === 'string') {
        if (!validStatuses.includes(req.body.status)) {
          return res.status(400).json({ success: false, message: 'Invalid dispute status' });
        }
        updates.status = req.body.status as DisputeRecord['status'];
      }
      if (typeof req.body?.resolutionNote === 'string') {
        updates.resolutionNote = req.body.resolutionNote.trim().slice(0, 2000);
      }
      if (typeof req.body?.assignedTo === 'string' || req.body?.assignedTo === null) {
        updates.assignedTo = req.body.assignedTo || undefined;
      }
      await c.disputes.updateOne({ id: dispute.id }, { $set: updates });
      await logAction(req, 'update_dispute', {
        disputeId: dispute.id,
        previousOwnerId: previousOwnerId ?? null,
        nextOwnerId: updates.assignedTo ?? dispute.assignedTo ?? null,
        status: updates.status ?? dispute.status,
      });
      emit('orders', 'dispute_updated', dispute.id);
      res.json({ success: true, dispute: { ...dispute, ...updates } });
    } catch (err: any) {
      res.status(500).json({ success: false, message: err.message });
    }
  });

  // ── 2. Full Catalog Management (All Statuses & Verticals) ─────────────
  app.get('/api/admin/listings', adminMiddleware, requirePermission('listings:review'), async (req: any, res) => {
    try {
      const status = typeof req.query.status === 'string' ? req.query.status : 'all';
      const section = typeof req.query.section === 'string' ? req.query.section : 'all';
      const search = typeof req.query.search === 'string' ? req.query.search.trim().toLowerCase() : '';
      const staffVerts = req.moderationVerticals as string[] | undefined;
      const [hiddenIds, allListings, allUsers] = await Promise.all([
        getHiddenAccountIds(req.staffRole),
        c.listings.find().sort({ createdAt: -1 }).toArray(),
        c.users.find({}, { projection: { id: 1, name: 1 } }).toArray(),
      ]);
      const nameMap = new Map(allUsers.map(u => [u.id, u.name]));
      const filtered = allListings
        .filter(item => !hiddenIds.has(item.userId))
        .filter(item => isVerticalAllowedForStaff(req.staffRole, staffVerts, item.section))
        .filter(item => status === 'all' || item.status === status)
        .filter(item => section === 'all' || item.section === section)
        .filter(item => {
          if (!search) return true;
          const title = String(item.data?.title ?? item.data?.name ?? '').toLowerCase();
          const desc = String(item.data?.description ?? '').toLowerCase();
          const seller = String(nameMap.get(item.userId) ?? '').toLowerCase();
          return item.id.toLowerCase().includes(search) || title.includes(search) || desc.includes(search) || seller.includes(search);
        })
        .map(item => ({
          ...item,
          sellerName: nameMap.get(item.userId) ?? 'Unknown seller',
        }));
      const paged = paginateItems(filtered, req.query.page, req.query.limit, 100, 500);
      res.json({ success: true, listings: paged.items, total: paged.total, page: paged.page, pageCount: paged.pageCount });
    } catch (err: any) {
      res.status(500).json({ success: false, message: err.message });
    }
  });

  app.patch('/api/admin/listings/:id', adminMiddleware, requirePermission('listings:review'), async (req: any, res) => {
    try {
      const listing = await c.listings.findOne({ id: req.params.id });
      if (!listing) return res.status(404).json({ success: false, message: 'Listing not found' });
      if (!isVerticalAllowedForStaff(req.staffRole, req.moderationVerticals, listing.section)) {
        return res.status(403).json({ success: false, message: `Your moderation scope does not include the "${listing.section}" vertical` });
      }
      const validStatuses = ['active', 'paused', 'sold', 'pending_review', 'flagged', 'rejected'];
      const updates: Record<string, any> = {};
      if (typeof req.body?.status === 'string') {
        if (!validStatuses.includes(req.body.status)) {
          return res.status(400).json({ success: false, message: 'Invalid listing status' });
        }
        updates.status = req.body.status;
      }
      if (typeof req.body?.featured === 'boolean') {
        updates.promotionEndAt = req.body.featured
          ? new Date(Date.now() + 7 * 86_400_000).toISOString()
          : undefined;
      }
      const snapshot: ListingEditSnapshot = {
        editedAt: new Date().toISOString(),
        editedBy: `staff:${requestActorId(req)}`,
        previousStatus: listing.status,
        newStatus: updates.status ?? listing.status,
      };
      updates.editHistory = [...(Array.isArray(listing.editHistory) ? listing.editHistory : []), snapshot].slice(-20);
      await c.listings.updateOne({ id: listing.id }, { $set: updates });
      await logAction(req, 'admin_update_listing', { listingId: listing.id, status: updates.status, featured: req.body?.featured });
      emit('catalog', 'listing_updated', listing.id);
      res.json({ success: true, listing: { ...listing, ...updates } });
    } catch (err: any) {
      res.status(500).json({ success: false, message: err.message });
    }
  });

  app.delete('/api/admin/listings/:id', adminMiddleware, requirePermission('listings:delete'), async (req: any, res) => {
    try {
      const listing = await c.listings.findOne({ id: req.params.id });
      if (!listing) return res.status(404).json({ success: false, message: 'Listing not found' });
      await c.listings.deleteOne({ id: listing.id });
      await logAction(req, 'admin_delete_listing', { listingId: listing.id, section: listing.section, ownerId: listing.userId });
      res.json({ success: true });
    } catch (err: any) {
      res.status(500).json({ success: false, message: err.message });
    }
  });

  // ── 3. UGC Moderation (Reels, Comments, Stories) ──────────────────────
  app.get('/api/admin/ugc/reels', adminMiddleware, requirePermission('ugc:moderate'), async (_req, res) => {
    try {
      const items = await c.reels.find().sort({ createdAt: -1 }).limit(200).toArray();
      res.json({ success: true, reels: items });
    } catch (err: any) {
      res.status(500).json({ success: false, message: err.message });
    }
  });

  app.delete('/api/admin/ugc/reels/:id', adminMiddleware, requirePermission('ugc:moderate'), async (req: any, res) => {
    try {
      const reel = await c.reels.findOne({ id: req.params.id });
      if (!reel) return res.status(404).json({ success: false, message: 'Reel not found' });
      await c.reels.deleteOne({ id: reel.id });
      await logAction(req, 'delete_reel', { reelId: reel.id, ownerId: reel.ownerId });
      res.json({ success: true });
    } catch (err: any) {
      res.status(500).json({ success: false, message: err.message });
    }
  });

  app.get('/api/admin/ugc/reel-comments', adminMiddleware, requirePermission('ugc:moderate'), async (_req, res) => {
    try {
      const comments = await c.reelComments.find().sort({ createdAt: -1 }).limit(300).toArray();
      res.json({ success: true, comments });
    } catch (err: any) {
      res.status(500).json({ success: false, message: err.message });
    }
  });

  app.delete('/api/admin/ugc/reel-comments/:id', adminMiddleware, requirePermission('ugc:moderate'), async (req: any, res) => {
    try {
      const comment = await c.reelComments.findOne({ id: req.params.id });
      if (!comment) return res.status(404).json({ success: false, message: 'Comment not found' });
      await c.reelComments.deleteOne({ id: comment.id });
      await logAction(req, 'delete_reel_comment', { commentId: comment.id, reelId: comment.reelId, userId: comment.userId });
      res.json({ success: true });
    } catch (err: any) {
      res.status(500).json({ success: false, message: err.message });
    }
  });

  app.get('/api/admin/ugc/stories', adminMiddleware, requirePermission('ugc:moderate'), async (_req, res) => {
    try {
      const items = await c.stories.find().sort({ timestamp: -1 }).limit(200).toArray();
      res.json({ success: true, stories: items });
    } catch (err: any) {
      res.status(500).json({ success: false, message: err.message });
    }
  });

  app.patch('/api/admin/ugc/stories/:id/expire', adminMiddleware, requirePermission('ugc:moderate'), async (req: any, res) => {
    try {
      const story = await c.stories.findOne({ id: req.params.id });
      if (!story) return res.status(404).json({ success: false, message: 'Story not found' });
      await c.stories.updateOne({ id: story.id }, { $set: { isExpired: true } });
      await logAction(req, 'expire_story', { storyId: story.id, ownerId: story.userId });
      res.json({ success: true });
    } catch (err: any) {
      res.status(500).json({ success: false, message: err.message });
    }
  });

  app.delete('/api/admin/ugc/stories/:id', adminMiddleware, requirePermission('ugc:moderate'), async (req: any, res) => {
    try {
      const story = await c.stories.findOne({ id: req.params.id });
      if (!story) return res.status(404).json({ success: false, message: 'Story not found' });
      await c.stories.deleteOne({ id: story.id });
      await logAction(req, 'delete_story', { storyId: story.id, ownerId: story.userId });
      res.json({ success: true });
    } catch (err: any) {
      res.status(500).json({ success: false, message: err.message });
    }
  });

  // ── 4. Messaging Safety Actions ───────────────────────────────────────
  app.delete('/api/admin/messages/:id', adminMiddleware, requirePermission('messaging:audit'), async (req: any, res) => {
    try {
      const message = await c.messages.findOne({ id: req.params.id });
      if (!message) return res.status(404).json({ success: false, message: 'Message not found' });
      await c.messages.deleteOne({ id: message.id });
      await logAction(req, 'delete_flagged_message', { messageId: message.id, chatId: message.chatId, senderId: message.senderId });
      res.json({ success: true });
    } catch (err: any) {
      res.status(500).json({ success: false, message: err.message });
    }
  });

  app.delete('/api/admin/groups/:id', adminMiddleware, requirePermission('messaging:audit'), async (req: any, res) => {
    try {
      const group = await c.groups.findOne({ id: req.params.id });
      if (!group) return res.status(404).json({ success: false, message: 'Group not found' });
      await c.groups.deleteOne({ id: group.id });
      await logAction(req, 'delete_group', { groupId: group.id, name: group.name });
      res.json({ success: true });
    } catch (err: any) {
      res.status(500).json({ success: false, message: err.message });
    }
  });

  // ── 5. Categories & Attribute Schemas ─────────────────────────────────
  app.get('/api/admin/categories', adminMiddleware, requirePermission('catalog:manage'), async (_req, res) => {
    try {
      await ensureSeeded(c);
      const categories = await c.categories.find().sort({ vertical: 1 }).toArray();
      res.json({ success: true, categories });
    } catch (err: any) {
      res.status(500).json({ success: false, message: err.message });
    }
  });

  app.post('/api/admin/categories', adminMiddleware, requirePermission('catalog:manage'), async (req: any, res) => {
    try {
      const { vertical, name, slug, description, enabled = true, autoReviewThreshold = 40, prohibitedKeywords = [], attributes = [] } = req.body ?? {};
      if (!SUPPORTED_VERTICALS.includes(vertical) || typeof name !== 'string' || !name.trim()) {
        return res.status(400).json({ success: false, message: 'A supported vertical and category name are required' });
      }
      const cleanSlug = (typeof slug === 'string' && slug.trim() ? slug : name).trim().toLowerCase().replace(/[^a-z0-9-]+/g, '-').slice(0, 64);
      const category: CategoryRecord = {
        id: `cat_${uid()}`,
        vertical,
        slug: cleanSlug,
        name: name.trim().slice(0, 80),
        description: typeof description === 'string' ? description.trim().slice(0, 300) : '',
        enabled: Boolean(enabled),
        autoReviewThreshold: Math.max(0, Math.min(100, Number(autoReviewThreshold) || 40)),
        prohibitedKeywords: Array.isArray(prohibitedKeywords)
          ? prohibitedKeywords.map(String).map(s => s.trim()).filter(Boolean).slice(0, 50)
          : [],
        attributes: Array.isArray(attributes) ? attributes.slice(0, 20).map((a: any) => ({
          key: String(a.key || '').trim().replace(/[^a-zA-Z0-9_]/g, '').slice(0, 40),
          label: String(a.label || '').trim().slice(0, 60),
          type: ['text', 'number', 'select', 'boolean'].includes(a.type) ? a.type : 'text',
          required: Boolean(a.required),
          options: Array.isArray(a.options) ? a.options.map(String).map((o: string) => o.trim()).filter(Boolean).slice(0, 20) : undefined,
        })).filter((a: CategoryAttributeRecord) => a.key && a.label) : [],
        updatedAt: new Date().toISOString(),
      };
      await c.categories.insertOne(category);
      await logAction(req, 'create_category', { categoryId: category.id, vertical: category.vertical, name: category.name });
      res.status(201).json({ success: true, category });
    } catch (err: any) {
      res.status(500).json({ success: false, message: err.message });
    }
  });

  app.patch('/api/admin/categories/:id', adminMiddleware, requirePermission('catalog:manage'), async (req: any, res) => {
    try {
      const existing = await c.categories.findOne({ id: req.params.id });
      if (!existing) return res.status(404).json({ success: false, message: 'Category not found' });
      const updates: Partial<CategoryRecord> = { updatedAt: new Date().toISOString() };
      if (typeof req.body?.name === 'string' && req.body.name.trim()) updates.name = req.body.name.trim().slice(0, 80);
      if (typeof req.body?.description === 'string') updates.description = req.body.description.trim().slice(0, 300);
      if (typeof req.body?.enabled === 'boolean') updates.enabled = req.body.enabled;
      if (req.body?.autoReviewThreshold !== undefined) {
        updates.autoReviewThreshold = Math.max(0, Math.min(100, Number(req.body.autoReviewThreshold) || 40));
      }
      if (Array.isArray(req.body?.prohibitedKeywords)) {
        updates.prohibitedKeywords = req.body.prohibitedKeywords.map(String).map((s: string) => s.trim()).filter(Boolean).slice(0, 50);
      }
      if (Array.isArray(req.body?.attributes)) {
        updates.attributes = req.body.attributes.slice(0, 20).map((a: any) => ({
          key: String(a.key || '').trim().replace(/[^a-zA-Z0-9_]/g, '').slice(0, 40),
          label: String(a.label || '').trim().slice(0, 60),
          type: ['text', 'number', 'select', 'boolean'].includes(a.type) ? a.type : 'text',
          required: Boolean(a.required),
          options: Array.isArray(a.options) ? a.options.map(String).map((o: string) => o.trim()).filter(Boolean).slice(0, 20) : undefined,
        })).filter((a: CategoryAttributeRecord) => a.key && a.label);
      }
      await c.categories.updateOne({ id: existing.id }, { $set: updates });
      await logAction(req, 'update_category', { categoryId: existing.id, name: updates.name ?? existing.name });
      res.json({ success: true, category: { ...existing, ...updates } });
    } catch (err: any) {
      res.status(500).json({ success: false, message: err.message });
    }
  });

  app.delete('/api/admin/categories/:id', adminMiddleware, requirePermission('catalog:manage'), async (req: any, res) => {
    try {
      const existing = await c.categories.findOne({ id: req.params.id });
      if (!existing) return res.status(404).json({ success: false, message: 'Category not found' });
      await c.categories.deleteOne({ id: existing.id });
      await logAction(req, 'delete_category', { categoryId: existing.id, name: existing.name });
      res.json({ success: true });
    } catch (err: any) {
      res.status(500).json({ success: false, message: err.message });
    }
  });

  // ── 6. Fraud & Risk Rules + Signals ───────────────────────────────────
  app.get('/api/admin/risk-rules', adminMiddleware, requirePermission('risk:manage'), async (_req, res) => {
    try {
      await ensureSeeded(c);
      const rules = await c.riskRules.find().sort({ updatedAt: -1 }).toArray();
      res.json({ success: true, rules });
    } catch (err: any) {
      res.status(500).json({ success: false, message: err.message });
    }
  });

  app.post('/api/admin/risk-rules', adminMiddleware, requirePermission('risk:manage'), async (req: any, res) => {
    try {
      const { name, type, pattern, severity = 'medium', action = 'flag', enabled = true } = req.body ?? {};
      const validTypes = ['keyword', 'off_platform_contact', 'price_anomaly', 'velocity'];
      const validSeverities = ['low', 'medium', 'high'];
      const validActions = ['flag', 'hold_review', 'alert'];
      if (typeof name !== 'string' || !name.trim() || !validTypes.includes(type) || typeof pattern !== 'string' || !pattern.trim()) {
        return res.status(400).json({ success: false, message: 'Rule name, type, and pattern are required' });
      }
      const rule: RiskRuleRecord = {
        id: `rule_${uid()}`,
        name: name.trim().slice(0, 100),
        type,
        pattern: pattern.trim().slice(0, 500),
        severity: validSeverities.includes(severity) ? severity : 'medium',
        action: validActions.includes(action) ? action : 'flag',
        enabled: Boolean(enabled),
        hitCount: 0,
        updatedAt: new Date().toISOString(),
      };
      await c.riskRules.insertOne(rule);
      await logAction(req, 'create_risk_rule', { ruleId: rule.id, type: rule.type, name: rule.name });
      res.status(201).json({ success: true, rule });
    } catch (err: any) {
      res.status(500).json({ success: false, message: err.message });
    }
  });

  app.patch('/api/admin/risk-rules/:id', adminMiddleware, requirePermission('risk:manage'), async (req: any, res) => {
    try {
      const existing = await c.riskRules.findOne({ id: req.params.id });
      if (!existing) return res.status(404).json({ success: false, message: 'Risk rule not found' });
      const updates: Partial<RiskRuleRecord> = { updatedAt: new Date().toISOString() };
      if (typeof req.body?.name === 'string' && req.body.name.trim()) updates.name = req.body.name.trim().slice(0, 100);
      if (typeof req.body?.pattern === 'string' && req.body.pattern.trim()) updates.pattern = req.body.pattern.trim().slice(0, 500);
      if (typeof req.body?.enabled === 'boolean') updates.enabled = req.body.enabled;
      if (['low', 'medium', 'high'].includes(req.body?.severity)) updates.severity = req.body.severity;
      if (['flag', 'hold_review', 'alert'].includes(req.body?.action)) updates.action = req.body.action;
      await c.riskRules.updateOne({ id: existing.id }, { $set: updates });
      await logAction(req, 'update_risk_rule', { ruleId: existing.id, enabled: updates.enabled });
      res.json({ success: true, rule: { ...existing, ...updates } });
    } catch (err: any) {
      res.status(500).json({ success: false, message: err.message });
    }
  });

  app.delete('/api/admin/risk-rules/:id', adminMiddleware, requirePermission('risk:manage'), async (req: any, res) => {
    try {
      const existing = await c.riskRules.findOne({ id: req.params.id });
      if (!existing) return res.status(404).json({ success: false, message: 'Risk rule not found' });
      await c.riskRules.deleteOne({ id: existing.id });
      await logAction(req, 'delete_risk_rule', { ruleId: existing.id, name: existing.name });
      res.json({ success: true });
    } catch (err: any) {
      res.status(500).json({ success: false, message: err.message });
    }
  });

  app.get('/api/admin/risk/signals', adminMiddleware, requirePermission('risk:manage'), async (_req, res) => {
    try {
      const [allUsers, allListings, recentMessages] = await Promise.all([
        c.users.find({}, { projection: { id: 1, name: 1, contactPhone: 1, email: 1, createdAt: 1 } }).toArray(),
        c.listings.find().sort({ createdAt: -1 }).limit(500).toArray(),
        c.messages.find().sort({ timestamp: -1 }).limit(500).toArray(),
      ]);

      // Shared phone clusters (possible multi-accounting)
      const phoneBuckets = new Map<string, Array<{ id: string; name: string }>>();
      for (const user of allUsers) {
        const phone = typeof user.contactPhone === 'string' ? user.contactPhone.replace(/\D/g, '') : '';
        if (phone.length >= 7) {
          const list = phoneBuckets.get(phone) ?? [];
          list.push({ id: user.id, name: user.name });
          phoneBuckets.set(phone, list);
        }
      }
      const sharedPhoneClusters = [...phoneBuckets.entries()]
        .filter(([, members]) => members.length > 1)
        .map(([phone, members]) => ({ phoneMasked: `***${phone.slice(-4)}`, count: members.length, accounts: members }));

      // Duplicate listing titles across catalog
      const titleBuckets = new Map<string, Array<{ id: string; userId: string; section: string }>>();
      for (const listing of allListings) {
        const title = String(listing.data?.title ?? listing.data?.name ?? '').trim().toLowerCase();
        if (title.length >= 6) {
          const list = titleBuckets.get(title) ?? [];
          list.push({ id: listing.id, userId: listing.userId, section: listing.section });
          titleBuckets.set(title, list);
        }
      }
      const duplicateTitles = [...titleBuckets.entries()]
        .filter(([, items]) => items.length > 1)
        .slice(0, 25)
        .map(([title, items]) => ({ title, count: items.length, listingIds: items.map(i => i.id) }));

      // High-risk listings
      const highRiskListings = allListings
        .filter(l => (l.riskScore ?? 0) >= 35 || l.status === 'flagged')
        .slice(0, 30)
        .map(l => ({
          id: l.id,
          title: l.data?.title ?? l.data?.name ?? 'Untitled',
          section: l.section,
          status: l.status,
          riskScore: l.riskScore ?? 0,
          riskFlags: l.riskFlags ?? [],
        }));

      // Scam keyword alerts in recent messages
      const rules = await c.riskRules.find({ enabled: true }).toArray();
      const keywordTerms = rules
        .filter(r => r.type === 'keyword' || r.type === 'off_platform_contact')
        .flatMap(r => r.pattern.split(',').map(t => t.trim().toLowerCase()).filter(Boolean));
      const messageAlerts = recentMessages
        .filter(m => typeof m.content === 'string' && keywordTerms.some(term => m.content.toLowerCase().includes(term)))
        .slice(0, 20)
        .map(m => ({ id: m.id, chatId: m.chatId, senderId: m.senderId, snippet: m.content.slice(0, 120), timestamp: m.timestamp }));

      res.json({
        success: true,
        signals: {
          sharedPhoneClusters,
          duplicateTitles,
          highRiskListings,
          messageAlerts,
        },
      });
    } catch (err: any) {
      res.status(500).json({ success: false, message: err.message });
    }
  });

  // ── 7. Non-Payment Ad Campaigns & Placement Manager ───────────────────
  app.get('/api/admin/ad-campaigns', adminMiddleware, requirePermission('ads:manage'), async (_req, res) => {
    try {
      const [campaigns, bizList] = await Promise.all([
        c.adCampaigns.find().sort({ updatedAt: -1 }).toArray(),
        c.businesses.find({}, { projection: { id: 1, name: 1 } }).toArray(),
      ]);
      const nameMap = new Map(bizList.map(b => [b.id, b.name]));
      res.json({
        success: true,
        campaigns: campaigns.map(camp => ({ ...camp, businessName: nameMap.get(camp.businessId) ?? camp.businessId })),
      });
    } catch (err: any) {
      res.status(500).json({ success: false, message: err.message });
    }
  });

  app.post('/api/admin/ad-campaigns', adminMiddleware, requirePermission('ads:manage'), async (req: any, res) => {
    try {
      const { businessId, slot = 'feed_card', tag, headline, targetVerticals = [], startDate, endDate, status = 'draft' } = req.body ?? {};
      const validSlots = ['hero_banner', 'feed_card', 'search_top', 'sidebar_spotlight'];
      const validStatuses = ['draft', 'pending', 'active', 'paused', 'ended'];
      if (typeof businessId !== 'string' || !businessId.trim() || typeof headline !== 'string' || !headline.trim()) {
        return res.status(400).json({ success: false, message: 'Business and campaign headline are required' });
      }
      const business = await c.businesses.findOne({ id: businessId.trim() });
      if (!business) return res.status(404).json({ success: false, message: 'Business not found' });
      const now = new Date().toISOString();
      const campaign: AdCampaignRecord = {
        id: `cmp_${uid()}`,
        businessId: business.id,
        slot: validSlots.includes(slot) ? slot : 'feed_card',
        tag: typeof tag === 'string' && tag.trim() ? tag.trim().slice(0, 40) : 'Sponsored Partner',
        headline: headline.trim().slice(0, 140),
        targetVerticals: Array.isArray(targetVerticals)
          ? targetVerticals.filter((v: string) => (SUPPORTED_VERTICALS as readonly string[]).includes(v))
          : [],
        startDate: typeof startDate === 'string' && startDate ? startDate : now.slice(0, 10),
        endDate: typeof endDate === 'string' && endDate ? endDate : new Date(Date.now() + 30 * 86_400_000).toISOString().slice(0, 10),
        status: validStatuses.includes(status) ? status : 'draft',
        impressions: business.adMetrics?.impressions ?? 0,
        clicks: business.adMetrics?.clicks ?? 0,
        updatedAt: now,
      };
      await c.adCampaigns.insertOne(campaign);
      if (campaign.status === 'active') {
        await c.businesses.updateOne({ id: business.id }, { $set: { isSponsored: true, adTag: campaign.tag, adHeadline: campaign.headline } });
      }
      await logAction(req, 'create_ad_campaign', { campaignId: campaign.id, businessId: business.id, slot: campaign.slot });
      res.status(201).json({ success: true, campaign: { ...campaign, businessName: business.name } });
    } catch (err: any) {
      res.status(500).json({ success: false, message: err.message });
    }
  });

  app.patch('/api/admin/ad-campaigns/:id', adminMiddleware, requirePermission('ads:manage'), async (req: any, res) => {
    try {
      const existing = await c.adCampaigns.findOne({ id: req.params.id });
      if (!existing) return res.status(404).json({ success: false, message: 'Campaign not found' });
      const updates: Partial<AdCampaignRecord> = { updatedAt: new Date().toISOString() };
      if (['hero_banner', 'feed_card', 'search_top', 'sidebar_spotlight'].includes(req.body?.slot)) updates.slot = req.body.slot;
      if (typeof req.body?.tag === 'string' && req.body.tag.trim()) updates.tag = req.body.tag.trim().slice(0, 40);
      if (typeof req.body?.headline === 'string' && req.body.headline.trim()) updates.headline = req.body.headline.trim().slice(0, 140);
      if (['draft', 'pending', 'active', 'paused', 'ended'].includes(req.body?.status)) updates.status = req.body.status;
      if (typeof req.body?.startDate === 'string') updates.startDate = req.body.startDate;
      if (typeof req.body?.endDate === 'string') updates.endDate = req.body.endDate;
      if (Array.isArray(req.body?.targetVerticals)) {
        updates.targetVerticals = req.body.targetVerticals.filter((v: string) => (SUPPORTED_VERTICALS as readonly string[]).includes(v));
      }
      await c.adCampaigns.updateOne({ id: existing.id }, { $set: updates });
      if (updates.status) {
        await c.businesses.updateOne({ id: existing.businessId }, {
          $set: {
            isSponsored: updates.status === 'active',
            adTag: updates.tag ?? existing.tag,
            adHeadline: updates.headline ?? existing.headline,
          },
        });
      }
      await logAction(req, 'update_ad_campaign', { campaignId: existing.id, status: updates.status ?? existing.status });
      res.json({ success: true, campaign: { ...existing, ...updates } });
    } catch (err: any) {
      res.status(500).json({ success: false, message: err.message });
    }
  });

  app.delete('/api/admin/ad-campaigns/:id', adminMiddleware, requirePermission('ads:manage'), async (req: any, res) => {
    try {
      const existing = await c.adCampaigns.findOne({ id: req.params.id });
      if (!existing) return res.status(404).json({ success: false, message: 'Campaign not found' });
      await c.adCampaigns.deleteOne({ id: existing.id });
      await logAction(req, 'delete_ad_campaign', { campaignId: existing.id });
      res.json({ success: true });
    } catch (err: any) {
      res.status(500).json({ success: false, message: err.message });
    }
  });

  // ── 8. CMS, Banners, Legal Policies & Notification Templates ──────────
  app.get('/api/admin/cms', adminMiddleware, requirePermission('cms:manage'), async (_req, res) => {
    try {
      await ensureSeeded(c);
      const items = await c.cmsItems.find().sort({ updatedAt: -1 }).toArray();
      res.json({ success: true, items });
    } catch (err: any) {
      res.status(500).json({ success: false, message: err.message });
    }
  });

  app.post('/api/admin/cms', adminMiddleware, requirePermission('cms:manage'), async (req: any, res) => {
    try {
      const { type, slug, title, body, ctaLabel, ctaUrl, placement = 'home_top', active = true, workflowStatus } = req.body ?? {};
      const validTypes = ['hero_banner', 'announcement_bar', 'featured_collection', 'legal_policy'];
      if (!validTypes.includes(type) || typeof title !== 'string' || !title.trim() || typeof body !== 'string') {
        return res.status(400).json({ success: false, message: 'Type, title, and body are required' });
      }
      if (ctaUrl && !isSafeHttpUrl(String(ctaUrl).trim())) {
        return res.status(400).json({ success: false, message: 'CTA URL must be a valid http(s) or relative path' });
      }
      const wantsPublish = workflowStatus === 'published' || (workflowStatus === undefined && Boolean(active));
      const needsComplianceGate = type === 'legal_policy' && wantsPublish && !canPublishLegalPolicy(req.staffRole);
      const effectiveWorkflow: 'draft' | 'pending_review' | 'published' = needsComplianceGate
        ? 'pending_review'
        : workflowStatus === 'draft' || workflowStatus === 'pending_review' || workflowStatus === 'published'
          ? workflowStatus
          : active
            ? 'published'
            : 'draft';
      const item: CmsItemRecord = {
        id: `cms_${uid()}`,
        type,
        slug: (typeof slug === 'string' && slug.trim() ? slug : title).trim().toLowerCase().replace(/[^a-z0-9-]+/g, '-').slice(0, 64),
        title: title.trim().slice(0, 140),
        body: body.trim().slice(0, 4000),
        ctaLabel: typeof ctaLabel === 'string' ? ctaLabel.trim().slice(0, 40) : undefined,
        ctaUrl: typeof ctaUrl === 'string' && ctaUrl.trim() ? ctaUrl.trim().slice(0, 300) : undefined,
        placement: typeof placement === 'string' && placement.trim() ? placement.trim().slice(0, 60) : 'home_top',
        active: effectiveWorkflow === 'published' ? Boolean(active) : false,
        workflowStatus: effectiveWorkflow,
        version: 1,
        updatedBy: requestActorId(req),
        updatedAt: new Date().toISOString(),
      };
      await c.cmsItems.insertOne(item);
      let approvalCreated = false;
      if (needsComplianceGate) {
        await c.approvalRequests.insertOne({
          id: `apr_${uid()}`,
          actionType: 'legal_policy_publish',
          summary: `Publish legal policy: ${item.title}`,
          targetId: item.id,
          requestedBy: requestActorId(req),
          status: 'pending',
          createdAt: new Date().toISOString(),
        });
        approvalCreated = true;
      }
      await logAction(req, 'create_cms_item', { cmsId: item.id, type: item.type, title: item.title, workflowStatus: effectiveWorkflow, approvalCreated });
      res.status(201).json({
        success: true,
        item,
        ...(approvalCreated ? { message: 'Saved as Pending Review — legal policies require Compliance or Super Admin approval to publish.' } : {}),
      });
    } catch (err: any) {
      res.status(500).json({ success: false, message: err.message });
    }
  });

  app.patch('/api/admin/cms/:id', adminMiddleware, requirePermission('cms:manage'), async (req: any, res) => {
    try {
      const existing = await c.cmsItems.findOne({ id: req.params.id });
      if (!existing) return res.status(404).json({ success: false, message: 'CMS item not found' });
      if (req.body?.ctaUrl && !isSafeHttpUrl(String(req.body.ctaUrl).trim())) {
        return res.status(400).json({ success: false, message: 'CTA URL must be a valid http(s) or relative path' });
      }
      const updates: Partial<CmsItemRecord> = {
        version: (existing.version ?? 1) + 1,
        updatedBy: requestActorId(req),
        updatedAt: new Date().toISOString(),
      };
      if (typeof req.body?.title === 'string' && req.body.title.trim()) updates.title = req.body.title.trim().slice(0, 140);
      if (typeof req.body?.body === 'string') updates.body = req.body.body.trim().slice(0, 4000);
      if (typeof req.body?.ctaLabel === 'string') updates.ctaLabel = req.body.ctaLabel.trim().slice(0, 40);
      if (typeof req.body?.ctaUrl === 'string') updates.ctaUrl = req.body.ctaUrl.trim().slice(0, 300) || undefined;
      if (typeof req.body?.placement === 'string' && req.body.placement.trim()) updates.placement = req.body.placement.trim().slice(0, 60);
      if (typeof req.body?.active === 'boolean') updates.active = req.body.active;
      if (req.body?.workflowStatus === 'draft' || req.body?.workflowStatus === 'pending_review' || req.body?.workflowStatus === 'published') {
        updates.workflowStatus = req.body.workflowStatus;
      }

      let approvalCreated = false;
      const wantsPublish = (updates.active === true || updates.workflowStatus === 'published');
      if (existing.type === 'legal_policy' && wantsPublish && !canPublishLegalPolicy(req.staffRole)) {
        updates.active = false;
        updates.workflowStatus = 'pending_review';
        await c.approvalRequests.insertOne({
          id: `apr_${uid()}`,
          actionType: 'legal_policy_publish',
          summary: `Publish updated legal policy: ${updates.title ?? existing.title} (v${updates.version})`,
          targetId: existing.id,
          requestedBy: requestActorId(req),
          status: 'pending',
          createdAt: new Date().toISOString(),
        });
        approvalCreated = true;
      }

      await c.cmsItems.updateOne({ id: existing.id }, { $set: updates });
      await logAction(req, 'update_cms_item', { cmsId: existing.id, version: updates.version, approvalCreated });
      res.json({
        success: true,
        item: { ...existing, ...updates },
        ...(approvalCreated ? { message: 'Submitted for Compliance sign-off before going live.' } : {}),
      });
    } catch (err: any) {
      res.status(500).json({ success: false, message: err.message });
    }
  });

  app.delete('/api/admin/cms/:id', adminMiddleware, requirePermission('cms:manage'), async (req: any, res) => {
    try {
      const existing = await c.cmsItems.findOne({ id: req.params.id });
      if (!existing) return res.status(404).json({ success: false, message: 'CMS item not found' });
      await c.cmsItems.deleteOne({ id: existing.id });
      await logAction(req, 'delete_cms_item', { cmsId: existing.id, title: existing.title });
      res.json({ success: true });
    } catch (err: any) {
      res.status(500).json({ success: false, message: err.message });
    }
  });

  app.get('/api/admin/notification-templates', adminMiddleware, requirePermission('cms:manage'), async (_req, res) => {
    try {
      await ensureSeeded(c);
      const templates = await c.notificationTemplates.find().toArray();
      res.json({ success: true, templates });
    } catch (err: any) {
      res.status(500).json({ success: false, message: err.message });
    }
  });

  app.put('/api/admin/notification-templates/:key', adminMiddleware, requirePermission('cms:manage'), async (req: any, res) => {
    try {
      const { subject, body, channel } = req.body ?? {};
      if (typeof subject !== 'string' || !subject.trim() || typeof body !== 'string' || !body.trim()) {
        return res.status(400).json({ success: false, message: 'Subject and body are required' });
      }
      const existing = await c.notificationTemplates.findOne({ key: req.params.key });
      const updated: NotificationTemplateRecord = {
        id: existing?.id ?? req.params.key,
        key: req.params.key,
        channel: ['in_app', 'email', 'push'].includes(channel) ? channel : existing?.channel ?? 'in_app',
        subject: subject.trim().slice(0, 140),
        body: body.trim().slice(0, 4000),
        variables: existing?.variables ?? [],
        updatedAt: new Date().toISOString(),
      };
      await c.notificationTemplates.updateOne({ key: updated.key }, { $set: updated }, { upsert: true });
      await logAction(req, 'update_notification_template', { key: updated.key });
      res.json({ success: true, template: updated });
    } catch (err: any) {
      res.status(500).json({ success: false, message: err.message });
    }
  });

  // ── 9. Four-Eyes / Maker-Checker Approval Queue ───────────────────────
  app.get('/api/admin/approvals', adminMiddleware, requirePermission('approvals:review'), async (_req, res) => {
    try {
      const [requests, allUsers] = await Promise.all([
        c.approvalRequests.find().sort({ createdAt: -1 }).limit(200).toArray(),
        c.users.find({}, { projection: { id: 1, name: 1 } }).toArray(),
      ]);
      const nameMap = new Map(allUsers.map(u => [u.id, u.name]));
      res.json({
        success: true,
        approvals: requests.map(r => ({
          ...r,
          requestedByName: nameMap.get(r.requestedBy) ?? r.requestedBy,
          reviewedByName: r.reviewedBy ? nameMap.get(r.reviewedBy) ?? r.reviewedBy : undefined,
        })),
      });
    } catch (err: any) {
      res.status(500).json({ success: false, message: err.message });
    }
  });

  app.post('/api/admin/approvals', adminMiddleware, requirePermission('overview:read'), async (req: any, res) => {
    try {
      const { actionType, summary, targetId, payload } = req.body ?? {};
      const validTypes = ['mass_outreach', 'bulk_delete_listings', 'permanent_ban', 'gdpr_erasure', 'legal_policy_publish'];
      if (!validTypes.includes(actionType) || typeof summary !== 'string' || summary.trim().length < 5) {
        return res.status(400).json({ success: false, message: 'Valid action type and summary are required' });
      }
      if (!canRequestApprovalAction(req.staffRole, actionType)) {
        return res.status(403).json({
          success: false,
          message: `Your role (${req.staffRole}) is not authorized to submit "${actionType}" approval requests.`,
        });
      }
      const approval: ApprovalRequestRecord = {
        id: `apr_${uid()}`,
        actionType,
        summary: summary.trim().slice(0, 500),
        targetId: typeof targetId === 'string' ? targetId.slice(0, 120) : undefined,
        payload: payload && typeof payload === 'object' && !Array.isArray(payload) ? payload : undefined,
        requestedBy: requestActorId(req),
        status: 'pending',
        createdAt: new Date().toISOString(),
      };
      await c.approvalRequests.insertOne(approval);
      await logAction(req, 'request_four_eyes_approval', { approvalId: approval.id, actionType: approval.actionType });
      if (c.staffNotifications) {
        const approvers = await c.users.find({ role: 'admin' }).toArray();
        for (const a of approvers) {
          if (a.id !== req.user.userId && (a.staffRole === 'superadmin' || a.staffRole === 'compliance')) {
            await c.staffNotifications.insertOne({
              id: `ntf_${uid()}`,
              recipientId: a.id,
              type: 'approval_requested',
              title: `Approval needed: ${actionType.replace(/_/g, ' ')}`,
              body: approval.summary,
              href: '/admin?tab=approvals',
              read: false,
              createdAt: new Date().toISOString(),
            });
          }
        }
      }
      emit('approvals', 'approval_requested', approval.id);
      res.status(201).json({ success: true, approval });
    } catch (err: any) {
      res.status(500).json({ success: false, message: err.message });
    }
  });

  app.patch('/api/admin/approvals/:id/decide', adminMiddleware, requirePermission('approvals:review'), async (req: any, res) => {
    try {
      const existing = await c.approvalRequests.findOne({ id: req.params.id });
      if (!existing) return res.status(404).json({ success: false, message: 'Approval request not found' });
      if (existing.status !== 'pending') {
        return res.status(409).json({ success: false, message: 'Approval request has already been decided' });
      }
      const actorId = requestActorId(req);
      const decisionCheck = evaluateApprovalDecision({
        actionType: existing.actionType,
        requestedBy: existing.requestedBy,
        actorId,
        actorRole: req.staffRole,
        breakGlass: Boolean(req.body?.breakGlass),
        note: typeof req.body?.note === 'string' ? req.body.note : '',
      });
      if (!decisionCheck.allowed) {
        return res.status(decisionCheck.status ?? 403).json({ success: false, message: decisionCheck.error });
      }
      const decision = req.body?.decision;
      if (decision !== 'approved' && decision !== 'rejected') {
        return res.status(400).json({ success: false, message: 'Decision must be approved or rejected' });
      }
      const updates: Partial<ApprovalRequestRecord> = {
        status: decision as 'approved' | 'rejected',
        reviewedBy: actorId,
        reviewNote: typeof req.body?.note === 'string' ? req.body.note.trim().slice(0, 1000) : '',
        reviewedAt: new Date().toISOString(),
        ...(decisionCheck.isBreakGlass ? { breakGlass: true } : {}),
      };
      await c.approvalRequests.updateOne({ id: existing.id }, { $set: updates });

      let executionResult: Record<string, unknown> | undefined;
      if (decision === 'approved') {
        if (existing.actionType === 'gdpr_erasure' && existing.targetId) {
          await c.users.updateOne({ id: existing.targetId }, {
            $set: {
              name: 'Deleted User',
              email: undefined,
              contactPhone: undefined,
              bio: '',
              deletedAt: updates.reviewedAt,
              deletedBy: actorId,
            },
          });
          const pendingErasures = await c.gdprRequests.find({ userId: existing.targetId, type: 'erasure' }).toArray();
          for (const g of pendingErasures) {
            if (g.status === 'pending' || g.status === 'in_progress') {
              await c.gdprRequests.updateOne({ id: g.id }, {
                $set: { status: 'completed', processedAt: updates.reviewedAt, processedBy: actorId, note: `Auto-completed via approval ${existing.id}` },
              });
            }
          }
          executionResult = { executed: true, action: 'account_anonymized', userId: existing.targetId };
        } else if (existing.actionType === 'permanent_ban' && existing.targetId) {
          await c.userRestrictions.insertOne({
            id: `rst_${uid()}`,
            userId: existing.targetId,
            type: 'ban',
            reason: existing.summary,
            startDate: updates.reviewedAt,
            createdBy: actorId,
            status: 'active',
          });
          executionResult = { executed: true, action: 'permanent_ban_applied', userId: existing.targetId };
        } else if (existing.actionType === 'bulk_delete_listings' && Array.isArray(existing.payload?.listingIds)) {
          let deleted = 0;
          for (const id of existing.payload.listingIds.slice(0, 100)) {
            if (typeof id === 'string') {
              const target = await c.listings.findOne({ id });
              if (target) {
                await c.listings.deleteOne({ id });
                deleted += 1;
              }
            }
          }
          executionResult = { executed: true, action: 'bulk_listings_deleted', deleted };
        } else if (existing.actionType === 'legal_policy_publish' && existing.targetId) {
          const cmsDoc = await c.cmsItems.findOne({ id: existing.targetId });
          if (cmsDoc) {
            await c.cmsItems.updateOne({ id: cmsDoc.id }, {
              $set: { active: true, workflowStatus: 'published', updatedAt: updates.reviewedAt, updatedBy: actorId },
            });
            executionResult = { executed: true, action: 'legal_policy_published', cmsId: cmsDoc.id };
          }
        } else if (existing.actionType === 'mass_outreach') {
          const recipientIds = Array.isArray(existing.payload?.recipientIds)
            ? (existing.payload.recipientIds as unknown[]).filter((x): x is string => typeof x === 'string')
            : [];
          const messageBody = typeof existing.payload?.message === 'string' ? existing.payload.message.trim() : existing.summary;
          let dispatched = 0;
          for (const recipientId of recipientIds.slice(0, 250)) {
            const chatId = [actorId, recipientId].sort().join('-');
            await c.messages.insertOne({
              id: `mo_${existing.id}_${recipientId}`,
              chatId,
              senderId: actorId,
              recipientId,
              participantIds: [actorId, recipientId],
              content: messageBody,
              timestamp: updates.reviewedAt,
              status: 'sent',
            });
            dispatched += 1;
          }
          executionResult = {
            executed: true,
            action: recipientIds.length > 0 ? 'mass_outreach_dispatched' : 'mass_outreach_authorized',
            dispatchedCount: dispatched,
          };
        }
      }

      if (c.staffNotifications) {
        if (decisionCheck.isBreakGlass) {
          const superadmins = await c.users.find({ role: 'admin' }).toArray();
          for (const s of superadmins) {
            if (s.staffRole === 'superadmin' || s.staffRole === 'compliance') {
              await c.staffNotifications.insertOne({
                id: `ntf_${uid()}`,
                recipientId: s.id,
                type: 'break_glass_alert',
                title: `Break-glass self-approval: ${existing.actionType}`,
                body: `${existing.summary} — Reason: ${updates.reviewNote}`,
                href: '/admin?tab=approvals',
                read: false,
                createdAt: new Date().toISOString(),
              });
            }
          }
        }
        if (existing.requestedBy && existing.requestedBy !== actorId) {
          await c.staffNotifications.insertOne({
            id: `ntf_${uid()}`,
            recipientId: existing.requestedBy,
            type: 'approval_decided',
            title: `Approval ${decision}: ${existing.actionType.replace(/_/g, ' ')}`,
            body: updates.reviewNote || existing.summary,
            href: '/admin?tab=approvals',
            read: false,
            createdAt: new Date().toISOString(),
          });
        }
      }

      await logAction(req, decisionCheck.isBreakGlass ? 'decide_four_eyes_break_glass' : 'decide_four_eyes_approval', {
        approvalId: existing.id,
        decision,
        actionType: existing.actionType,
        breakGlass: decisionCheck.isBreakGlass,
        executionResult,
      });
      emit('approvals', 'approval_decided', existing.id);
      if (existing.actionType === 'gdpr_erasure') emit('compliance', 'gdpr_updated', existing.targetId);
      res.json({ success: true, approval: { ...existing, ...updates }, executionResult });
    } catch (err: any) {
      res.status(500).json({ success: false, message: err.message });
    }
  });

  // ── 10. Compliance & GDPR Export / Erasure ────────────────────────────
  app.get('/api/admin/compliance/requests', adminMiddleware, requirePermission('compliance:manage'), async (_req, res) => {
    try {
      const [requests, allUsers, profiles] = await Promise.all([
        c.gdprRequests.find().sort({ requestedAt: -1 }).limit(200).toArray(),
        c.users.find({}, { projection: { id: 1, name: 1, email: 1 } }).toArray(),
        c.crmProfiles.find().toArray(),
      ]);
      const userMap = new Map(allUsers.map(u => [u.id, u]));
      const consentSummary = profiles.reduce((acc, p) => {
        const key = p.marketingConsent || 'unknown';
        acc[key] = (acc[key] ?? 0) + 1;
        return acc;
      }, {} as Record<string, number>);
      res.json({
        success: true,
        requests: requests.map(r => ({
          ...r,
          userName: userMap.get(r.userId)?.name ?? r.userId,
          userEmail: userMap.get(r.userId)?.email,
        })),
        consentSummary,
      });
    } catch (err: any) {
      res.status(500).json({ success: false, message: err.message });
    }
  });

  app.post('/api/admin/compliance/requests', adminMiddleware, requirePermission('compliance:manage'), async (req: any, res) => {
    try {
      const { userId, type, reason } = req.body ?? {};
      if (typeof userId !== 'string' || !userId.trim() || (type !== 'export' && type !== 'erasure')) {
        return res.status(400).json({ success: false, message: 'User ID and request type (export/erasure) are required' });
      }
      const user = await c.users.findOne({ id: userId.trim() });
      if (!user) return res.status(404).json({ success: false, message: 'User not found' });
      const record: GdprRequestRecord = {
        id: `gdpr_${uid()}`,
        userId: user.id,
        type,
        status: 'pending',
        reason: typeof reason === 'string' ? reason.trim().slice(0, 500) : '',
        requestedAt: new Date().toISOString(),
      };
      await c.gdprRequests.insertOne(record);
      if (type === 'erasure') {
        await c.approvalRequests.insertOne({
          id: `apr_${uid()}`,
          actionType: 'gdpr_erasure',
          summary: `GDPR erasure request for account ${user.name} (${user.id})`,
          targetId: user.id,
          requestedBy: requestActorId(req),
          status: 'pending',
          createdAt: new Date().toISOString(),
        });
      }
      await logAction(req, 'create_gdpr_request', { gdprId: record.id, userId: user.id, type });
      res.status(201).json({ success: true, request: { ...record, userName: user.name, userEmail: user.email } });
    } catch (err: any) {
      res.status(500).json({ success: false, message: err.message });
    }
  });

  app.patch('/api/admin/compliance/requests/:id', adminMiddleware, requirePermission('compliance:manage'), async (req: any, res) => {
    try {
      const existing = await c.gdprRequests.findOne({ id: req.params.id });
      if (!existing) return res.status(404).json({ success: false, message: 'Compliance request not found' });
      const validStatuses = ['pending', 'in_progress', 'completed', 'rejected'];
      if (!validStatuses.includes(req.body?.status)) {
        return res.status(400).json({ success: false, message: 'Invalid status' });
      }
      const updates: Partial<GdprRequestRecord> = {
        status: req.body.status,
        note: typeof req.body?.note === 'string' ? req.body.note.trim().slice(0, 1000) : existing.note,
      };
      if (updates.status === 'completed' || updates.status === 'rejected') {
        updates.processedAt = new Date().toISOString();
        updates.processedBy = requestActorId(req);
      }
      if (existing.type === 'erasure' && updates.status === 'completed') {
        const approvals = await c.approvalRequests.find({ actionType: 'gdpr_erasure', targetId: existing.userId, status: 'approved' }).toArray();
        if (approvals.length === 0 && req.staffRole !== 'superadmin') {
          return res.status(403).json({
            success: false,
            message: 'An approved Four-Eyes authorization request is required before completing GDPR erasure.',
          });
        }
        await c.users.updateOne({ id: existing.userId }, {
          $set: {
            name: 'Deleted User',
            email: undefined,
            contactPhone: undefined,
            bio: '',
            deletedAt: new Date().toISOString(),
            deletedBy: requestActorId(req),
          },
        });
      }
      await c.gdprRequests.updateOne({ id: existing.id }, { $set: updates });
      await logAction(req, 'process_gdpr_request', { gdprId: existing.id, userId: existing.userId, type: existing.type, status: updates.status });
      emit('compliance', 'gdpr_updated', existing.id);
      res.json({ success: true, request: { ...existing, ...updates } });
    } catch (err: any) {
      res.status(500).json({ success: false, message: err.message });
    }
  });

  app.get('/api/admin/compliance/users/:id/export', adminMiddleware, requirePermission('compliance:manage'), exportLimiter.middleware('gdpr_export'), async (req: any, res) => {
    try {
      const userId = req.params.id;
      const user = await c.users.findOne({ id: userId });
      if (!user) return res.status(404).json({ success: false, message: 'User not found' });
      const [userListings, userOrdersAsBuyer, userOrdersAsSeller, userTickets, userMessages, userCrm] = await Promise.all([
        c.listings.find({ userId }).toArray(),
        c.sellerOrders.find({ buyerId: userId }).toArray(),
        c.sellerOrders.find({ sellerId: userId }).toArray(),
        c.supportTickets.find({ userId }).toArray(),
        c.messages.find({ senderId: userId }).toArray(),
        c.crmProfiles.findOne({ userId }),
      ]);
      await logAction(req, 'export_gdpr_user_bundle', { targetUserId: userId });
      const safeProfile = { ...user };
      delete safeProfile.passwordHash;
      res.json({
        success: true,
        bundle: {
          exportedAt: new Date().toISOString(),
          profile: safeProfile,
          crmConsent: userCrm?.marketingConsent ?? 'unknown',
          listings: userListings,
          orders: { asBuyer: userOrdersAsBuyer, asSeller: userOrdersAsSeller },
          supportTickets: userTickets,
          messagesSent: userMessages.length,
        },
      });
    } catch (err: any) {
      res.status(500).json({ success: false, message: err.message });
    }
  });

  // ── 11. Staff Moderation Vertical Scope & Session Revocation ──────────
  app.patch('/api/admin/staff/:id/moderation-scope', adminMiddleware, requirePermission('staff:manage'), async (req: any, res) => {
    try {
      const user = await c.users.findOne({ id: req.params.id });
      if (!user) return res.status(404).json({ success: false, message: 'Staff account not found' });
      const verticals = Array.isArray(req.body?.verticals)
        ? req.body.verticals.filter((v: string) => (SUPPORTED_VERTICALS as readonly string[]).includes(v))
        : [];
      await c.users.updateOne({ id: user.id }, { $set: { moderationVerticals: verticals } });
      await logAction(req, 'update_staff_moderation_scope', { targetUserId: user.id, verticals });
      res.json({ success: true, moderationVerticals: verticals });
    } catch (err: any) {
      res.status(500).json({ success: false, message: err.message });
    }
  });

  app.post('/api/admin/staff/:id/force-logout', adminMiddleware, requirePermission('staff:manage'), async (req: any, res) => {
    try {
      const user = await c.users.findOne({ id: req.params.id });
      if (!user) return res.status(404).json({ success: false, message: 'Staff account not found' });
      const sessionsRevokedAt = new Date().toISOString();
      await c.users.updateOne({ id: user.id }, { $set: { sessionsRevokedAt } });
      await logAction(req, 'force_logout_staff', { targetUserId: user.id, sessionsRevokedAt });
      res.json({ success: true, sessionsRevokedAt });
    } catch (err: any) {
      res.status(500).json({ success: false, message: err.message });
    }
  });

  // ── 12. Business Intelligence & Recharts Data Endpoint ────────────────
  app.get('/api/admin/analytics/bi', adminMiddleware, requirePermission('system:audit_logs'), async (_req, res) => {
    try {
      const [allListings, allOrders, allInteractions, allTickets, allVerifications, analyticsRows] = await Promise.all([
        c.listings.find().toArray(),
        c.sellerOrders.find().toArray(),
        c.listingInteractions.find().toArray(),
        c.supportTickets.find().toArray(),
        c.verificationRequests.find().toArray(),
        c.analytics.find().sort({ date: -1 }).limit(14).toArray(),
      ]);

      const byVertical = SUPPORTED_VERTICALS.map(vertical => {
        const subset = allListings.filter(l => l.section === vertical);
        return {
          vertical,
          total: subset.length,
          active: subset.filter(l => l.status === 'active').length,
          pending: subset.filter(l => l.status === 'pending_review').length,
          flagged: subset.filter(l => l.status === 'flagged').length,
        };
      });

      const statusCounts = new Map<string, number>();
      for (const l of allListings) statusCounts.set(l.status, (statusCounts.get(l.status) ?? 0) + 1);
      const byListingStatus = [...statusCounts.entries()].map(([status, count]) => ({ status, count }));

      const orderStatusCounts = new Map<string, number>();
      for (const o of allOrders) orderStatusCounts.set(o.status, (orderStatusCounts.get(o.status) ?? 0) + 1);
      const byOrderStatus = [...orderStatusCounts.entries()].map(([status, count]) => ({ status, count }));

      const views = allInteractions.filter(i => i.type === 'view').length;
      const saves = allInteractions.filter(i => i.type === 'save').length;
      const inquiries = allInteractions.filter(i => i.type === 'inquiry').length;
      const funnel = [
        { stage: 'Views', count: views },
        { stage: 'Saves', count: saves },
        { stage: 'Inquiries', count: inquiries },
        { stage: 'Orders', count: allOrders.length },
      ];

      const openTickets = allTickets.filter(t => t.status !== 'resolved' && t.status !== 'closed');
      const slaEvaluations = openTickets.map(t => evaluateTicketSla({
        createdAt: t.createdAt,
        priority: t.priority,
        status: t.status,
        firstResponseAt: t.firstResponseAt,
      }));
      const ticketSla = [
        { bucket: 'On track', count: slaEvaluations.filter(s => s.state === 'ok').length },
        { bucket: 'Paused', count: slaEvaluations.filter(s => s.state === 'paused').length },
        { bucket: 'At risk', count: slaEvaluations.filter(s => s.state === 'at_risk').length },
        { bucket: 'Breached', count: slaEvaluations.filter(s => s.state === 'breached').length },
      ];

      const verifCounts = new Map<string, number>();
      for (const v of allVerifications) verifCounts.set(v.status, (verifCounts.get(v.status) ?? 0) + 1);
      const verifications = ['pending', 'approved', 'rejected'].map(status => ({ status, count: verifCounts.get(status) ?? 0 }));

      const dailyUsage = analyticsRows
        .map(row => ({
          date: row.date,
          pageViews: Object.values(row.pageViews ?? {}).reduce<number>((sum, val) => sum + Number(val || 0), 0),
          actions: Object.values(row.userActions ?? {}).reduce<number>((sum, val) => sum + Number(val || 0), 0),
        }))
        .reverse();

      const ratedTickets = allTickets.filter(t => typeof t.csatRating === 'number' && t.csatRating >= 1 && t.csatRating <= 5);
      const csatDistribution = [1, 2, 3, 4, 5].map(rating => ({
        rating,
        count: ratedTickets.filter(t => t.csatRating === rating).length,
      }));
      const csat = {
        average: ratedTickets.length > 0
          ? Number((ratedTickets.reduce((sum, t) => sum + Number(t.csatRating), 0) / ratedTickets.length).toFixed(2))
          : null,
        count: ratedTickets.length,
        distribution: csatDistribution,
      };

      res.json({
        success: true,
        bi: {
          byVertical,
          byListingStatus,
          byOrderStatus,
          funnel,
          ticketSla,
          dailyUsage,
          verifications,
          csat,
        },
      });
    } catch (err: any) {
      res.status(500).json({ success: false, message: err.message });
    }
  });
}
