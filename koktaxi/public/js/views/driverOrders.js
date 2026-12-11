import { api } from '../api.js';
import { icon, esc, avatar, money, toast, stars, timeAgo, empty, spinnerBlock, bind } from '../ui.js';
import { tr, applyI18n } from '../i18n.js';
import { loadDriverPrefs, saveDriverPrefs, openNavigator, navigatorLabel, ORDER_FILTERS } from '../driverPrefs.js';
import { takeModal, bidModal, declineOrder } from './city.js';

let audioCtx = null;
function beep() {
  try {
    audioCtx ||= new (window.AudioContext || window.webkitAudioContext)();
    if (audioCtx.state === 'suspended') audioCtx.resume();
    const osc = audioCtx.createOscillator();
    const gain = audioCtx.createGain();
    osc.type = 'sine';
    osc.frequency.value = 880;
    gain.gain.setValueAtTime(0.0001, audioCtx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.12, audioCtx.currentTime + 0.01);
    gain.gain.exponentialRampToValueAtTime(0.0001, audioCtx.currentTime + 0.18);
    osc.connect(gain).connect(audioCtx.destination);
    osc.start();
    osc.stop(audioCtx.currentTime + 0.2);
  } catch { /* audio is optional */ }
}

const kmLabel = (km) => {
  const n = Number(km);
  if (!Number.isFinite(n)) return '';
  return n < 1 ? `${Math.round(n * 1000)} м` : `${n.toFixed(1).replace('.', ',')} км`;
};


const pluralRu = (n, one, few, many) => {
  const abs = Math.abs(Number(n) || 0);
  const mod10 = abs % 10;
  const mod100 = abs % 100;
  if (mod10 === 1 && mod100 !== 11) return one;
  if (mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14)) return few;
  return many;
};
const ordersWord = (n) => tr(pluralRu(n, 'заказ', 'заказа', 'заказов'), 'тапсырыс');
const bidsWord = (n) => tr(`${n} ${pluralRu(n, 'предложение', 'предложения', 'предложений')}`, `${n} ұсыныс`);

const tariffLabel = (id = 'econom') => ({
  econom: tr('Эконом', 'Эконом'),
  econom_plus: tr('Эконом+', 'Эконом+'),
  no_haggle: tr('Без торга', 'Саудасыз'),
  comfort: tr('Комфорт', 'Комфорт'),
  minivan: tr('Минивэн', 'Минивэн'),
}[id] || tr('Эконом', 'Эконом'));

