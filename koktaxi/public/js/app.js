import { api, auth, getToken, setToken } from './api.js';
import { icon, esc, avatar, money, toast, spinnerBlock } from './ui.js';
import { getLang, setLang, tr, applyI18n } from './i18n.js';
import { openTopup, openNotifications, openReview } from './actions.js';
import renderAuth from './views/auth.js';
import renderCity from './views/city.js';
import renderIntercity from './views/intercity.js';
import renderTrips from './views/trips.js';
import renderChats from './views/chats.js';
import renderWallet from './views/wallet.js';
import renderProfile from './views/profile.js';
import renderDriverProfile from './views/driverProfile.js';
import renderVerification from './views/verification.js';
import renderAdmin from './views/admin.js';
import renderDriverOrders from './views/driverOrders.js';
import renderDriverSettings from './views/driverSettings.js';
import { applyTheme } from './driverPrefs.js';

const root = document.getElementById('root');
const state = { me: null, settings: null, activeTrip: null, unread: 0, access: null };
let refreshTimer = null;

const ctx = {
  get me() { return state.me; },
  get settings() { return state.settings; },
  get activeTrip() { return state.activeTrip; },
  refresh: refreshBootstrap,
  reload: () => renderRoute(),
  navigate: (hash) => { window.location.hash = hash; },
  topup: (amount) => openTopup(ctx, amount),
  logout,
};

const TITLES = {
  city: ['Городские поездки', 'Торгуйтесь и выбирайте лучшее предложение'],
  cityDriver: ['Главная', 'Карта, радар и статистика водителя'],
  orders: ['Лента заказов', 'Принимайте заказы или предлагайте свою цену'],
  settings: ['Настройки', 'Тарифы, фильтры и навигатор'],
  intercity: ['Межгород', 'Фиксированные цены, места и багаж'],
  intercityDriver: ['Межгородские рейсы', 'Публикация рейсов и управление местами'],
  trips: ['Мои поездки', 'Город и межгород в одном месте'],
  wallet: ['Баланс комиссии', 'Предоплата водителя, комиссия и история'],
  chats: ['Чаты', 'Встроенная переписка без раскрытия номеров'],
  profile: ['Профиль', 'Рейтинг, отзывы и безопасность'],
  verification: ['Верификация водителя', 'Пошаговые фото документов, авто и селфи'],
  driver: ['Профиль водителя', 'Фото, автомобиль, рейтинг и история поездок'],
  admin: ['Панель администратора', 'Обзор платформы, комиссия и безопасность'],
  adminVerification: ['Верификация водителей', 'Очередь заявок с селфи и данными'],
  adminCommissions: ['Комиссия по режимам', 'Город и межгород настраиваются отдельно'],
  adminSos: ['SOS-центр', 'Сигналы тревоги в реальном времени'],
  adminUsers: ['Пользователи', 'Балансы, роли и доступ к заказам'],
};


const TITLES_KK = {
  city: ['Қалалық сапарлар', 'Саудаласыңыз және үздік ұсынысты таңдаңыз'],
  cityDriver: ['Басты бет', 'Карта, радар және жүргізуші статистикасы'],
  orders: ['Тапсырыстар лентасы', 'Тапсырыстарды қабылдаңыз немесе баға ұсыныңыз'],
  settings: ['Параметрлер', 'Тарифтер, сүзгілер және навигатор'],
  intercity: ['Қалааралық', 'Белгіленген баға, орындар және жүк'],
  intercityDriver: ['Қалааралық рейстер', 'Рейстер жариялау және орындарды басқару'],
  trips: ['Менің сапарларым', 'Қала және қалааралық бір жерде'],
  wallet: ['Комиссия балансы', 'Жүргізуші алдын ала төлемі және тарих'],
  chats: ['Чаттар', 'Нөмірлерді ашпайтын кірістірілген хат'],
  profile: ['Профиль', 'Рейтинг, пікірлер және қауіпсіздік'],
  verification: ['Жүргізуші верификациясы', 'Құжаттар, көлік және селфи фотосуреттері'],
  driver: ['Жүргізуші профилі', 'Фото, көлік, рейтинг және сапар тарихы'],
  admin: ['Әкімші панелі', 'Платформа шолуы, комиссия және қауіпсіздік'],
  adminVerification: ['Жүргізушілерді верификациялау', 'Селфи мен деректері бар өтінімдер кезегі'],
  adminCommissions: ['Режимдер бойынша комиссия', 'Қала мен қалааралық бөлек'],
  adminSos: ['SOS орталығы', 'Нақты уақыттағы дабыл сигналдары'],
  adminUsers: ['Пайдаланушылар', 'Баланстар, рөлдер және қолжетімділік'],
};

