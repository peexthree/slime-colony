// Тост-уведомления: очередь в единый #toast (визуальный аудит 2026-12-10).
// Раньше новый тост молча перезаписывал предыдущий - сообщения терялись
// непрочитанными при пачках событий (волна + достижение + узел разом).
// Теперь: показ по одному, очередь до 3 следующих (старые сверх лимита
// вытесняются), дубль подряд схлопывается.
import type { Ctx } from '../game/context';

export type ToastType = 'info' | 'success' | 'warn' | 'danger';

const TOAST_MS = 5200;
const MAX_QUEUED = 3;

interface ToastItem { msg: string; type: ToastType; }

let toastTimer = 0;
let toastBusy = false;
const toastQueue: ToastItem[] = [];

/** Показать тост: HTML допускается (инлайн-иконки). Держится TOAST_MS;
 *  если экран занят - встает в очередь вместо перезаписи текущего. */
export function showToast(ctx: Ctx, msg: string, type: ToastType = 'info'): void {
  const last = toastQueue[toastQueue.length - 1];
  if (toastBusy && last && last.msg === msg && last.type === type) return;
  if (toastBusy) {
    toastQueue.push({ msg, type });
    while (toastQueue.length > MAX_QUEUED) toastQueue.shift();
    return;
  }
  showNext(ctx, { msg, type });
}

function showNext(ctx: Ctx, item: ToastItem): void {
  const toastEl = ctx.dom.toastEl;
  toastEl.innerHTML = item.msg;
  toastEl.className = `show toast--${item.type}`;
  toastBusy = true;
  window.clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => {
    const next = toastQueue.shift();
    if (next) {
      showNext(ctx, next);
    } else {
      toastBusy = false;
      toastEl.classList.remove('show');
    }
  }, TOAST_MS);
}
