import type { StaffRole } from '@/config/adminAccess';

export interface AdminStats {
  totalUsers: number;
  totalMessages: number;
  totalGroups: number;
  lastUpdated: Date;
}

export interface AdminStaffMember {
  id: string;
  name: string;
  email?: string;
  staffRole: StaffRole;
  createdAt: string;
  setupPending?: boolean;
  moderationVerticals?: string[];
  sessionsRevokedAt?: string;
}

export interface AdminLog {
  action: string;
  performedBy: string;
  timestamp: Date;
  details: Record<string, unknown>;
}

export interface AdminAction {
  type: 'user_management' | 'content_moderation' | 'system_config';
  status: 'pending' | 'completed' | 'failed';
  createdAt: Date;
  completedAt?: Date;
  performedBy: string;
  details: Record<string, unknown>;
}

export interface FeatureFlag {
  name: string;
  enabled: boolean;
  description: string;
  scope: 'global' | 'user';
  targetUsers?: string[]; // User IDs if scope is 'user'
  lastModified: Date;
  modifiedBy: string;
}

export interface UserActivity {
  userId: string;
  action: string;
  timestamp: Date;
  details: Record<string, unknown>;
  ip?: string;
  userAgent?: string;
}

export interface UserRestriction {
  id: string;
  userId: string;
  userName?: string;
  type: 'ban' | 'suspend' | 'restrict';
  reason: string;
  startDate: Date | string;
  endDate?: Date | string;
  createdBy: string;
  status: 'active' | 'expired' | 'lifted';
  appeal?: {
    id: string;
    reason: string;
    status: 'pending' | 'granted' | 'denied';
    submittedAt: Date | string;
    reviewedAt?: Date | string;
    reviewedBy?: string;
    decisionNote?: string;
  };
}

export interface AdminOrder {
  id: string;
  listingId: string;
  listingTitle: string;
  listingImage?: string;
  sellerId: string;
  sellerName?: string;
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
}

export interface AdminDispute {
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
  status: 'open' | 'investigating' | 'resolved' | 'dismissed';
  assignedTo?: string;
  resolutionNote?: string;
  createdAt: string;
  updatedAt: string;
}

export interface CategoryAttribute {
  key: string;
  label: string;
  type: 'text' | 'number' | 'select' | 'boolean';
  required: boolean;
  options?: string[];
}

export interface CategoryDefinition {
  id: string;
  vertical: 'marketplace' | 'real-estate' | 'job' | 'transport' | 'service' | 'event';
  slug: string;
  name: string;
  description?: string;
  enabled: boolean;
  autoReviewThreshold?: number;
  prohibitedKeywords: string[];
  attributes: CategoryAttribute[];
  updatedAt: string;
}

export interface RiskRule {
  id: string;
  name: string;
  type: 'keyword' | 'off_platform_contact' | 'price_anomaly' | 'velocity';
  pattern: string;
  severity: 'low' | 'medium' | 'high';
  action: 'flag' | 'hold_review' | 'alert';
  enabled: boolean;
  hitCount: number;
  updatedAt: string;
}

export interface AdCampaign {
  id: string;
  businessId: string;
  businessName?: string;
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
}

export interface CmsItem {
  id: string;
  type: 'hero_banner' | 'announcement_bar' | 'featured_collection' | 'legal_policy';
  slug: string;
  title: string;
  body: string;
  ctaLabel?: string;
  ctaUrl?: string;
  placement: string;
  active: boolean;
  version: number;
  updatedBy?: string;
  updatedAt: string;
}

export interface NotificationTemplate {
  key: string;
  channel: 'in_app' | 'email' | 'push';
  subject: string;
  body: string;
  variables: string[];
  updatedAt: string;
}

export interface ApprovalRequest {
  id: string;
  actionType: 'mass_outreach' | 'bulk_delete_listings' | 'permanent_ban' | 'gdpr_erasure';
  summary: string;
  targetId?: string;
  payload?: Record<string, unknown>;
  requestedBy: string;
  requestedByName?: string;
  status: 'pending' | 'approved' | 'rejected';
  reviewedBy?: string;
  reviewedByName?: string;
  reviewNote?: string;
  createdAt: string;
  reviewedAt?: string;
}

export interface GdprRequest {
  id: string;
  userId: string;
  userName?: string;
  userEmail?: string;
  type: 'export' | 'erasure';
  status: 'pending' | 'in_progress' | 'completed' | 'rejected';
  reason?: string;
  note?: string;
  requestedAt: string;
  processedAt?: string;
  processedBy?: string;
}

export interface BiAnalyticsResponse {
  byVertical: Array<{ vertical: string; total: number; active: number; pending: number; flagged: number }>;
  byListingStatus: Array<{ status: string; count: number }>;
  byOrderStatus: Array<{ status: string; count: number }>;
  funnel: Array<{ stage: string; count: number }>;
  ticketSla: Array<{ bucket: string; count: number }>;
  dailyUsage: Array<{ date: string; pageViews: number; actions: number }>;
  verifications: Array<{ status: string; count: number }>;
  csat?: {
    average: number | null;
    count: number;
    distribution: Array<{ rating: number; count: number }>;
  };
}
