export type ChatFontSize = 'small' | 'medium' | 'large';

export const CHAT_FONT_SIZE_KEY = 'chatFontSize';
export const CHAT_FONT_SIZE_CHANGED_EVENT = 'buzzer:chat-font-size-changed';
export const CHAT_FONT_SIZE_PIXELS: Record<ChatFontSize, number> = {
  small: 12,
  medium: 14,
  large: 16,
};

export function isChatFontSize(value: string | null): value is ChatFontSize {
  return value === 'small' || value === 'medium' || value === 'large';
}

export function getChatFontSize(): ChatFontSize {
  const value = localStorage.getItem(CHAT_FONT_SIZE_KEY);
  return isChatFontSize(value) ? value : 'medium';
}

export function saveChatFontSize(value: ChatFontSize): void {
  localStorage.setItem(CHAT_FONT_SIZE_KEY, value);
  window.dispatchEvent(new Event(CHAT_FONT_SIZE_CHANGED_EVENT));
}