function navFor(role) {
  if (role === 'admin') return [
    { hash: '#/admin', icon: 'dashboard', label: tr('Обзор', 'Шолу') },
    { hash: '#/admin/verification', icon: 'camera', label: tr('Верификация', 'Верификация') },
    { hash: '#/admin/commissions', icon: 'percent', label: tr('Комиссии', 'Комиссиялар') },
    { hash: '#/admin/sos', icon: 'sos', label: tr('SOS-центр', 'SOS орталығы') },
    { hash: '#/admin/users', icon: 'users', label: tr('Пользователи', 'Пайдаланушылар') },
  ];
  if (role === 'driver') return [
    { hash: '#/city', icon: 'navigation', label: tr('Главная', 'Басты бет') },
    { hash: '#/orders', icon: 'list', label: tr('Заказы', 'Тапсырыстар') },
    { hash: '#/wallet', icon: 'wallet', label: tr('Кошелёк', 'Әмиян') },
    { hash: '#/settings', icon: 'settings', label: tr('Настройки', 'Параметрлер') },
    { hash: '#/trips', icon: 'history', label: tr('Мои поездки', 'Сапарларым') },
    { hash: '#/chats', icon: 'chat', label: tr('Чаты', 'Чаттар') },
    { hash: '#/intercity', icon: 'route', label: tr('Межгород', 'Қалааралық') },
    { hash: '#/profile', icon: 'user', label: tr('Профиль', 'Профиль') },
    { hash: '#/verification', icon: 'camera', label: tr('Верификация', 'Верификация') },
  ];
  return [
    { hash: '#/city', icon: 'city', label: tr('Город', 'Қала') },
    { hash: '#/intercity', icon: 'route', label: tr('Межгород', 'Қалааралық') },
    { hash: '#/trips', icon: 'history', label: tr('Мои поездки', 'Сапарларым') },
    { hash: '#/chats', icon: 'chat', label: tr('Чаты', 'Чаттар') },
    { hash: '#/profile', icon: 'user', label: tr('Профиль', 'Профиль') },
  ];
}

async function refreshBootstrap() {
  const data = await api('/bootstrap');
  state.me = data.me;
  state.settings = data.settings;
  state.activeTrip = data.activeTrip;
  state.unread = data.unread;
  state.access = data.access;
  paintShellStatus();
  if (data.pendingReview) queueReviewPrompt(data.pendingReview);
}

function queueReviewPrompt(prompt) {
  const key = `kkt_review_${prompt.tripRef.type}_${prompt.tripRef.id}`;
  if (sessionStorage.getItem(key)) return;
  sessionStorage.setItem(key, '1');
  const open = () => {
    if (document.querySelector('.modal-overlay')) { setTimeout(open, 500); return; }
    openReview(ctx, {
      toId: prompt.toId, name: prompt.name, tripRef: prompt.tripRef,
      route: prompt.route, auto: true,
    });
  };
  setTimeout(open, 550);
}

function paintShellStatus() {
  const pill = document.querySelector('[data-balance-pill]');
  if (pill) {
    pill.innerHTML = `${icon('wallet', 'sm')}<div><b>${money(state.me.balance)}</b><span>комиссия</span></div>`;
  }
  const dot = document.querySelector('[data-notifications] .dot');
  if (state.unread && !dot) {
    const btn = document.querySelector('[data-notifications]');
    if (btn) btn.insertAdjacentHTML('beforeend', '<span class="dot"></span>');
  }
  if (!state.unread && dot) dot.remove();
  document.querySelectorAll('[data-nav-badge]').forEach((el) => {
    const key = el.dataset.navBadge;
    if (key === 'verification' && state.me.role === 'driver' && !state.me.verified) el.classList.remove('hide');
    else el.classList.add('hide');
  });
}