export default async function renderDriverOrders(root, ctx) {
  root.innerHTML = spinnerBlock(tr('Загружаем ленту заказов…', 'Тапсырыстар лентасы жүктелуде…'));
  let data;
  try { data = await api('/city/requests'); } catch (e) {
    root.innerHTML = empty('sos', tr('Не удалось загрузить заказы', 'Тапсырыстарды жүктеу мүмкін болмады'), e.message);
    return;
  }

  let prefs = loadDriverPrefs();
  let filter = prefs.orderFilter;
  let open = data.open;
  const seen = new Set(open.map((r) => r.id));
  let pending = false;

  const allowed = (r) => prefs.tariffs[r.tariff] !== false;
  const filtered = () => open
    .filter(allowed)
    .filter((r) => filter === 'near' ? Number(r.distanceKm || 0) <= 3
      : filter === 'luggage' ? Number(r.luggage || 0) > 0
        : filter === 'high' ? Number(r.offeredPrice || 0) >= 2000
          : true);

  const draw = () => {
    const list = filtered();
    const needVerify = !ctx.me.verified;
    const blocked = ctx.me.balance <= 0;
    const disabled = needVerify || blocked;
    root.innerHTML = `
      <div class="driver-orders-page">
        <div class="driver-orders-head">
          <div>
            <div class="eyebrow">${tr('Городские заказы', 'Қалалық тапсырыстар')}</div>
            <h2>${tr('Лента заказов', 'Тапсырыстар лентасы')}</h2>
            <p>${tr('Расстояние, маршрут, багаж и цена в тенге. Примите заказ или предложите свою цену.', 'Қашықтық, маршрут, жүк және теңгедегі баға. Тапсырысты қабылдаңыз немесе өз бағаңызды ұсыныңыз.')}</p>
          </div>
          <button class="btn btn-sm btn-ghost" data-refresh>${icon('refresh', 'sm')} ${tr('Обновить', 'Жаңарту')}</button>
        </div>

        ${needVerify ? `<div class="gate" style="border-color:rgba(255,214,10,.3);background:linear-gradient(90deg,rgba(255,214,10,.12),transparent)">
          <div class="gate-icon" style="background:var(--yellow-soft);color:var(--yellow)">${icon('camera', 'lg')}</div>
          <div><b>${tr('Верификация обязательна', 'Верификация міндетті')}</b><p>${tr('Пройдите проверку, чтобы принимать заказы.', 'Тапсырыстарды қабылдау үшін тексеруден өтіңіз.')}</p></div>
          <a class="btn btn-primary btn-sm" href="#/verification">${icon('arrow-right', 'sm')} ${tr('Пройти', 'Өту')}</a>
        </div>` : ''}
        ${blocked ? `<div class="gate">
          <div class="gate-icon">${icon('ban', 'lg')}</div>
          <div><b>${tr('Баланс комиссии 0 ₸', 'Комиссия балансы 0 ₸')}</b><p>${tr('Пополните баланс, чтобы снова принимать заказы.', 'Тапсырыстарды қайта қабылдау үшін балансты толықтырыңыз.')}</p></div>
          <a class="btn btn-primary btn-sm" href="#/wallet">${icon('plus', 'sm')} ${tr('Пополнить', 'Толықтыру')}</a>
        </div>` : ''}

        <div class="driver-filter-chips">
          ${ORDER_FILTERS.map((f) => `<button class="chip ${filter === f.id ? 'active' : ''}" data-filter="${f.id}">${tr(f.labelRu, f.labelKk)}</button>`).join('')}
        </div>

        <div class="driver-orders-meta">
          <span><b>${list.length}</b> ${ordersWord(list.length)} ${tr('в радиусе', 'радиуста')} ${data.radiusKm} ${tr('км', 'км')}</span>
          <span>${tr('Навигатор', 'Навигатор')}: <b>${navigatorLabel(prefs.navigator)}</b></span>
        </div>

        ${list.length ? `<div class="driver-order-list" id="driver-order-list">${list.map((r) => orderCard(ctx, r, disabled)).join('')}</div>`
          : empty('city', tr('Подходящих заказов нет', 'Сәйкес тапсырыстар жоқ'), tr('Измените фильтр или обновите ленту. Новые заказы появятся автоматически.', 'Сүзгіні өзгертіңіз немесе лентаны жаңартыңыз. Жаңа тапсырыстар автоматты түрде пайда болады.'))}
      </div>`;

    bind(root, '[data-refresh]', 'click', () => refresh());
    bind(root, '[data-filter]', 'click', (e) => {
      filter = e.currentTarget.dataset.filter;
      prefs = saveDriverPrefs({ orderFilter: filter });
      draw();
    });
    bind(root, '[data-take]', 'click', (e) => takeModal(ctx, open.find((r) => r.id === e.currentTarget.dataset.take)));
    bind(root, '[data-counter]', 'click', (e) => bidModal(ctx, e.currentTarget.dataset.counter, needVerify, blocked));
    bind(root, '[data-decline]', 'click', (e) => declineOrder(ctx, e.currentTarget.dataset.decline));
    bind(root, '[data-nav]', 'click', (e) => openNavigator(open.find((r) => r.id === e.currentTarget.dataset.nav), prefs.navigator));
    applyI18n(root);
  };

  async function refresh() {
    try {
      data = await api('/city/requests');
      open = data.open;
      open.forEach((r) => seen.add(r.id));
      draw();
    } catch (e) { toast(e.message, 'error'); }
  }

  draw();

  const timer = setInterval(async () => {
    if (document.hidden) return;
    if (!root.querySelector('#driver-order-list')) { clearInterval(timer); return; }
    if (document.querySelector('.modal-overlay')) { pending = true; return; }
    try {
      const fresh = await api('/city/requests');
      const newOrders = fresh.open.filter((r) => !seen.has(r.id));
      newOrders.forEach((r) => seen.add(r.id));
      if (newOrders.length) {
        if (prefs.sound) beep();
        toast(tr(`Новый заказ: ${newOrders[0].from} → ${newOrders[0].to} · ${money(newOrders[0].offeredPrice)}`, `Жаңа тапсырыс: ${newOrders[0].from} → ${newOrders[0].to} · ${money(newOrders[0].offeredPrice)}`), 'info');
        open = fresh.open;
        pending = false;
        draw();
      } else if (pending) {
        pending = false;
        open = fresh.open;
        draw();
      }
    } catch { /* polling should not break the feed */ }
  }, 12000);
}

