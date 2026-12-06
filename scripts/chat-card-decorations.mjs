import { MODULE_ID, FLAGS, DECORATIONS } from './constants.mjs';

const VALID_DECORATIONS = new Set(Object.values(DECORATIONS));
const pendingDecorations = new WeakMap();

export function mergeChatCardDecorations(existing, additions = []) {
  const values = [
    ...(Array.isArray(existing) ? existing : []),
    ...(Array.isArray(additions) ? additions : []),
  ];
  return [...new Set(values.filter((value) => VALID_DECORATIONS.has(value)))];
}

export function queueChatCardDecorations(message, decorations) {
  if (!message || typeof message !== 'object') return [];
  const stored = message.getFlag?.(MODULE_ID, FLAGS.CHAT_CARD_DECORATIONS);
  const merged = mergeChatCardDecorations(
    mergeChatCardDecorations(stored, pendingDecorations.get(message)),
    decorations
  );
  if (merged.length) pendingDecorations.set(message, merged);
  return merged;
}

export function getChatCardDecorations(message) {
  if (!message || typeof message !== 'object') return [];
  return mergeChatCardDecorations(
    message.getFlag?.(MODULE_ID, FLAGS.CHAT_CARD_DECORATIONS),
    pendingDecorations.get(message)
  );
}

/** Foundry V14 renderChatMessageHTML receives the message and its HTMLElement. */
export function renderChatCardDecorations(message, html) {
  const decorations = getChatCardDecorations(message);
  if (!decorations.length) return;

  const root = html?.classList?.add
    ? html
    : html?.[0]?.classList?.add
      ? html[0]
      : null;
  if (!root) return;

  root.classList.add('lsmn-chat-message--decorated');
  if (decorations.includes(DECORATIONS.MANEKI_NEKO)) {
    root.classList.add('lsmn-chat-message--maneki-neko');
  }
  if (decorations.includes(DECORATIONS.LUCKY_SEVEN)) {
    root.classList.add('lsmn-chat-message--lucky-seven');
  }
}