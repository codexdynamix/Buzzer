export type SafetyNudge = {
  severity: 'info' | 'warning';
  code: string;
  message: string;
};

const SAFETY_RULES: Array<{ code: string; severity: 'info' | 'warning'; regex: RegExp; message: string }> = [
  {
    code: 'gift_card_request',
    severity: 'warning',
    regex: /\b(gift\s*card|itunes\s*card|steam\s*card|google\s*play\s*card|amazon\s*card)\b/i,
    message: 'Gift cards are commonly used in scams. Never pay strangers with gift cards.',
  },
  {
    code: 'advance_transfer',
    severity: 'warning',
    regex: /\b(western\s*union|moneygram|wire\s*transfer|crypto\s*only|send\s*deposit\s*first|pay\s*upfront|cashapp|venmo|zelle)\b/i,
    message: 'Buzzer does not process payments. Avoid sending advance transfers before inspecting an item in person.',
  },
  {
    code: 'off_platform_link',
    severity: 'info',
    regex: /\b(https?:\/\/[^\s]+|bit\.ly\/|tinyurl\.com\/|t\.me\/)\b/i,
    message: 'Double-check external links before opening them and keep negotiation details in Buzzer chat.',
  },
  {
    code: 'verification_code',
    severity: 'warning',
    regex: /\b(verification\s*code|otp|6[-\s]?digit\s*code|pin\s*code|send\s*me\s*the\s*code)\b/i,
    message: 'Never share one-time verification codes or passwords with another user.',
  },
];

/**
 * Scans a message string for common local-marketplace scam or phishing signals.
 */
export function analyzeMessageSafety(text: string): SafetyNudge[] {
  if (typeof text !== 'string' || !text.trim()) return [];
  const nudges: SafetyNudge[] = [];
  for (const rule of SAFETY_RULES) {
    if (rule.regex.test(text)) {
      nudges.push({
        code: rule.code,
        severity: rule.severity,
        message: rule.message,
      });
    }
  }
  return nudges;
}

export type ResponsivenessMessage = {
  senderId: string;
  receiverId: string;
  timestamp: string | number | Date;
};

export type SellerResponsiveness = {
  medianMinutes: number | null;
  responseRate: number | null;
  sampleSize: number;
  label: string;
};

/**
 * Computes seller responsiveness (median reply time & reply rate) from real chat messages.
 */
export function computeSellerResponsiveness(
  messages: ResponsivenessMessage[],
  sellerId: string,
): SellerResponsiveness {
  if (!sellerId || !Array.isArray(messages) || messages.length === 0) {
    return { medianMinutes: null, responseRate: null, sampleSize: 0, label: 'New seller' };
  }

  // Group messages by counterpart buyer ID.
  const threads = new Map<string, ResponsivenessMessage[]>();
  for (const msg of messages) {
    const otherId = msg.senderId === sellerId ? msg.receiverId : msg.receiverId === sellerId ? msg.senderId : null;
    if (!otherId || otherId === sellerId) continue;
    const list = threads.get(otherId) ?? [];
    list.push(msg);
    threads.set(otherId, list);
  }

  let inquiries = 0;
  let replied = 0;
  const replyDurationsMinutes: number[] = [];

  for (const thread of threads.values()) {
    const sorted = [...thread].sort((a, b) => new Date(a.timestamp).getTime() - new Date(b.timestamp).getTime());
    const firstIncoming = sorted.find(m => m.senderId !== sellerId);
    if (!firstIncoming) continue;
    inquiries++;
    const incomingMs = new Date(firstIncoming.timestamp).getTime();
    const firstReply = sorted.find(m => m.senderId === sellerId && new Date(m.timestamp).getTime() >= incomingMs);
    if (firstReply) {
      replied++;
      const mins = Math.max(1, Math.round((new Date(firstReply.timestamp).getTime() - incomingMs) / 60_000));
      if (Number.isFinite(mins)) replyDurationsMinutes.push(mins);
    }
  }

  if (inquiries === 0) {
    return { medianMinutes: null, responseRate: null, sampleSize: 0, label: 'New seller' };
  }

  replyDurationsMinutes.sort((a, b) => a - b);
  const mid = Math.floor(replyDurationsMinutes.length / 2);
  const medianMinutes = replyDurationsMinutes.length === 0
    ? null
    : replyDurationsMinutes.length % 2 === 1
      ? replyDurationsMinutes[mid]
      : Math.round((replyDurationsMinutes[mid - 1] + replyDurationsMinutes[mid]) / 2);
  const responseRate = Math.round((replied / inquiries) * 100);

  let label = 'Replies when available';
  if (medianMinutes !== null) {
    if (medianMinutes <= 15) label = `Usually replies in ~${medianMinutes}m`;
    else if (medianMinutes <= 60) label = 'Usually replies within 1h';
    else if (medianMinutes <= 240) label = `Usually replies in ~${Math.round(medianMinutes / 60)}h`;
    else label = 'Usually replies within a day';
  }

  return { medianMinutes, responseRate, sampleSize: inquiries, label };
}