function orderCard(ctx, r, disabled) {
  const bid = r.myBid;
  const noHaggle = r.tariff === 'no_haggle';
  const tariff = tariffLabel(r.tariff || 'econom');
  return `<article class="order-card driver-order-card">
    <div class="do-top">
      <div class="row wrap" style="gap:6px">
        <span class="pill yellow">${icon('map-pin', 'sm')} ${kmLabel(r.distanceKm) || tr('рядом', 'жақын')}</span>
        <span class="pill">${icon('clock', 'sm')} ${timeAgo(r.createdAt)}</span>
        <span class="pill ${noHaggle ? 'blue' : ''}">${icon('car', 'sm')} ${esc(tariff)}</span>
      </div>
      <div class="do-price"><b>${money(r.offeredPrice)}</b><span>${tr('пассажир платит напрямую', 'жолаушы тікелей төлейді')}</span></div>
    </div>
    <div class="do-route">
      <span class="do-dot"></span>
      <b>${esc(r.from)}</b>
      ${icon('arrow-right', 'sm')}
      <b>${esc(r.to)}</b>
    </div>
    <div class="do-facts">
      <span>${icon('users', 'sm')} ${r.passengers || 1} ${tr('пасс.', 'жолаушы')}</span>
      <span>${icon('luggage', 'sm')} ${r.luggage ? tr('есть багаж', 'жүк бар') : tr('без багажа', 'жүк жоқ')}</span>
      <span>${stars(r.passenger?.rating || 0)} ${r.passenger?.ratingCount ? `(${r.passenger.ratingCount})` : ''}</span>
    </div>
    <div class="do-passenger">
      ${avatar(r.passenger, 'sm')}
      <div class="grow"><b>${esc(r.passenger?.name || tr('Пассажир', 'Жолаушы'))}</b><span>${bidsWord(r.bids.length)}</span></div>
      <button class="btn btn-sm btn-ghost" data-nav="${r.id}" title="${tr('Открыть навигатор', 'Навигаторды ашу')}">${icon('navigation', 'sm')}</button>
    </div>
    ${r.comment ? `<div class="order-comment">${icon('chat', 'sm')} ${esc(r.comment)}</div>` : ''}
    ${bid ? `<div class="do-bid-state">
      <span class="pill yellow">${icon('send', 'sm')} ${tr('ваша ставка', 'сіздің ставкаңыз')} ${money(bid.price)}</span>
      <button class="btn btn-sm btn-ghost" data-decline="${r.id}">${icon('x', 'sm')} ${tr('Отказ', 'Бас тарту')}</button>
    </div>` : `<div class="do-actions">
      <button class="btn btn-success do-accept" data-take="${r.id}" ${disabled ? 'disabled' : ''}>${icon('check', 'sm')} ${tr('Принять', 'Қабылдау')}</button>
      ${noHaggle ? '' : `<button class="btn btn-primary do-bid-btn" data-counter="${r.id}" ${disabled ? 'disabled' : ''}>${icon('trending', 'sm')} ${tr('Предложить свою цену', 'Өз бағаңызды ұсыныңыз')}</button>`}
    </div>`}
  </article>`;
}
