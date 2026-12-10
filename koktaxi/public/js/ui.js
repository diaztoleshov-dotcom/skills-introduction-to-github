import { moneyText, applyI18n, locale, tr } from './i18n.js';

export const esc = (value = '') => String(value)
  .replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')
  .replaceAll('"', '&quot;').replaceAll("'", '&#39;');

export const icon = (name, cls = '') => `<svg class="icon ${cls}" aria-hidden="true"><use href="#i-${name}"></use></svg>`;

export const money = (value) => moneyText(value);

export const initials = (name = '') => name.trim().split(/\s+/).slice(0, 2).map((p) => p[0] || '').join('').toUpperCase();

export function avatarClass(id = '') {
  let hash = 0;
  for (let i = 0; i < id.length; i += 1) hash = (hash * 31 + id.charCodeAt(i)) % 997;
  return `a${hash % 6}`;
}

export const avatar = (user, size = '') => {
  if (!user) return `<div class="avatar ${size} a1">?</div>`;
  if (user.photo) {
    return `<div class="avatar ${size} ${avatarClass(user.id)}" title="${esc(user.name)}"><img src="${esc(user.photo)}" alt="${esc(user.name)}" /></div>`;
  }
  return `<div class="avatar ${size} ${avatarClass(user.id)}" title="${esc(user.name)}">${esc(initials(user.name))}</div>`;
};

export function stars(rating = 0, count = null) {
  const filled = Math.round(rating);
  const icons = Array.from({ length: 5 }, (_, i) => `<svg class="icon ${i < filled ? '' : 'off'}"><use href="#i-star"></use></svg>`).join('');
  return `<span class="stars">${icons}${count !== null ? `<b style="margin-left:5px;color:var(--text);font-size:12px">${Number(rating).toFixed(1)}</b><span class="muted tiny" style="margin-left:4px">(${count})</span>` : ''}</span>`;
}

const STATUS = {
  open: ['Ищем водителя', 'Жүргізуші ізделуде'],
  accepted: ['Водитель назначен', 'Жүргізуші тағайындалды'],
  in_progress: ['В пути', 'Жолда'],
  completed: ['Завершена', 'Аяқталды'],
  cancelled: ['Отменена', 'Бас тартылды'],
  scheduled: ['Запланирован', 'Жоспарланған'],
  departed: ['В пути', 'Жолда'],
  pending: ['На проверке', 'Тексеруде'],
  approved: ['Верифицирован', 'Верификацияланған'],
  rejected: ['Отклонён', 'Қабылданбады'],
  none: ['Не пройдена', 'Өтпеген'],
  new: ['Новый', 'Жаңа'],
  resolved: ['Обработан', 'Өңделді'],
};
export const statusLabel = (status) => (STATUS[status] ? tr(...STATUS[status]) : status);
export const badge = (status) => `<span class="badge-status ${status}">${statusLabel(status)}</span>`;

const MONTHS = ['янв', 'фев', 'мар', 'апр', 'мая', 'июн', 'июл', 'авг', 'сен', 'окт', 'ноя', 'дек'];
export function dateLabel(date) {
  if (!date) return '';
  const d = new Date(date.length <= 10 ? `${date}T00:00:00` : date);
  if (Number.isNaN(d.getTime())) return date;
  const today = new Date(); today.setHours(0, 0, 0, 0);
  const diff = Math.round((d.setHours(0, 0, 0, 0) - today.getTime()) / 86400000);
  if (diff === 0) return tr('Сегодня', 'Бүгін');
  if (diff === 1) return tr('Завтра', 'Ертең');
  if (diff === -1) return tr('Вчера', 'Кеше');
  return `${new Date(date.length <= 10 ? `${date}T00:00:00` : date).getDate()} ${MONTHS[new Date(date.length <= 10 ? `${date}T00:00:00` : date).getMonth()]}`;
}

export function timeAgo(iso) {
  if (!iso) return '';
  const diff = Date.now() - new Date(iso).getTime();
  const min = Math.floor(diff / 60000);
  if (min < 1) return 'только что';
  if (min < 60) return `${min} мин назад`;
  const hours = Math.floor(min / 60);
  if (hours < 24) return `${hours} ч назад`;
  const days = Math.floor(hours / 24);
  if (days < 7) return `${days} дн назад`;
  return new Date(iso).toLocaleDateString(locale(), { day: 'numeric', month: 'short' });
}

export const clock = (iso) => new Date(iso).toLocaleTimeString(locale(), { hour: '2-digit', minute: '2-digit' });

