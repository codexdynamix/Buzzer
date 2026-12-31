const ANALYTICS_PAGES = new Set([
  'home', 'admin', 'auth', 'storefront', 'listing-detail', 'saved', 'recently-viewed',
  'compare', 'price-alerts', 'profile', 'orders', 'reels', 'messages', 'marketplace',
  'jobs', 'services', 'real-estate', 'transport', 'events', 'my-listings', 'settings',
  'help', 'business',
]);

const ANALYTICS_ACTIONS = new Set([
  'search', 'listing_view', 'listing_save', 'listing_share', 'listing_inquiry',
  'order_created', 'message_sent', 'support_ticket_created', 'signup', 'login',
]);

export function isAllowedAnalyticsPage(value: unknown): value is string {
  return typeof value === 'string' && ANALYTICS_PAGES.has(value);
}

export function isAllowedAnalyticsAction(value: unknown): value is string {
  return typeof value === 'string' && ANALYTICS_ACTIONS.has(value);
}

export type PlatformOrderStatus = 'new' | 'confirmed' | 'fulfilled' | 'cancelled';

export function canChangeOrderStatus(
  current: PlatformOrderStatus,
  next: PlatformOrderStatus,
  actor: 'buyer' | 'seller',
): boolean {
  if (actor === 'buyer') return current === 'new' && next === 'cancelled';
  const transitions: Record<PlatformOrderStatus, PlatformOrderStatus[]> = {
    new: ['confirmed', 'cancelled'],
    confirmed: ['fulfilled', 'cancelled'],
    fulfilled: [],
    cancelled: [],
  };
  return transitions[current]?.includes(next) ?? false;
}