function renderShell() {
  const me = state.me;
  const nav = navFor(me.role);
  const roleLabel = me.role === 'driver' ? tr('Водитель', 'Жүргізуші') : me.role === 'admin' ? tr('Администратор', 'Әкімші') : tr('Пассажир', 'Жолаушы');
  const lang = getLang();
  root.innerHTML = `
    <div class="app">
      <div class="menu-backdrop" data-menu-close></div>
      <aside class="sidebar" id="side-menu">
        <div class="sidebar-head">
          <a class="brand" href="#/">
            <div class="brand-mark">K</div>
            <div><div class="brand-name">KOK<span>TAXI</span></div><div class="brand-tag">${tr('Казахстан · KZT', 'Қазақстан · KZT')}</div></div>
          </a>
          <button class="icon-btn menu-close" data-menu-close aria-label="${tr('Закрыть', 'Жабу')}">${icon('x', 'sm')}</button>
        </div>
        <div class="lang-switch" role="group" aria-label="${tr('Язык', 'Тіл')}">
          <button data-lang="ru" class="${lang === 'ru' ? 'active' : ''}">РУ</button>
          <button data-lang="kk" class="${lang === 'kk' ? 'active' : ''}">ҚАЗ</button>
        </div>
        <div class="nav-label">${me.role === 'admin' ? tr('Управление', 'Басқару') : tr('Сервис', 'Сервис')}</div>
        <nav class="nav">
          ${nav.map((n) => `<a class="nav-item" href="${n.hash}" data-nav="${n.hash}">
            ${icon(n.icon)}<span>${n.label}</span>
            ${n.hash === '#/verification' ? `<span class="count hide" data-nav-badge="verification">!</span>` : ''}
          </a>`).join('')}
        </nav>
        <div class="sidebar-foot">
          <a class="side-user" href="#/profile">
            ${avatar(me, 'sm')}
            <div class="grow"><b>${esc(me.name)}</b><span>${roleLabel}</span></div>
            <button class="icon-btn" style="width:32px;height:32px;background:transparent;border:0" data-logout title="${tr('Выйти', 'Шығу')}">${icon('logout', 'sm')}</button>
          </a>
        </div>
      </aside>

      <main class="main">
        <div class="topbar">
          <button class="icon-btn menu-btn" data-menu-toggle aria-label="${tr('Меню', 'Мәзір')}">${icon('menu')}</button>
          <div class="page-title"><h1 id="page-title">KokTaxi</h1><p id="page-sub"></p></div>
          <div class="top-actions">
            ${me.role === 'driver' ? `<a class="balance-pill" href="#/wallet" data-balance-pill>${icon('wallet', 'sm')}<div><b>${money(me.balance)}</b><span>${tr('комиссия', 'комиссия')}</span></div></a>` : ''}
            <button class="icon-btn" data-notifications aria-label="${tr('Уведомления', 'Хабарламалар')}">${icon('bell')}${state.unread ? '<span class="dot"></span>' : ''}</button>
            <button class="avatar-btn" data-profile>${avatar(me, '')}</button>
          </div>
        </div>
        <div id="view" class="content"></div>
      </main>
    </div>`;

  const openMenu = () => document.body.classList.add('menu-open');
  const closeMenu = () => document.body.classList.remove('menu-open');
  document.querySelectorAll('[data-menu-toggle]').forEach((b) => b.addEventListener('click', openMenu));
  document.querySelectorAll('[data-menu-close]').forEach((b) => b.addEventListener('click', closeMenu));
  document.querySelectorAll('[data-nav]').forEach((a) => a.addEventListener('click', closeMenu));
  document.querySelector('[data-notifications]').addEventListener('click', () => openNotifications(ctx));
  document.querySelector('[data-profile]').addEventListener('click', () => { window.location.hash = '#/profile'; });
  document.querySelector('[data-logout]').addEventListener('click', (e) => { e.preventDefault(); e.stopPropagation(); logout(); });
  document.querySelectorAll('[data-lang]').forEach((b) => b.addEventListener('click', () => {
    if (b.dataset.lang === getLang()) return;
    setLang(b.dataset.lang);
    renderShell();
    renderRoute();
  }));
  paintShellStatus();
  applyI18n(root);
}