export function toast(message, type = 'info') {
  const root = document.getElementById('toast-root');
  const el = document.createElement('div');
  el.className = `toast ${type}`;
  const ic = type === 'error' ? 'sos' : type === 'success' ? 'check' : 'info';
  el.innerHTML = `${icon(ic, 'sm')}<div>${esc(message)}</div>`;
  root.appendChild(el);
  applyI18n(el);
  setTimeout(() => { el.style.opacity = '0'; el.style.transform = 'translateY(6px)'; el.style.transition = '.25s'; }, 3800);
  setTimeout(() => el.remove(), 4200);
}

export function modal({ title, subtitle = '', body = '', size = '', iconName = '', iconTone = '', onMount, onClose, dismissible = true }) {
  const root = document.getElementById('modal-root');
  const overlay = document.createElement('div');
  overlay.className = 'modal-overlay';
  overlay.innerHTML = `
    <div class="modal ${size}" role="dialog" aria-modal="true">
      <div class="modal-head">
        <div>
          ${iconName ? `<div class="modal-icon ${iconTone}">${icon(iconName, 'lg')}</div>` : ''}
          <h3>${esc(title)}</h3>
          ${subtitle ? `<p>${esc(subtitle)}</p>` : ''}
        </div>
        ${dismissible ? `<button class="modal-close" data-modal-close aria-label="Закрыть">${icon('x', 'sm')}</button>` : ''}
      </div>
      <div class="modal-body">${body}</div>
    </div>`;
  document.getElementById('modal-root').appendChild(overlay);
  document.body.style.overflow = 'hidden';
  const close = () => {
    overlay.remove();
    if (!root.children.length) document.body.style.overflow = '';
    if (onClose) onClose();
  };
  overlay.querySelectorAll('[data-modal-close]').forEach((b) => b.addEventListener('click', close));
  if (dismissible) overlay.addEventListener('mousedown', (e) => { if (e.target === overlay) close(); });
  const onKey = (e) => { if (e.key === 'Escape' && dismissible) { close(); document.removeEventListener('keydown', onKey); } };
  document.addEventListener('keydown', onKey);
  if (onMount) onMount(overlay, close);
  applyI18n(overlay);
  return { close, el: overlay };
}

export function confirmModal({ title, text, confirmText = 'Подтвердить', danger = false, iconName = 'info' }) {
  return new Promise((resolve) => {
    const m = modal({
      title, size: 'narrow', iconName, iconTone: danger ? 'red' : '',
      body: `<p class="muted" style="font-size:13px;line-height:1.6">${esc(text)}</p>
        <div class="modal-foot" style="padding:20px 0 0">
          <button class="btn btn-ghost" data-no>Отмена</button>
          <button class="btn ${danger ? 'btn-danger' : 'btn-primary'}" data-yes>${esc(confirmText)}</button>
        </div>`,
      onMount(el, close) {
        el.querySelector('[data-no]').addEventListener('click', () => { close(); resolve(false); });
        el.querySelector('[data-yes]').addEventListener('click', () => { close(); resolve(true); });
      },
    });
    void m;
  });
}

export const empty = (iconName, title, text = '') => `
  <div class="empty">
    <div class="empty-ic">${icon(iconName, 'lg')}</div>
    <b>${esc(title)}</b>
    <p>${esc(text)}</p>
  </div>`;

export function spinnerBlock(text = 'Загрузка…') {
  return `<div style="display:flex;flex-direction:column;align-items:center;gap:12px;padding:60px 0;color:var(--muted)">
    <div class="spinner"></div><span class="small">${esc(text)}</span></div>`;
}

export function stepper(status) {
  const order = ['accepted', 'in_progress', 'completed'];
  const labels = { accepted: tr('Назначен', 'Тағайындалды'), in_progress: tr('В пути', 'Жолда'), completed: tr('Завершена', 'Аяқталды') };
  let current = order.indexOf(status);
  if (status === 'open') current = -1;
  return `<div class="stepper">${order.map((s, i) => `
    <div class="step ${i < current ? 'done' : i === current ? 'current' : ''}">
      <i>${i < current ? '✓' : i + 1}</i>${labels[s]}
    </div>${i < order.length - 1 ? `<div class="step-line ${i < current ? 'done' : ''}"></div>` : ''}`).join('')}</div>`;
}

export function bind(root, selector, event, handler) {
  root.querySelectorAll(selector).forEach((el) => el.addEventListener(event, handler));
}

export function qs(root, selector) { return root.querySelector(selector); }
