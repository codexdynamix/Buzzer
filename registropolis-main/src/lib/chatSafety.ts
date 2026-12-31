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

export const QUICK_REPLIES = [
  'Is this still available?',
  'Can we meet today?',
  'Is the price flexible?',
  'Can you share more details?',
] as const;

export const SAFE_MEETUP_TIPS = [
  'Meet in a well-lit public place such as a cafe, mall lobby, or transit hub.',
  'Inspect and test the item thoroughly before handing over cash or settling off-platform.',
  'Never share one-time verification codes, passwords, or gift card details.',
  'Bring a friend or let someone know where and when you are meeting.',
] as const;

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