function parseRoute() {
  const raw = (window.location.hash || '#/').replace(/^#\/?/, '');
  const parts = raw.split('/').filter(Boolean);
  return { parts, path: parts.join('/') };
}

function defaultHash() {
  return state.me.role === 'admin' ? '#/admin' : '#/city';
}

async function renderRoute() {
  if (!state.me) return;
  const { parts } = parseRoute();
  const view = document.getElementById('view');
  if (!view) return;
  let route = parts[0] || 'city';
  if (state.me.role === 'admin' && !['admin'].includes(route)) route = 'admin';
  if (state.me.role !== 'admin' && route === 'admin') route = 'city';
  if (route === 'verification' && state.me.role !== 'driver') route = 'city';
  if (route === 'wallet' && state.me.role === 'passenger') route = 'city';
  if (['orders', 'settings'].includes(route) && state.me.role !== 'driver') route = 'city';

  document.body.classList.toggle('map-mode', route === 'city');
  document.body.classList.toggle('driver-shell', state.me.role === 'driver' && route !== 'city');
  const key = state.me.role === 'admin'
    ? `admin${route === 'admin' && parts[1] ? parts[1].charAt(0).toUpperCase() + parts[1].slice(1) : ''}`
    : route === 'city' && state.me.role === 'driver' ? 'cityDriver'
      : route === 'intercity' && state.me.role === 'driver' ? 'intercityDriver'
        : route;
  const titles = getLang() === 'kk' ? TITLES_KK : TITLES;
  const [title, sub] = titles[key] || titles[route] || ['KokTaxi', ''];
  document.getElementById('page-title').textContent = title;
  document.getElementById('page-sub').textContent = sub;

  document.querySelectorAll('[data-nav]').forEach((a) => {
    const target = a.dataset.nav;
    const active = target === '#/admin'
      ? window.location.hash === '#/admin' || window.location.hash === '#/'
      : window.location.hash.startsWith(target);
    a.classList.toggle('active', active);
  });
  try {
    if (route === 'admin') {
      const page = parts[1] || 'overview';
      await renderAdmin(view, ctx, page);
    } else if (route === 'chats') {
      await renderChats(view, ctx, parts[1] || null);
    } else if (route === 'city') await renderCity(view, ctx);
    else if (route === 'orders') await renderDriverOrders(view, ctx);
    else if (route === 'settings') await renderDriverSettings(view, ctx);
    else if (route === 'intercity') await renderIntercity(view, ctx);
    else if (route === 'trips') await renderTrips(view, ctx);
    else if (route === 'wallet') await renderWallet(view, ctx);
    else if (route === 'profile') await renderProfile(view, ctx);
    else if (route === 'verification') await renderVerification(view, ctx);
    else if (route === 'driver') await renderDriverProfile(view, ctx, parts[1] || '');
    else { window.location.hash = defaultHash(); }
    applyI18n(view);
  } catch (e) {
    view.innerHTML = `<div class="card"><div class="empty"><b>${tr('Ошибка', 'Қате')}</b><p>${esc(e.message)}</p></div></div>`;
  }
}

function renderAuthPage() {
  clearInterval(refreshTimer);
  state.me = null;
  document.getElementById('modal-root').innerHTML = '';
  document.body.style.overflow = '';
  renderAuth(root);
}

async function boot() {
  if (!getToken()) return renderAuthPage();
  root.innerHTML = `<div class="loading-screen"><div class="brand"><div class="brand-mark">K</div><div><div class="brand-name">KOK<span>TAXI</span></div><div class="brand-tag">загрузка</div></div></div><div class="spinner"></div></div>`;
  try {
    await refreshBootstrap();
    renderShell();
    if (!window.location.hash || window.location.hash === '#/' || window.location.hash === '#') window.location.hash = defaultHash();
    await renderRoute();
    clearInterval(refreshTimer);
    refreshTimer = setInterval(() => { if (!document.hidden) refreshBootstrap().catch(() => {}); }, 25000);
  } catch (e) {
    setToken(null);
    renderAuthPage();
  }
}

async function logout() {
  try { await auth.logout(); } catch { /* noop */ }
  setToken(null);
  state.me = null;
  clearInterval(refreshTimer);
  window.location.hash = '';
  renderAuthPage();
  toast('Вы вышли из аккаунта');
}

window.addEventListener('hashchange', () => { if (state.me) renderRoute(); });
window.addEventListener('koktaxi:authed', () => { boot(); });
window.addEventListener('koktaxi:unauthorized', () => { state.me = null; renderAuthPage(); });
document.addEventListener('click', (e) => {
  const link = e.target.closest('a[href^="#/"]');
  if (link && link.getAttribute('href') === window.location.hash) {
    e.preventDefault();
    if (state.me) renderRoute();
  }
});

applyTheme();
boot();
