/**
 * js/core/bus.js
 * ───────────────────────────────────────────────────────────────
 * 責任：事件匯流排。模組之間唯一的溝通管道。
 * 不做：不認識任何事件語意、不驗證、不持有業務狀態。
 */

const listeners = new Map();

export function on(event, fn) {
  if (!listeners.has(event)) listeners.set(event, new Set());
  listeners.get(event).add(fn);
  return () => off(event, fn);
}

export function off(event, fn) {
  const set = listeners.get(event);
  if (set) set.delete(fn);
}

export function emit(event, payload) {
  const set = listeners.get(event);
  if (!set) return;
  // 複製一份再走訪，避免回呼中途 on/off 改動集合
  for (const fn of [...set]) {
    try { fn(payload); } catch (err) { console.error(`[bus] ${event} 回呼出錯：`, err); }
  }
}

export default { on, off, emit };
