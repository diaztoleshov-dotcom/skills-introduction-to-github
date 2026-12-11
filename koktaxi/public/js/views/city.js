import { api } from '../api.js';
import {
  icon, money, esc, avatar, stars, badge, stepper, modal, toast, empty, spinnerBlock,
  timeAgo, bind, confirmModal,
} from '../ui.js';
import { openTopup, startCall, openSos, openReview, openNotifications, openPassengerReview } from '../actions.js';
import { cityMapShell, mountCityMap } from '../map.js';
import { tr, applyI18n } from '../i18n.js';

export default async function renderCity(root, ctx) {
  root.innerHTML = spinnerBlock('Загружаем городские заявки…');
  let data;
  try {
    data = await api('/city/requests');
  } catch (e) {
    root.innerHTML = empty('sos', 'Не удалось загрузить заявки', e.message);
    return;
  }
  if (ctx.me.role === 'driver') renderDriver(root, ctx, data);
  else renderPassenger(root, ctx, data);
}

function gateBanner(ctx, text) {
  return `<div class="gate">
    <div class="gate-icon">${icon('ban', 'lg')}</div>
    <div><b>Баланс комиссии 0 ₸ — заказы не приходят</b><p>${esc(text)}</p></div>
    <button class="btn btn-primary btn-sm" data-topup>${icon('plus', 'sm')} Пополнить</button>
  </div>`;
}

function kmLabel(km) {
  if (km === null || km === undefined) return '';
  return km < 1 ? `${Math.round(km * 1000)} м` : `${Number(km).toFixed(1).replace('.', ',')} км`;
}

function luggageLabel(value) {
  const n = Math.max(0, Number(value) || 0);
  if (!n) return tr('без багажа', 'жүксіз');
  return `${n} ${tr(n === 1 ? 'место' : n < 5 ? 'места' : 'мест', 'орын')} ${tr('багажа', 'жүк')}`;
}

function orderMeta(passengers = 1, luggage = 0) {
  const people = passengers === 1 ? tr('пассажир', 'жолаушы') : passengers < 5 ? tr('пассажира', 'жолаушы') : tr('пассажиров', 'жолаушы');
  return `<div class="order-meta">
    <span>${icon('users', 'sm')} ${passengers} ${people}</span>
    <span>${icon('luggage', 'sm')} ${luggageLabel(luggage)}</span>
  </div>`;
}

function routeBlock(from, to, comment = '') {
  return `<div class="trip-route">
    <div class="route-dots"><i></i><span></span><i></i></div>
    <div class="route-text grow">
      <b>${esc(from)}</b>
      <span>${esc(to)}</span>
      ${comment ? `<div class="muted tiny" style="margin-top:6px">${icon('info', 'sm')} ${esc(comment)}</div>` : ''}
    </div>
  </div>`;
}

function cityActiveCard(ctx, trip) {
  if (!trip) return '';
  const isDriver = trip.role === 'driver';
  const price = trip.price;
  const commission = Math.round(price * (trip.commission || 0)) / 100;
  const payLabel = trip.paymentMethod === 'transfer' ? tr('переводом на Kaspi', 'Kaspi-ге аударыммен') : tr('наличными', 'қолма-қол');
  return `<div class="trip-card live" style="margin-bottom:18px">
    <div class="trip-head">
      <div class="row">
        <span class="pill yellow">${icon('car', 'sm')} ${tr('Активная поездка', 'Белсенді сапар')}</span>
        ${badge(trip.status)}
      </div>
      <div class="price-tag" style="text-align:right"><b>${money(price)}</b><span>${isDriver ? tr('пассажир платит напрямую', 'жолаушы тікелей төлейді') : tr('оплата водителю напрямую', 'жүргізушіге тікелей төлем')}</span></div>
    </div>
    ${routeBlock(trip.from, trip.to)}
    ${orderMeta(trip.passengers || 1, trip.luggage || 0)}
    ${stepper(trip.status)}
    <div class="trip-foot">
      <div class="driver-line">
        ${avatar(trip.peer, '')}
        <div><b class="${isDriver ? '' : 'link-name'}" ${isDriver ? '' : `data-driver-profile="${trip.peer?.id}"`}>${esc(trip.peer?.name || tr('Собеседник', 'Әңгімелесуші'))}</b><span>${isDriver ? tr('пассажир', 'жолаушы') : tr('водитель', 'жүргізуші')} · ${stars(trip.peer?.rating || 0)} ${trip.peer?.car ? `· ${esc(trip.peer.car.model)} ${esc(trip.peer.car.plate)}` : ''}</span></div>
      </div>
      <div class="trip-actions">
        ${trip.chatId ? `<button class="btn btn-sm btn-soft" data-chat="${trip.chatId}">${icon('chat', 'sm')} ${tr('Чат', 'Чат')}</button>` : ''}
        <button class="btn btn-sm btn-soft" data-call="${trip.peer?.id}">${icon('phone', 'sm')} ${tr('Позвонить', 'Қоңырау шалу')}</button>
        <button class="btn btn-sm btn-ghost" data-sos>${icon('sos', 'sm')} SOS</button>
        ${isDriver && trip.status === 'accepted' ? `<button class="btn btn-sm btn-primary" data-start="${trip.id}">${icon('arrow-right', 'sm')} ${tr('Начать поездку', 'Сапарды бастау')}</button>` : ''}
        ${isDriver && trip.status === 'in_progress' ? `<button class="btn btn-sm btn-success" data-complete="${trip.id}">${icon('check', 'sm')} ${tr('Завершить', 'Аяқтау')}</button>` : ''}
        ${!isDriver && trip.status === 'accepted' ? `<button class="btn btn-sm btn-ghost" data-cancel="${trip.id}">${tr('Отменить', 'Бас тарту')}</button>` : ''}
      </div>
    </div>
    ${isDriver
      ? `<div class="muted tiny" style="margin-top:10px">${tr(`После завершения с баланса спишется комиссия ${trip.commission}% — ${money(commission)}. Оплату ${payLabel} пассажир отдаёт напрямую.`, `Аяқталғаннан кейін баланстан ${trip.commission}% — ${money(commission)} комиссия алынады. Төлемді ${payLabel} жолаушы тікелей береді.`)}</div>`
      : `<div class="muted tiny" style="margin-top:10px">${tr(`Оплата водителю напрямую: ${payLabel}. Приложение деньги не принимает.`, `Жүргізушіге тікелей төлем: ${payLabel}. Қосымша ақша қабылдамайды.`)}</div>`}
  </div>`;
}

/* ============================== PASSENGER ============================== */

const FLOW_KEY = 'koktaxi_passenger_flow';
const RECENT_KEY = 'koktaxi_recent_addresses';
const PF_DEFAULT_POINT = { lat: 43.2389, lng: 76.8897 };

const PF_TARIFFS = [
  { id: 'econom', name: 'Эконом', kk: 'Эконом', icon: 'car', seats: 4, mult: 1, note: 'Самый доступный', noteKk: 'Ең қолжетімді' },
  { id: 'econom_plus', name: 'Эконом+', kk: 'Эконом+', icon: 'car', seats: 4, mult: 1.15, note: 'Чуть комфортнее', noteKk: 'Сәл жайлырақ' },
  { id: 'no_haggle', name: 'Без торга', kk: 'Саудасыз', icon: 'shield', seats: 4, mult: 1.25, note: 'Фиксированная цена', noteKk: 'Белгіленген баға' },
  { id: 'comfort', name: 'Комфорт', kk: 'Комфорт', icon: 'sparkles', seats: 4, mult: 1.5, note: 'Новые авто', noteKk: 'Жаңа көліктер' },
  { id: 'minivan', name: 'Минивэн', kk: 'Минивэн', icon: 'users', seats: 6, mult: 1.7, note: 'До 6 мест', noteKk: '6 орынға дейін' },
];

const PF_PLACES = [
  { label: 'Кок-Тобе', kk: 'Көк-Төбе', detail: 'Алматы · смотровая площадка', detailKk: 'Алматы · шолу алаңы', point: { lat: 43.2340, lng: 76.9765 } },
  { label: 'Аэропорт Алматы', kk: 'Алматы әуежайы', detail: 'Терминал 1', detailKk: '1 терминал', point: { lat: 43.3521, lng: 77.0405 } },
  { label: 'Медеу', kk: 'Медеу', detail: 'Высокогорный каток', detailKk: 'Биік таудағы мұз айдыны', point: { lat: 43.1574, lng: 77.0590 } },
  { label: 'ТРЦ Mega Alma-Ata', kk: 'Mega Alma-Ata СОО', detail: 'Розыбакиева, 247', detailKk: 'Розыбакиев, 247', point: { lat: 43.2380, lng: 76.9270 } },
  { label: 'Вокзал Алматы-1', kk: 'Алматы-1 вокзалы', detail: 'Вокзальная площадь', detailKk: 'Вокзал алаңы', point: { lat: 43.2740, lng: 76.9440 } },
  { label: 'Площадь Республики', kk: 'Республика алаңы', detail: 'Центр города', detailKk: 'Қала орталығы', point: { lat: 43.2380, lng: 76.9450 } },
];

const PF_SAVED = [
  { label: 'Дом', kk: 'Үй', detail: 'ул. Абая, 10', detailKk: 'Абай к-сі, 10', point: { lat: 43.2380, lng: 76.8890 } },
  { label: 'Работа', kk: 'Жұмыс', detail: 'пр. Достык, 210', detailKk: 'Достық д-лы, 210', point: { lat: 43.2350, lng: 76.9250 } },
  { label: 'Аэропорт', kk: 'Әуежай', detail: 'Аэропорт Алматы', detailKk: 'Алматы әуежайы', point: { lat: 43.3521, lng: 77.0405 } },
];

function defaultFlow() {
  return {
    step: 'home',
    from: tr('Моё местоположение', 'Менің орным'),
    fromPoint: { ...PF_DEFAULT_POINT },
    to: '',
    toPoint: null,
    price: 1500,
    tariff: 'econom',
    payment: 'cash',
    luggage: false,
    autoAccept: false,
    promo: '',
    comment: '',
    entrance: '',
    extraPoint: null,
    activeField: 'to',
    routeTab: 'reco',
    requestId: null,
    searchStartedAt: null,
  };
}

function loadFlow() {
  const base = defaultFlow();
  try {
    const raw = JSON.parse(sessionStorage.getItem(FLOW_KEY) || 'null');
    if (raw && typeof raw === 'object') Object.assign(base, raw);
  } catch { /* ignore broken state */ }
  if (!PF_TARIFFS.some((t) => t.id === base.tariff)) base.tariff = 'econom';
  if (!['cash', 'transfer'].includes(base.payment)) base.payment = 'cash';
  if (!['home', 'route', 'checkout', 'searching'].includes(base.step)) base.step = 'home';
  return base;
}

function saveFlow(flow) {
  try { sessionStorage.setItem(FLOW_KEY, JSON.stringify(flow)); } catch { /* ignore */ }
}

function resetFlow() {
  try { sessionStorage.removeItem(FLOW_KEY); } catch { /* ignore */ }
}

function pfKm(a, b) {
  if (!a || !b) return 4.2;
  const R = 6371;
  const rad = (d) => d * Math.PI / 180;
  const dLat = rad(b.lat - a.lat);
  const dLng = rad(b.lng - a.lng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(h)));
}

function pfTariff(id) {
  return PF_TARIFFS.find((t) => t.id === id) || PF_TARIFFS[0];
}

function pfEstimate(flow) {
  const km = pfKm(flow.fromPoint, flow.toPoint);
  const base = 600 + km * 230;
  return Math.max(700, Math.min(20000, Math.round((base * pfTariff(flow.tariff).mult) / 50) * 50));
}

function pfEta(flow) {
  return Math.max(4, Math.round(pfKm(flow.fromPoint, flow.toPoint) * 2.6 + 2));
}

function pfCoords(p) {
  return p ? `${Number(p.lat).toFixed(4)}, ${Number(p.lng).toFixed(4)}` : '';
}

function pfLabel(p) { return tr(p.label, p.kk || p.label); }
function pfDetail(p) { return tr(p.detail || '', p.detailKk || p.detail || ''); }
function pfPayLabel(payment) { return payment === 'transfer' ? tr('Перевод на Kaspi', 'Kaspi-ге аударым') : tr('Наличные', 'Қолма-қол'); }

function pfRecents() {
  try {
    const saved = JSON.parse(localStorage.getItem(RECENT_KEY) || '[]');
    if (Array.isArray(saved) && saved.length) return saved.slice(0, 4);
  } catch { /* ignore */ }
  return PF_PLACES.slice(0, 4);
}

function pfRemember(place) {
  try {
    const list = pfRecents().filter((p) => p.label !== place.label);
    list.unshift(place);
    localStorage.setItem(RECENT_KEY, JSON.stringify(list.slice(0, 5)));
  } catch { /* ignore */ }
}

function pfTimerText(startedAt) {
  const seconds = Math.max(0, Math.floor((Date.now() - Number(startedAt || Date.now())) / 1000));
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
}

function pickupCardHtml(flow) {
  return `<div class="pf-pickup">
    <span class="pf-pickup-ic">${icon('map-pin', 'sm')}</span>
    <span class="pf-pickup-main">
      <small>${tr('Место посадки', 'Отырғызу орны')}</small>
      <b>${esc(flow.from || tr('Моё местоположение', 'Менің орным'))}</b>
      <span>${flow.fromPoint ? pfCoords(flow.fromPoint) : tr('Определяем адрес…', 'Мекенжай анықталуда…')}</span>
    </span>
    <button type="button" class="pf-pickup-edit" data-edit-pickup>${tr('Изменить', 'Өзгерту')}</button>
  </div>`;
}

function mapTopBar(ctx) {
  return `<div class="map-top">
    <button class="map-round" data-menu-toggle aria-label="${tr('Меню', 'Мәзір')}">${icon('menu')}</button>
    <div class="map-city-pill"><b>KokTaxi</b><span>${tr('Алматы · KZT', 'Алматы · KZT')}</span></div>
    <div class="map-top-actions">
      ${ctx.me.role === 'driver' ? `<a class="map-balance" href="#/wallet">${money(ctx.me.balance)}</a>` : ''}
      <button class="map-round" data-notifications aria-label="${tr('Уведомления', 'Хабарламалар')}">${icon('bell')}</button>
      <button class="map-round avatar-btn" data-profile>${avatar(ctx.me, 'sm')}</button>
    </div>
  </div>`;
}

function bindMapChrome(root, ctx) {
  bind(root, '[data-menu-toggle]', 'click', () => document.body.classList.add('menu-open'));
  bind(root, '[data-notifications]', 'click', () => openNotifications(ctx));
  bind(root, '[data-profile]', 'click', () => { window.location.hash = '#/profile'; });
}

function showMapNotice(text, type = 'info', ms = 5200) {
  const host = document.getElementById('map-notice');
  if (!host) return;
  const el = document.createElement('div');
  el.className = `map-notice ${type}`;
  const ic = type === 'success' ? 'check' : type === 'warning' ? 'info' : type === 'sos' ? 'sos' : 'car';
  el.innerHTML = `${icon(ic, 'sm')}<span>${esc(text)}</span>`;
  host.appendChild(el);
  requestAnimationFrame(() => el.classList.add('show'));
  setTimeout(() => { el.classList.remove('show'); setTimeout(() => el.remove(), 320); }, ms);
}

function renderPassenger(root, ctx, data) {
  const active = data.active?.type === 'city' ? data.active : null;
  if (active) return renderPassengerActive(root, ctx, data, active);

  const flow = loadFlow();
  if (flow.step === 'searching') {
    const req = flow.requestId ? data.mine.find((r) => r.id === flow.requestId) : null;
    if (!req) {
      flow.step = 'home';
      flow.requestId = null;
      flow.searchStartedAt = null;
      saveFlow(flow);
    } else if (req.status !== 'open') {
      flow.step = 'home';
      flow.requestId = null;
      flow.searchStartedAt = null;
      saveFlow(flow);
      ctx.refresh().then(() => ctx.reload()).catch(() => {});
      return;
    }
  }
  renderPassengerFlow(root, ctx, data, flow);
}

function renderPassengerActive(root, ctx, data, active) {
  root.innerHTML = `
    <div class="city-map-screen" id="city-map-screen">
      <div id="city-map" class="map-full"></div>
      ${mapTopBar(ctx)}
      <div class="map-notice-host" id="map-notice"></div>
      <div class="map-sheet open" id="city-sheet">
        <div class="sheet-grip"><span></span></div>
        <div class="sheet-body">${cityActiveCard(ctx, active)}</div>
      </div>
    </div>`;

  bindMapChrome(root, ctx);
  mountCityMap(root, data.map || {}, {});
  bind(root, '[data-chat]', 'click', (e) => { location.hash = `#/chats/${e.currentTarget.dataset.chat}`; });
  bind(root, '[data-call]', 'click', () => startCall(ctx, active.peer, { type: 'city', id: active.id }));
  bind(root, '[data-sos]', 'click', () => openSos(ctx, `${active.from} → ${active.to}`, { type: 'city', id: active.id }));
  bind(root, '[data-cancel]', 'click', () => cancelCity(ctx, active));
  bind(root, '[data-driver-profile]', 'click', (e) => { location.hash = `#/driver/${e.currentTarget.dataset.driverProfile}`; });
  bind(root, '[data-review]', 'click', (e) => {
    const { reviewTo, reviewName, reviewTrip } = e.currentTarget.dataset;
    openReview(ctx, { toId: reviewTo, name: reviewName, tripRef: { type: 'city', id: reviewTrip } });
  });
  applyI18n(root);
}

function renderPassengerFlow(root, ctx, data, flow) {
  let pickMode = null;
  let currentRequest = null;
  let timerId = null;
  let pollId = null;

  if (flow.step === 'searching') {
    currentRequest = flow.requestId ? data.mine.find((r) => r.id === flow.requestId) : null;
    if (!currentRequest) {
      flow.step = 'home';
      flow.requestId = null;
      flow.searchStartedAt = null;
      saveFlow(flow);
    }
  }

  const step = flow.step;
  root.innerHTML = `
    <div class="city-map-screen pf-screen step-${step}" id="city-map-screen">
      <div id="city-map" class="map-full"></div>
      ${mapTopBar(ctx)}
      <div class="map-notice-host" id="map-notice"></div>
      <div class="pf-pickup-slot" id="pf-pickup-slot">${step === 'home' ? pickupCardHtml(flow) : ''}</div>
      <button class="map-locate pf-locate" data-locate aria-label="${tr('Моё местоположение', 'Менің орным')}">${icon('map-pin')}</button>
      <div class="pf-panel ${step === 'home' ? 'home' : step === 'searching' ? 'searching' : 'full'}" id="pf-panel"></div>
    </div>`;

  bindMapChrome(root, ctx);
  const screen = root.querySelector('#city-map-screen');
  const panel = root.querySelector('#pf-panel');
  const pickupSlot = root.querySelector('#pf-pickup-slot');

  const map = mountCityMap(root, data.map || {}, {
    onRequest(r) {
      if (r.passengerId === ctx.me.id && r.status === 'open') bidsModal(ctx, r.id);
    },
  });

  let previewLayer = null;
  if (map && window.L) previewLayer = window.L.layerGroup().addTo(map);

  function updatePreview() {
    if (!previewLayer || !window.L) return;
    const L = window.L;
    previewLayer.clearLayers();
    if (flow.step === 'searching') return;
    if (flow.fromPoint) {
      L.marker([flow.fromPoint.lat, flow.fromPoint.lng], {
        icon: L.divIcon({ className: '', html: '<div class="kt-point pickup">A</div>', iconSize: [28, 28], iconAnchor: [14, 14] }),
        keyboard: false,
      }).addTo(previewLayer);
    }
    if (flow.toPoint) {
      L.marker([flow.toPoint.lat, flow.toPoint.lng], {
        icon: L.divIcon({ className: '', html: '<div class="kt-point drop">B</div>', iconSize: [28, 28], iconAnchor: [14, 14] }),
        keyboard: false,
      }).addTo(previewLayer);
    }
    if (flow.fromPoint && flow.toPoint) {
      L.polyline([[flow.fromPoint.lat, flow.fromPoint.lng], [flow.toPoint.lat, flow.toPoint.lng]], {
        color: '#ffd60a', weight: 5, opacity: 0.9, lineCap: 'round',
      }).addTo(previewLayer);
      map.fitBounds([[flow.fromPoint.lat, flow.fromPoint.lng], [flow.toPoint.lat, flow.toPoint.lng]], { padding: [70, 70], maxZoom: 14 });
    }
  }

  function locate(feedback = false) {
    if (!navigator.geolocation) return;
    navigator.geolocation.getCurrentPosition((pos) => {
      const p = { lat: pos.coords.latitude, lng: pos.coords.longitude };
      flow.fromPoint = p;
      if (!flow.from || flow.from === tr('Моё местоположение', 'Менің орным')) {
        flow.from = tr('Текущее местоположение', 'Ағымдағы орны');
      }
      saveFlow(flow);
      if (flow.step === 'home') pickupSlot.innerHTML = pickupCardHtml(flow);
      updatePreview();
      if (map) map.setView([p.lat, p.lng], 15);
      if (feedback) {
        showMapNotice(tr('Точка подачи обновлена по геолокации', 'Келу нүктесі геолокация бойынша жаңартылды'), 'success', 3500);
      }
    }, () => {}, { enableHighAccuracy: true, timeout: 6000 });
  }

  bind(root, '[data-locate]', 'click', () => {
    locate(true);
    showMapNotice(tr('Определяем ваше местоположение…', 'Орныңызды анықтаймыз…'), 'info', 2400);
  });

  if (map) {
    map.on('click', (e) => {
      if (!pickMode) return;
      const point = { lat: e.latlng.lat, lng: e.latlng.lng };
      const label = `${tr('Точка на карте', 'Картадағы нүкте')} · ${pfCoords(point)}`;
      if (pickMode === 'from') {
        flow.fromPoint = point;
        flow.from = label;
      } else {
        flow.toPoint = point;
        flow.to = label;
      }
      pickMode = null;
      screen.classList.remove('picking');
      flow.step = 'route';
      saveFlow(flow);
      setStep('route');
      showMapNotice(tr('Точка выбрана на карте', 'Нүкте картада таңдалды'), 'success', 2600);
    });
  }

  function clearAsync() {
    if (timerId) clearInterval(timerId);
    if (pollId) clearInterval(pollId);
    timerId = null;
    pollId = null;
  }

  function setStep(next) {
    clearAsync();
    flow.step = next;
    saveFlow(flow);
    screen.classList.remove('step-home', 'step-route', 'step-checkout', 'step-searching');
    screen.classList.add(`step-${next}`);
    panel.className = `pf-panel ${next === 'home' ? 'home' : next === 'searching' ? 'searching' : 'full'}`;
    pickupSlot.innerHTML = next === 'home' ? pickupCardHtml(flow) : '';
    renderPanel();
    updatePreview();
  }

  function renderPanel() {
    clearAsync();
    if (flow.step === 'home') {
      panel.innerHTML = homePanelHtml(flow);
      bindHome();
    } else if (flow.step === 'route') {
      panel.innerHTML = routePanelHtml(flow);
      bindRoute();
    } else if (flow.step === 'checkout') {
      panel.innerHTML = checkoutPanelHtml(flow);
      bindCheckout();
    } else if (flow.step === 'searching') {
      panel.innerHTML = searchingPanelHtml(flow, currentRequest);
      bindSearching();
      startSearchTimer();
      startPolling();
    }
    applyI18n(panel);
  }

function tariffCardsHtml(flow) {
  return PF_TARIFFS.map((t) => `<button type="button" class="pf-tariff ${flow.tariff === t.id ? 'active' : ''}" data-tariff="${t.id}">
    <span class="pf-tariff-ic">${icon(t.icon, 'sm')}</span>
    <b>${tr(t.name, t.kk)}</b>
    <span class="pf-tariff-meta">${icon('users', 'sm')} ${t.seats}</span>
  </button>`).join('');
}

function pfToggleHtml(id, checked, title, subtitle, compact = false) {
  return `<label class="pf-toggle-row ${compact ? 'compact' : ''}">
    <span class="pf-toggle-main"><b>${title}</b><span>${subtitle}</span></span>
    <span class="pf-switch"><input type="checkbox" id="${id}" ${checked ? 'checked' : ''} /><i></i></span>
  </label>`;
}

function homePanelHtml(flow) {
  const recents = pfRecents();
  return `<div class="pf-home">
    <div class="pf-sheet-grip"><span></span></div>
    <div class="pf-tariffs">${tariffCardsHtml(flow)}</div>
    <button type="button" class="pf-dest" data-open-route>
      <span class="pf-dest-ic">${icon('search', 'sm')}</span>
      <span class="pf-dest-main"><b>${tr('Куда и за сколько?', 'Қайда және қаншаға?')}</b><span>${tr('Укажите адрес и цену поездки', 'Мекенжай мен сапар бағасын көрсетіңіз')}</span></span>
      ${icon('chevron-right', 'sm')}
    </button>
    <div class="pf-recents">
      <div class="pf-row-title"><b>${tr('Недавние адреса', 'Соңғы мекенжайлар')}</b></div>
      ${recents.map((p, i) => `<button type="button" class="pf-place" data-recent="${i}">
        <span class="pf-place-ic">${icon('clock', 'sm')}</span>
        <span class="pf-place-main"><b>${esc(pfLabel(p))}</b><span>${esc(pfDetail(p))}</span></span>
        ${icon('chevron-right', 'sm')}
      </button>`).join('')}
    </div>
  </div>`;
}

function routePanelHtml(flow) {
  const list = flow.routeTab === 'saved' ? PF_SAVED : PF_PLACES;
  return `<div class="pf-head">
    <button type="button" class="pf-back" data-back aria-label="${tr('Назад', 'Артқа')}">${icon('arrow-left')}</button>
    <div><h3>${tr('Ваш маршрут', 'Сіздің маршрутыңыз')}</h3><p>${tr('Откуда и куда поедем', 'Қайдан және қайда барамыз')}</p></div>
  </div>
  <div class="pf-scroll">
    <div class="pf-route-fields">
      <div class="pf-route-rail"><i class="a"></i><span></span><i class="b"></i></div>
      <div class="pf-route-inputs">
        <div class="pf-route-field">
          <input id="pf-from" class="input" value="${esc(flow.from)}" placeholder="${tr('Откуда', 'Қайдан')}" autocomplete="off" />
          <button type="button" data-pick="from" title="${tr('Выбрать на карте', 'Картадан таңдау')}">${icon('map-pin', 'sm')}</button>
        </div>
        <div class="pf-route-field">
          <input id="pf-to" class="input" value="${esc(flow.to)}" placeholder="${tr('Куда', 'Қайда')}" autocomplete="off" />
          <button type="button" data-pick="to" title="${tr('Выбрать на карте', 'Картадан таңдау')}">${icon('map-pin', 'sm')}</button>
        </div>
      </div>
    </div>
    <div class="segmented wide pf-tabs" role="group">
      <button type="button" class="${flow.routeTab === 'reco' ? 'active' : ''}" data-route-tab="reco">${tr('Рекомендуемые', 'Ұсынылатын')}</button>
      <button type="button" class="${flow.routeTab === 'saved' ? 'active' : ''}" data-route-tab="saved">${tr('Сохранённые', 'Сақталған')}</button>
    </div>
    <div class="pf-suggestions">
      ${list.map((p, i) => `<button type="button" class="pf-place" data-suggest="${i}">
        <span class="pf-place-ic ${flow.routeTab === 'saved' ? 'saved' : ''}">${icon(flow.routeTab === 'saved' ? 'star' : 'map-pin', 'sm')}</span>
        <span class="pf-place-main"><b>${esc(pfLabel(p))}</b><span>${esc(pfDetail(p))}</span></span>
        ${icon('chevron-right', 'sm')}
      </button>`).join('')}
    </div>
  </div>
  <div class="pf-foot">
    <button type="button" class="pf-primary" data-route-done ${flow.from && flow.to ? '' : 'disabled'}>${icon('arrow-right', 'sm')} ${tr('Готово', 'Дайын')}</button>
  </div>`;
}

function checkoutPanelHtml(flow) {
  const t = pfTariff(flow.tariff);
  const suggested = pfEstimate(flow);
  return `<div class="pf-head">
    <button type="button" class="pf-back" data-back aria-label="${tr('Назад', 'Артқа')}">${icon('arrow-left')}</button>
    <div><h3>${tr('Оформление поездки', 'Сапарды рәсімдеу')}</h3><p>${tr('Маршрут, тариф и цена', 'Маршрут, тариф және баға')}</p></div>
  </div>
  <div class="pf-scroll">
    <div class="pf-route-card">
      <div class="pf-route-points">
        <div class="pf-rp"><i class="a">A</i><div><b>${esc(flow.from)}</b><span>${tr('Подача', 'Келу')} · ${pfCoords(flow.fromPoint)}</span></div></div>
        <div class="pf-rp"><i class="b">B</i><div><b>${esc(flow.to)}</b><span>${tr('Назначение', 'Межелі жер')} · ${pfCoords(flow.toPoint)}</span></div></div>
      </div>
      <div class="pf-route-meta">
        <span class="pill">${icon('clock', 'sm')} ${tr('около', 'шамамен')} ${pfEta(flow)} ${tr('мин', 'мин')}</span>
        <button type="button" class="pf-add-point" data-add-point>${icon('plus', 'sm')} ${tr('Доп. точка', 'Қосымша нүкте')}</button>
      </div>
      <div class="pf-extra ${flow.extraPoint !== null ? 'show' : ''}">
        <input id="pf-extra" class="input" value="${esc(flow.extraPoint || '')}" placeholder="${tr('Адрес дополнительной точки', 'Қосымша нүктенің мекенжайы')}" autocomplete="off" />
      </div>
      <div class="pf-entrance">
        <label for="pf-entrance">${tr('Подъезд', 'Кіреберіс')}</label>
        <input id="pf-entrance" class="input" value="${esc(flow.entrance || '')}" placeholder="${tr('Номер подъезда, ориентир', 'Кіреберіс нөмірі, бағдар')}" autocomplete="off" />
      </div>
    </div>

    <div class="pf-field">
      <label for="pf-promo">${tr('Промокод или комментарий', 'Промокод немесе түсініктеме')}</label>
      <input id="pf-promo" class="input" value="${esc(flow.promo || '')}" placeholder="${tr('Например: KOK2026 или «у ворот»', 'Мысалы: KOK2026 немесе «қақпа жанында»')}" autocomplete="off" />
    </div>

    <label class="check-row pf-luggage">
      <input type="checkbox" id="pf-luggage" ${flow.luggage ? 'checked' : ''} />
      <span class="checkbox">${icon('check', 'sm')}</span>
      <div><b>${tr('Есть багаж', 'Жүк бар')}</b><small>${tr('Сумка или чемодан в багажнике', 'Сөмке немесе шабадан')}</small></div>
    </label>

    <div class="pf-row-title"><b>${tr('Тариф', 'Тариф')}</b><span>${tr(t.note, t.noteKk)}</span></div>
    <div class="pf-tariffs">${tariffCardsHtml(flow)}</div>

    <div class="pf-price-card">
      <div class="pf-row-title"><b>${tr('Ваша цена', 'Сіздің бағаңыз')}</b><span>${tr('средняя по маршруту', 'маршрут бойынша орташа')} ${money(suggested)}</span></div>
      <div class="pf-price-stepper">
        <button type="button" data-price-step="-50" aria-label="${tr('Уменьшить цену', 'Бағаны азайту')}">−</button>
        <div class="pf-price-val"><input id="pf-price" inputmode="numeric" value="${Number(flow.price) || 0}" /><span>₸</span></div>
        <button type="button" data-price-step="50" aria-label="${tr('Увеличить цену', 'Бағаны көбейту')}">+</button>
      </div>
    </div>

    ${pfToggleHtml('pf-auto', flow.autoAccept,
      tr('Автопринятие предложения', 'Ұсынысты автоматты қабылдау'),
      tr('Первый водитель, согласный с ценой, будет назначен автоматически', 'Бағаңызбен келісетін бірінші жүргізуші автоматты түрде тағайындалады'))}

    <div class="pf-pay segmented wide" role="group">
      <button type="button" class="${flow.payment === 'cash' ? 'active' : ''}" data-pay="cash">${icon('wallet', 'sm')} ${tr('Наличные', 'Қолма-қол')}</button>
      <button type="button" class="${flow.payment === 'transfer' ? 'active' : ''}" data-pay="transfer">${icon('credit-card', 'sm')} ${tr('Перевод на Kaspi', 'Kaspi-ге аударым')}</button>
    </div>

  </div>
  <div class="pf-foot">
    <button type="button" class="pf-primary pf-find" data-find>${icon('search', 'sm')} ${tr('Найти водителя', 'Жүргізуші табу')}</button>
    <div class="pf-fine">${icon('shield', 'sm')} ${tr('Оплата водителю напрямую. Приложение деньги не принимает.', 'Төлем жүргізушіге тікелей. Қосымша ақша қабылдамайды.')}</div>
  </div>`;
}

function pfBidsHtml(request) {
  const bids = [...(request?.bids || [])].sort((a, b) => a.price - b.price);
  if (!bids.length) {
    return `<div class="pf-wait">${icon('users', 'sm')}<span>${tr('Водители рядом получают заказ. Обычно первое предложение приходит за 1–2 минуты.', 'Жақын жүргізушілер тапсырысты алады. Әдетте бірінші ұсыныс 1–2 минутта келеді.')}</span></div>`;
  }
  return `<div class="pf-bids" id="pf-bids">${bids.map((b, i) => `<div class="pf-bid ${i === 0 ? 'best' : ''}">
    ${avatar(b.driver, 'sm')}
    <div class="pf-bid-main">
      <b>${esc(b.driver?.name || tr('Водитель', 'Жүргізуші'))}</b>
      <span>${esc(b.driver?.car?.model || '')} ${esc(b.driver?.car?.plate || '')} · ${b.etaMin} ${tr('мин', 'мин')}</span>
    </div>
    <div class="pf-bid-price"><b>${money(b.price)}</b></div>
    <button type="button" class="btn btn-sm btn-primary" data-accept-bid="${b.id}">${tr('Выбрать', 'Таңдау')}</button>
  </div>`).join('')}</div>`;
}

function searchingPanelHtml(flow, request) {
  const count = request?.bids?.length || 0;
  const sub = count
    ? tr(`${count} ${count === 1 ? 'предложение' : 'предложений'} от водителей`, `Жүргізушілерден ${count} ұсыныс`)
    : tr('Водители рядом получают заказ', 'Жақын жүргізушілер тапсырысты алады');
  return `<div class="pf-search">
    <div class="pf-sheet-grip"><span></span></div>
    <div class="pf-search-head">
      <span class="pf-pulse"></span>
      <div class="pf-search-title"><b>${tr('Ищем водителей…', 'Жүргізушілерді іздеп жатырмыз…')}</b><span id="pf-search-sub">${sub}</span></div>
      <span class="pf-timer" id="pf-timer">${pfTimerText(flow.searchStartedAt)}</span>
    </div>
    <div class="pf-search-price">
      <button type="button" data-price-step="-50">− 50</button>
      <div class="pf-search-sum"><b id="pf-search-price">${money(flow.price)}</b><span>${pfPayLabel(flow.payment)}</span></div>
      <button type="button" data-price-step="50">+ 50</button>
    </div>
    <button type="button" class="pf-raise" data-raise>${icon('trending', 'sm')} ${tr('Поднять цену', 'Бағаны көтеру')}</button>
    ${pfToggleHtml('pf-search-auto', flow.autoAccept,
      tr('Автопринятие', 'Автоматты қабылдау'),
      tr('Назначить первого водителя с подходящей ценой', 'Сәйкес бағасы бар бірінші жүргізушіні тағайындау'), true)}
    <div class="pf-search-route">
      <div class="pf-rp"><i class="a">A</i><div><b>${esc(flow.from)}</b><span>${pfCoords(flow.fromPoint)}</span></div></div>
      <div class="pf-rp"><i class="b">B</i><div><b>${esc(flow.to)}</b><span>${pfCoords(flow.toPoint)}</span></div></div>
    </div>
    <div id="pf-bids-slot">${pfBidsHtml(request)}</div>
    <button type="button" class="pf-cancel" data-cancel-search>${tr('Отменить заказ', 'Тапсырыстан бас тарту')}</button>
  </div>`;
}

  function bindHome() {
    bind(panel, '[data-open-route]', 'click', () => { flow.activeField = 'to'; setStep('route'); });
    bind(panel, '[data-tariff]', 'click', (e) => {
      flow.tariff = e.currentTarget.dataset.tariff;
      flow.price = pfEstimate(flow);
      saveFlow(flow);
      renderPanel();
    });
    const recents = pfRecents();
    bind(panel, '[data-recent]', 'click', (e) => {
      const place = recents[Number(e.currentTarget.dataset.recent)];
      if (!place) return;
      flow.to = pfLabel(place);
      flow.toPoint = { ...place.point };
      flow.price = pfEstimate(flow);
      flow.activeField = 'to';
      saveFlow(flow);
      setStep('checkout');
    });
  }

  function bindRoute() {
    const fromInput = panel.querySelector('#pf-from');
    const toInput = panel.querySelector('#pf-to');
    const done = panel.querySelector('[data-route-done]');
    const list = flow.routeTab === 'saved' ? PF_SAVED : PF_PLACES;
    const sync = () => {
      flow.from = fromInput.value.trim();
      flow.to = toInput.value.trim();
      if (done) done.disabled = !(flow.from && flow.to);
      saveFlow(flow);
    };
    fromInput.addEventListener('focus', () => { flow.activeField = 'from'; });
    toInput.addEventListener('focus', () => { flow.activeField = 'to'; });
    fromInput.addEventListener('input', sync);
    toInput.addEventListener('input', sync);
    bind(panel, '[data-pick]', 'click', (e) => {
      pickMode = e.currentTarget.dataset.pick;
      flow.activeField = pickMode;
      saveFlow(flow);
      screen.classList.add('picking');
      showMapNotice(tr('Нажмите на карту, чтобы выбрать точку', 'Нүктені таңдау үшін картаға басыңыз'), 'info', 9000);
    });
    bind(panel, '[data-route-tab]', 'click', (e) => {
      flow.routeTab = e.currentTarget.dataset.routeTab;
      saveFlow(flow);
      renderPanel();
    });
    bind(panel, '[data-suggest]', 'click', (e) => {
      const place = list[Number(e.currentTarget.dataset.suggest)];
      if (!place) return;
      if (flow.activeField === 'from') {
        flow.from = pfLabel(place);
        flow.fromPoint = { ...place.point };
      } else {
        flow.to = pfLabel(place);
        flow.toPoint = { ...place.point };
      }
      if (flow.from && flow.to) flow.price = pfEstimate(flow);
      saveFlow(flow);
      renderPanel();
      updatePreview();
    });
    bind(panel, '[data-back]', 'click', () => setStep('home'));
    if (done) done.addEventListener('click', () => {
      if (!flow.from || !flow.to) return;
      if (!flow.price || flow.price < 100) flow.price = pfEstimate(flow);
      saveFlow(flow);
      setStep('checkout');
    });
  }

  function bindCheckout() {
    bind(panel, '[data-back]', 'click', () => setStep('route'));
    const priceInput = panel.querySelector('#pf-price');
    priceInput.addEventListener('input', () => {
      const n = Number(String(priceInput.value).replace(/[^\d]/g, ''));
      flow.price = Math.max(0, Math.min(20000, n));
      saveFlow(flow);
    });
    bind(panel, '[data-price-step]', 'click', (e) => {
      const delta = Number(e.currentTarget.dataset.priceStep);
      const next = Math.max(100, Math.min(20000, Math.round((Number(priceInput.value || flow.price) + delta) / 50) * 50));
      flow.price = next;
      priceInput.value = next;
      saveFlow(flow);
    });
    bind(panel, '[data-tariff]', 'click', (e) => {
      flow.tariff = e.currentTarget.dataset.tariff;
      flow.price = pfEstimate(flow);
      saveFlow(flow);
      renderPanel();
    });
    const auto = panel.querySelector('#pf-auto');
    if (auto) auto.addEventListener('change', () => { flow.autoAccept = auto.checked; saveFlow(flow); });
    bind(panel, '[data-pay]', 'click', (e) => {
      flow.payment = e.currentTarget.dataset.pay;
      saveFlow(flow);
      panel.querySelectorAll('[data-pay]').forEach((b) => b.classList.toggle('active', b.dataset.pay === flow.payment));
    });
    const lug = panel.querySelector('#pf-luggage');
    if (lug) lug.addEventListener('change', () => { flow.luggage = lug.checked; saveFlow(flow); });
    const promo = panel.querySelector('#pf-promo');
    if (promo) promo.addEventListener('input', () => { flow.promo = promo.value; saveFlow(flow); });
    const entrance = panel.querySelector('#pf-entrance');
    if (entrance) entrance.addEventListener('input', () => { flow.entrance = entrance.value; saveFlow(flow); });
    const extra = panel.querySelector('#pf-extra');
    if (extra) extra.addEventListener('input', () => { flow.extraPoint = extra.value; saveFlow(flow); });
    bind(panel, '[data-add-point]', 'click', () => {
      flow.extraPoint = flow.extraPoint === null ? '' : null;
      saveFlow(flow);
      renderPanel();
    });
    bind(panel, '[data-find]', 'click', submitRequest);
  }

  function bindSearching() {
    bind(panel, '[data-price-step]', 'click', (e) => {
      const delta = Number(e.currentTarget.dataset.priceStep);
      adjustPrice(Number(flow.price) + delta);
    });
    bind(panel, '[data-raise]', 'click', () => adjustPrice(Number(flow.price) + 100));
    const auto = panel.querySelector('#pf-search-auto');
    if (auto) auto.addEventListener('change', async () => {
      flow.autoAccept = auto.checked;
      saveFlow(flow);
      try {
        await api(`/city/requests/${flow.requestId}/price`, { method: 'POST', body: { price: Number(flow.price), autoAccept: flow.autoAccept } });
      } catch (e) { showMapNotice(e.message, 'warning'); }
    });
    bind(panel, '[data-cancel-search]', 'click', cancelSearch);
    bind(panel, '[data-accept-bid]', 'click', (e) => acceptBid(e.currentTarget.dataset.acceptBid));
  }

  async function adjustPrice(value) {
    const next = Math.max(100, Math.min(20000, Math.round(Number(value) / 50) * 50));
    flow.price = next;
    saveFlow(flow);
    const el = panel.querySelector('#pf-search-price');
    if (el) el.textContent = money(next);
    try {
      await api(`/city/requests/${flow.requestId}/price`, { method: 'POST', body: { price: next, autoAccept: !!flow.autoAccept } });
    } catch (e) { showMapNotice(e.message, 'warning'); }
  }

  function startSearchTimer() {
    if (timerId) clearInterval(timerId);
    const tick = () => {
      const el = panel.querySelector('#pf-timer');
      if (el) el.textContent = pfTimerText(flow.searchStartedAt);
    };
    tick();
    timerId = setInterval(tick, 1000);
  }

  function startPolling() {
    if (pollId) clearInterval(pollId);
    pollId = setInterval(async () => {
      if (document.hidden) return;
      if (!document.getElementById('pf-panel')) { clearInterval(pollId); return; }
      try {
        const fresh = await api('/city/requests');
        const req = flow.requestId ? fresh.mine.find((r) => r.id === flow.requestId) : null;
        if (!req) { clearAsync(); resetFlow(); await ctx.refresh(); ctx.reload(); return; }
        if (req.status !== 'open') { clearAsync(); await ctx.refresh(); ctx.reload(); return; }
        currentRequest = req;
        const slot = panel.querySelector('#pf-bids-slot');
        const currentIds = Array.from(panel.querySelectorAll('[data-accept-bid]')).map((b) => b.dataset.acceptBid).sort().join(',');
        const nextIds = (req.bids || []).map((b) => b.id).sort().join(',');
        if (slot && currentIds !== nextIds) {
          slot.innerHTML = pfBidsHtml(req);
          bind(panel, '[data-accept-bid]', 'click', (e) => acceptBid(e.currentTarget.dataset.acceptBid));
          const sub = panel.querySelector('#pf-search-sub');
          if (sub) {
            sub.textContent = req.bids.length
              ? tr(`${req.bids.length} ${req.bids.length === 1 ? 'предложение' : 'предложений'} от водителей`, `Жүргізушілерден ${req.bids.length} ұсыныс`)
              : tr('Водители рядом получают заказ', 'Жақын жүргізушілер тапсырысты алады');
          }
          applyI18n(panel);
        }
      } catch { /* polling should not break the page */ }
    }, 5000);
  }

  async function acceptBid(bidId) {
    try {
      clearAsync();
      await api(`/city/requests/${flow.requestId}/accept`, { method: 'POST', body: { bidId } });
      flow.step = 'home';
      flow.requestId = null;
      flow.searchStartedAt = null;
      saveFlow(flow);
      toast(tr('Водитель назначен. Оплата напрямую.', 'Жүргізуші тағайындалды. Тікелей төлем.'), 'success');
      await ctx.refresh();
      ctx.reload();
    } catch (e) { showMapNotice(e.message, 'warning'); }
  }

  async function cancelSearch() {
    const ok = await confirmModal({
      title: tr('Отменить заказ?', 'Тапсырыстан бас тарту керек пе?'),
      text: tr('Поиск водителя остановится. Вы сможете создать новую заявку.', 'Жүргізуші іздеу тоқтайды. Жаңа сұраныс жасай аласыз.'),
      confirmText: tr('Отменить заказ', 'Тапсырыстан бас тарту'), danger: true, iconName: 'x',
    });
    if (!ok) return;
    try {
      clearAsync();
      await api(`/city/requests/${flow.requestId}/cancel`, { method: 'POST' });
      resetFlow();
      await ctx.refresh();
      ctx.reload();
    } catch (e) { showMapNotice(e.message, 'warning'); }
  }

  async function submitRequest() {
    const btn = panel.querySelector('[data-find]');
    if (btn) btn.disabled = true;
    if (!flow.from || !flow.to) {
      if (btn) btn.disabled = false;
      return showMapNotice(tr('Укажите откуда и куда', 'Қайдан және қайда екенін жазыңыз'), 'warning');
    }
    if (!flow.price || flow.price < 100) {
      if (btn) btn.disabled = false;
      return showMapNotice(tr('Укажите цену поездки', 'Сапар бағасын жазыңыз'), 'warning');
    }
    const commentParts = [];
    if (flow.promo) commentParts.push(flow.promo);
    if (flow.comment) commentParts.push(flow.comment);
    if (flow.entrance) commentParts.push(`${tr('Подъезд', 'Кіреберіс')}: ${flow.entrance}`);
    if (flow.extraPoint) commentParts.push(`${tr('Доп. точка', 'Қосымша нүкте')}: ${flow.extraPoint}`);
    try {
      const res = await api('/city/requests', {
        method: 'POST',
        body: {
          from: flow.from,
          to: flow.to,
          comment: commentParts.join(' · '),
          offeredPrice: Number(flow.price),
          passengers: 1,
          luggage: flow.luggage ? 1 : 0,
          pickup: flow.fromPoint,
          pickupLabel: flow.from,
          drop: flow.toPoint,
          dropLabel: flow.to,
          paymentMethod: flow.payment,
          tariff: flow.tariff,
          autoAccept: !!flow.autoAccept,
          promo: flow.promo,
          entrance: flow.entrance,
          extraPoint: flow.extraPoint,
        },
      });
      if (flow.toPoint) {
        pfRemember({ label: flow.to, kk: flow.to, detail: tr('Недавний адрес', 'Соңғы мекенжай'), detailKk: 'Соңғы мекенжай', point: flow.toPoint });
      }
      flow.requestId = res.request.id;
      flow.searchStartedAt = Date.now();
      flow.step = 'searching';
      saveFlow(flow);
      sessionStorage.setItem('koktaxi_notice', JSON.stringify({
        text: tr(`Заявка опубликована. ${res.broadcastTo} машин рядом получили её.`, `Сұраныс жарияланды. Жақын ${res.broadcastTo} көлік оны алды.`),
        type: 'success',
      }));
      await ctx.refresh();
      ctx.reload();
    } catch (e) {
      showMapNotice(e.message, 'warning');
      if (btn) btn.disabled = false;
    }
  }

  pickupSlot.addEventListener('click', (e) => {
    if (e.target.closest('[data-edit-pickup]')) { flow.activeField = 'from'; setStep('route'); }
  });
  renderPanel();
  updatePreview();
  if (flow.step === 'home') locate();
}

async function bidsModal(ctx, requestId) {
  let data;
  try { data = await api('/city/requests'); } catch (e) { return toast(e.message, 'error'); }
  const request = data.mine.find((r) => r.id === requestId);
  if (!request) return toast(tr('Заявка не найдена', 'Сұраныс табылмады'), 'error');
  const sorted = [...request.bids].sort((a, b) => a.price - b.price);
  const m = modal({
    title: tr('Предложения водителей', 'Жүргізушілер ұсыныстары'),
    subtitle: `${request.from} → ${request.to} · ${request.passengers || 1} ${tr('пасс.', 'жолаушы')} · ${luggageLabel(request.luggage)} · ${tr('ваша цена', 'сіздің бағаңыз')} ${money(request.offeredPrice)}`,
    size: 'wide', iconName: 'users',
    body: sorted.length ? `<div class="list">${sorted.map((b, i) => `
      <div class="bid-row ${i === 0 ? 'best' : ''}">
        ${avatar(b.driver, '')}
        <div class="grow">
          <div class="row" style="gap:7px"><b>${esc(b.driver.name)}</b>${b.driver.verified ? `<span class="pill green" style="height:20px;padding:0 7px">${icon('badge-check', 'sm')} ${tr('проверен', 'тексерілген')}</span>` : ''}</div>
          <div class="row" style="gap:8px;margin-top:2px">${stars(b.driver.rating || 0)} <span class="muted tiny">${esc(b.driver.car?.model || '')} ${esc(b.driver.car?.plate || '')}</span></div>
          <div class="muted tiny" style="margin-top:5px">${esc(b.comment || tr('Без комментария', 'Түсініктемесіз'))} · ${tr('подача', 'келу')} ${b.etaMin} ${tr('мин', 'мин')}</div>
        </div>
        <div class="bid-price"><b>${money(b.price)}</b><span>${b.price <= request.offeredPrice ? tr('в вашу цену', 'сіздің бағаңызда') : `${tr('выше на', 'артық')} ${money(b.price - request.offeredPrice)}`}</span></div>
        <button class="btn btn-sm btn-primary" data-accept="${b.id}">${tr('Выбрать', 'Таңдау')}</button>
      </div>`).join('')}</div>`
      : empty('users', tr('Ставок пока нет', 'Әзірге ставка жоқ'), tr('Водители рядом получат уведомление. Обычно первое предложение приходит за 1–2 минуты.', 'Жақын жүргізушілер хабарлама алады. Әдетте бірінші ұсыныс 1–2 минутта келеді.')),
    onMount(el, close) {
      el.querySelectorAll('[data-accept]').forEach((btn) => btn.addEventListener('click', async () => {
        btn.disabled = true;
        try {
          await api(`/city/requests/${request.id}/accept`, { method: 'POST', body: { bidId: btn.dataset.accept } });
          toast(tr(`Водитель назначен. Оплата напрямую ${money(request.offeredPrice)}.`, `Жүргізуші тағайындалды. Тікелей төлем ${money(request.offeredPrice)}.`), 'success');
          close();
          await ctx.refresh();
          ctx.reload();
        } catch (e) {
          btn.disabled = false;
          if (e.code === 'TOPUP') {
            toast(e.message, 'error');
            openTopup(ctx, Math.max(500, Math.ceil((request.offeredPrice - ctx.me.balance) / 100) * 100));
          } else toast(e.message, 'error');
        }
      }));
    },
  });
  return m;
}

async function completeCity(ctx, active) {
  try {
    const res = await api(`/city/requests/${active.id}/complete`, { method: 'POST' });
    toast(tr(`Поездка завершена. Комиссия ${money(res.commission)} списана с баланса.`, `Сапар аяқталды. ${money(res.commission)} комиссия баланстан алынды.`), 'success');
    await ctx.refresh();
    ctx.reload();
    if (active.peer) {
      setTimeout(() => {
        if (ctx.me.role === 'driver') openPassengerReview(ctx, { toId: active.peer.id, name: active.peer.name, tripRef: { type: 'city', id: active.id } });
        else openReview(ctx, { toId: active.peer.id, name: active.peer.name, tripRef: { type: 'city', id: active.id } });
      }, 400);
    }
  } catch (e) { toast(e.message, 'error'); }
}

async function cancelCity(ctx, active) {
  try {
    await api(`/city/requests/${active.id}/cancel`, { method: 'POST' });
    toast(tr('Поездка отменена. Оплата напрямую не потребовалась.', 'Сапар тоқтатылды. Тікелей төлем қажет болмады.'), 'success');
    await ctx.refresh();
    ctx.reload();
  } catch (e) { toast(e.message, 'error'); }
}

/* ============================== DRIVER ============================== */
function renderDriver(root, ctx, data) {
  const active = data.active?.type === 'city' ? data.active : null;
  const needVerify = !ctx.me.verified;
  const blocked = ctx.me.balance <= 0;
  const open = data.open;
  const myTrips = data.mine.filter((r) => r.driverId === ctx.me.id);
  const stored = sessionStorage.getItem('koktaxi_sheet');
  const sheetOpen = stored === 'open' || (!stored && (needVerify || blocked));

  root.innerHTML = `
    <div class="city-map-screen" id="city-map-screen">
      <div id="city-map" class="map-full"></div>
      ${mapTopBar(ctx)}
      <div class="map-notice-host" id="map-notice"></div>
      <button class="map-locate" data-locate aria-label="${tr('Моё местоположение', 'Менің орным')}">${icon('map-pin')}</button>

      ${active && active.role === 'driver' ? `<div class="trip-finish-bar">
        <div class="finish-info">
          <span>${badge(active.status)}</span>
          <b>${esc(active.from)} → ${esc(active.to)}</b>
          <small>${money(active.price)} · ${tr('пассажир платит напрямую', 'жолаушы тікелей төлейді')}</small>
        </div>
        <div class="finish-actions">
          ${active.chatId ? `<button class="map-round" data-chat="${active.chatId}">${icon('chat', 'sm')}</button>` : ''}
          <button class="map-round" data-call>${icon('phone', 'sm')}</button>
          <button class="map-round danger" data-sos>${icon('sos', 'sm')}</button>
          ${active.status === 'accepted' ? `<button class="btn btn-primary" data-start="${active.id}">${icon('check', 'sm')} ${tr('Я на месте', 'Мен келдім')}</button>` : ''}
          ${active.status === 'in_progress' ? `<button class="btn btn-success" data-complete="${active.id}">${icon('check', 'sm')} ${tr('Завершить поездку', 'Сапарды аяқтау')}</button>` : ''}
        </div>
      </div>` : ''}

      <div class="map-sheet driver-sheet ${sheetOpen ? 'open' : ''}" id="city-sheet">
        <button class="sheet-grip" data-sheet-toggle aria-label="${tr('Открыть панель', 'Панельді ашу')}"><span></span></button>
        <button class="sheet-peek" data-sheet-toggle>
          <div>
            <small>${tr('Заказы города', 'Қала тапсырыстары')}</small>
            <b>${open.length ? tr(`${open.length} ${open.length === 1 ? 'клиент' : 'клиента'} рядом`, `Жақын жерде ${open.length} клиент`) : tr('Нет заказов рядом', 'Жақын жерде тапсырыс жоқ')}</b>
            <span>${tr('Свайп вверх · доступные заявки', 'Жоғары сырғыту · қолжетімді сұраныстар')}</span>
          </div>
          <span class="peek-badge ${blocked || needVerify ? 'red' : 'green'}">${needVerify ? tr('нужна проверка', 'тексеру керек') : blocked ? tr('баланс 0 ₸', 'баланс 0 ₸') : `${open.length} ${tr('рядом', 'жақын')}`}</span>
        </button>
        <div class="sheet-body">
          ${needVerify ? `<div class="gate" style="border-color:rgba(255,214,10,.3);background:linear-gradient(90deg,rgba(255,214,10,.12),transparent)">
            <div class="gate-icon" style="background:var(--yellow-soft);color:var(--yellow)">${icon('camera', 'lg')}</div>
            <div><b>${tr('Верификация обязательна', 'Верификация міндетті')}</b><p>${tr('Пройдите проверку через камеру, чтобы получать городские заказы и создавать межгородские рейсы.', 'Қалалық тапсырыстар алу және қалааралық рейстер жасау үшін камера арқылы тексеруден өтіңіз.')}</p></div>
            <a class="btn btn-primary btn-sm" href="#/verification">${icon('arrow-right', 'sm')} ${tr('Пройти', 'Өту')}</a>
          </div>` : ''}
          ${blocked ? gateBanner(ctx, tr('Комиссия списывается с баланса. Пополните баланс комиссии, чтобы принимать новые заказы.', 'Комиссия баланстан алынады. Жаңа тапсырыстар алу үшін комиссия балансын толықтырыңыз.')) : ''}

          <div class="driver-stats">
            <div><b>${open.length}</b><span>${tr('в радиусе', 'радиуста')} ${data.radiusKm} ${tr('км', 'км')}</span></div>
            <div><b>${(ctx.me.rating || 0).toFixed(1)}</b><span>${tr('рейтинг', 'рейтинг')} · ${ctx.me.ratingCount || 0}</span></div>
            <div><b>${money(ctx.me.balance)}</b><span>${tr('баланс комиссии', 'комиссия балансы')}</span></div>
          </div>

          <div class="sheet-head">
            <div><h3>${tr('Открытые заявки', 'Ашық сұраныстар')}</h3><p>${tr('Расстояние, багаж и рейтинг пассажира', 'Қашықтық, жүк және жолаушы рейтингі')}</p></div>
            <button class="btn btn-sm btn-ghost" data-refresh>${icon('refresh', 'sm')} ${tr('Обновить', 'Жаңарту')}</button>
          </div>
          ${open.length ? `<div class="list driver-orders" id="driver-orders">${open.map((r) => driverRequestRow(ctx, r, needVerify || blocked)).join('')}</div>`
            : empty('city', tr('В радиусе пока нет заявок', 'Радиуста әзірге сұраныс жоқ'), tr(`Заказы дальше ${data.radiusKm} км не транслируются. Новые появятся автоматически.`, `${data.radiusKm} км-ден алыс тапсырыстар көрсетілмейді. Жаңалары автоматты түрде пайда болады.`))}

          ${active ? `<div class="sheet-head" style="margin-top:18px"><div><h3>${tr('Текущая поездка', 'Ағымдағы сапар')}</h3></div></div>${cityActiveCard(ctx, active)}` : ''}
          ${myTrips.length ? `<div class="sheet-head" style="margin-top:18px"><div><h3>${tr('Мои поездки', 'Менің сапарларым')}</h3></div></div>
            <div class="list">${myTrips.slice(0, 6).map((r) => `<div class="list-item">
              <div class="li-main"><b>${esc(r.from)} → ${esc(r.to)}</b><span>${timeAgo(r.createdAt)} · ${esc(r.passenger?.name || '')}</span></div>
              ${badge(r.status)}
              <div class="li-right"><b>${money(r.agreedPrice ?? r.offeredPrice)}</b></div>
              ${r.status === 'completed' && r.passenger ? `<button class="btn btn-sm btn-soft" data-review data-review-to="${r.passenger.id}" data-review-name="${esc(r.passenger.name)}" data-review-trip="${r.id}">${icon('star', 'sm')} ${tr('Оценить', 'Бағалау')}</button>` : ''}
            </div>`).join('')}</div>` : ''}
        </div>
      </div>
    </div>`;

  bindMapChrome(root, ctx);
  const screen = root.querySelector('#city-map-screen');
  const sheet = root.querySelector('#city-sheet');
  const setSheet = (openState) => {
    sheet.classList.toggle('open', openState);
    screen.classList.toggle('sheet-open', openState);
    sessionStorage.setItem('koktaxi_sheet', openState ? 'open' : 'closed');
  };
  bind(root, '[data-sheet-toggle]', 'click', () => setSheet(!sheet.classList.contains('open')));
  let touchY = 0;
  sheet.addEventListener('touchstart', (e) => { touchY = e.touches[0].clientY; }, { passive: true });
  sheet.addEventListener('touchend', (e) => {
    const dy = e.changedTouches[0].clientY - touchY;
    if (dy < -35) setSheet(true);
    else if (dy > 35) setSheet(false);
  }, { passive: true });

  bind(root, '[data-topup]', 'click', () => openTopup(ctx, 2000));
  bind(root, '[data-refresh]', 'click', () => ctx.reload());
  bind(root, '[data-chat]', 'click', (e) => { location.hash = `#/chats/${e.currentTarget.dataset.chat}`; });
  bind(root, '[data-call]', 'click', () => startCall(ctx, active?.peer, active ? { type: 'city', id: active.id } : null));
  bind(root, '[data-sos]', 'click', () => openSos(ctx, active ? `${active.from} → ${active.to}` : '', active ? { type: 'city', id: active.id } : null));
  bind(root, '[data-start]', 'click', () => tripAction(ctx, `/city/requests/${active.id}/start`, tr('Поездка началась. Хорошей дороги!', 'Сапар басталды. Жолыңыз болсын!')));
  bind(root, '[data-complete]', 'click', () => completeCity(ctx, active));
  bind(root, '[data-take]', 'click', (e) => takeModal(ctx, data.open.find((r) => r.id === e.currentTarget.dataset.take)));
  bind(root, '[data-counter]', 'click', (e) => bidModal(ctx, e.currentTarget.dataset.counter, needVerify, blocked));
  bind(root, '[data-decline]', 'click', (e) => declineOrder(ctx, e.currentTarget.dataset.decline));
  bind(root, '[data-review]', 'click', (e) => {
    const { reviewTo, reviewName, reviewTrip } = e.currentTarget.dataset;
    openReview(ctx, { toId: reviewTo, name: reviewName, tripRef: { type: 'city', id: reviewTrip } });
  });
  root.querySelector('[data-locate]')?.addEventListener('click', () => {
    if (!navigator.geolocation) return;
    navigator.geolocation.getCurrentPosition((pos) => {
      if (map) map.setView([pos.coords.latitude, pos.coords.longitude], 14);
      showMapNotice(tr('Карта центрирована по вашему местоположению', 'Карта орныңыз бойынша орталықтандырылды'), 'success', 3000);
    });
  });

  const map = mountCityMap(root, data.map || {}, {
    onRequest(r) {
      const card = root.querySelector(`[data-take="${r.id}"]`)?.closest('.order-card');
      if (card) {
        setSheet(true);
        setTimeout(() => {
          card.scrollIntoView({ behavior: 'smooth', block: 'center' });
          card.classList.add('map-focus');
          setTimeout(() => card.classList.remove('map-focus'), 1800);
        }, 120);
      }
    },
  });
  if (map) map.setView([ctx.me.location?.lat || 43.2389, ctx.me.location?.lng || 76.8897], 13);

  const pending = sessionStorage.getItem('koktaxi_notice');
  if (pending) {
    try { const n = JSON.parse(pending); setTimeout(() => showMapNotice(n.text, n.type, 5200), 600); } catch { /* ignore */ }
    sessionStorage.removeItem('koktaxi_notice');
  } else if (open.length) {
    setTimeout(() => showMapNotice(tr(`${open.length} клиентов в радиусе ${data.radiusKm} км. Свайп вверх — список заявок.`, `Радиус ${data.radiusKm} км ішінде ${open.length} клиент. Жоғары сырғытыңыз — сұраныстар тізімі.`), 'info', 5200), 800);
  }
  applyI18n(root);
  startDriverPolling(root, ctx, data.open.map((r) => r.id));
}

function driverRequestRow(ctx, r, disabled) {
  const km = r.distanceKm;
  const bid = r.myBid;
  return `<div class="order-card ${bid ? 'has-bid' : ''}">
    <div class="order-head">
      <div class="row wrap" style="gap:6px">
        <span class="pill yellow">${icon('map-pin', 'sm')} ${kmLabel(km) || tr('рядом', 'жақын')}</span>
        <span class="pill">${icon('clock', 'sm')} ${timeAgo(r.createdAt)}</span>
      </div>
      <div class="order-price"><b>${money(r.offeredPrice)}</b><span>${tr('пассажир платит напрямую', 'жолаушы тікелей төлейді')}</span></div>
    </div>
    <div class="order-route">
      <span class="order-dot"></span>
      <b>${esc(r.from)}</b>
      ${icon('arrow-right', 'sm')}
      <b>${esc(r.to)}</b>
    </div>
    <div class="order-facts">
      <span>${icon('users', 'sm')} ${r.passengers || 1} ${tr('пасс.', 'жолаушы')}</span>
      <span>${icon('luggage', 'sm')} ${r.luggage ? tr('есть багаж', 'жүк бар') : tr('без багажа', 'жүк жоқ')}</span>
      <span>${stars(r.passenger?.rating || 0)} ${r.passenger?.ratingCount ? `(${r.passenger.ratingCount})` : ''}</span>
    </div>
    <div class="order-passenger">
      ${avatar(r.passenger, 'sm')}
      <b>${esc(r.passenger?.name || tr('Пассажир', 'Жолаушы'))}</b>
      <span class="muted tiny">${r.bids.length} ${tr(r.bids.length === 1 ? 'предложение' : 'предложений', 'ұсыныс')}</span>
    </div>
    ${r.comment ? `<div class="order-comment">${icon('chat', 'sm')} ${esc(r.comment)}</div>` : ''}
    <div class="order-foot">
      <div class="order-balance ${disabled ? 'blocked' : ''}">
        ${icon('wallet', 'sm')}
        ${disabled ? (ctx.me.verified ? tr('Баланс 0 ₸ · приём закрыт', 'Баланс 0 ₸ · қабылдау жабық') : tr('Нужна верификация', 'Верификация керек')) : `${tr('Баланс', 'Баланс')} ${money(ctx.me.balance)} · ${tr('доступ открыт', 'қолжетімді')}`}
      </div>
      <div class="order-actions">
        ${bid
          ? `<span class="pill yellow">${icon('send', 'sm')} ${tr('ваша ставка', 'сіздің ставкаңыз')} ${money(bid.price)}</span>
             <button class="btn btn-sm btn-ghost" data-decline="${r.id}">${icon('x', 'sm')} ${tr('Отказ', 'Бас тарту')}</button>`
          : `<button class="btn btn-success order-main-btn" data-take="${r.id}" ${disabled ? 'disabled' : ''}>${icon('check', 'sm')} ${tr('Принять', 'Қабылдау')}</button>
             <button class="btn btn-soft" data-counter="${r.id}" ${disabled ? 'disabled' : ''}>${icon('trending', 'sm')} ${tr('Встречная цена', 'Қарсы баға')}</button>
             <button class="btn btn-ghost" data-decline="${r.id}">${icon('x', 'sm')} ${tr('Отказ', 'Бас тарту')}</button>`}
      </div>
    </div>
  </div>`;
}

function takeModal(ctx, r) {
  if (!r) return;
  if (!ctx.me.verified) return toast('Сначала пройдите верификацию', 'error');
  if (ctx.me.balance <= 0) {
    toast('Пополните баланс — приём заказов заблокирован', 'error');
    return openTopup(ctx, 1000);
  }
  const commission = r.offeredPrice * ctx.settings.commissionCity / 100;
  modal({
    title: 'Принять заказ?', subtitle: `${r.from} → ${r.to}`, iconName: 'car', iconTone: 'green', size: 'narrow',
    body: `
      <div class="row between" style="margin-bottom:12px">
        <span class="muted small">Пассажир платит напрямую</span>
        <b style="font-size:24px;letter-spacing:-.7px">${money(r.offeredPrice)}</b>
      </div>
      ${orderMeta(r.passengers || 1, r.luggage || 0)}
      <div class="summary-box" style="margin-top:12px">
        <div class="summary-row"><span>Оплата водителю</span><b>${money(r.offeredPrice)} · ${r.paymentMethod === 'transfer' ? 'перевод' : 'наличные'}</b></div>
        <div class="summary-row"><span>Комиссия сервиса ${ctx.settings.commissionCity}%</span><b>−${money(commission)} с баланса</b></div>
        <div class="summary-row total"><span>Спишется после поездки</span><b>${money(commission)}</b></div>
      </div>
      <div class="notice yellow" style="margin-top:12px">${icon('wallet', 'sm')}<div>Ваш баланс комиссии: <b>${money(ctx.me.balance)}</b>. Пассажир платит вам ${r.paymentMethod === 'transfer' ? 'переводом' : 'наличными'} напрямую.</div></div>
      <div class="modal-foot" style="padding:20px 0 0">
        <button class="btn btn-ghost" data-modal-close>Отмена</button>
        <button class="btn btn-success" id="take-confirm">${icon('check', 'sm')} Принять за ${money(r.offeredPrice)}</button>
      </div>`,
    onMount(el, close) {
      el.querySelector('#take-confirm').addEventListener('click', async (e) => {
        const btn = e.currentTarget;
        btn.disabled = true;
        try {
          const res = await api(`/city/requests/${r.id}/take`, { method: 'POST' });
          sessionStorage.setItem('koktaxi_sheet', 'closed');
          sessionStorage.setItem('koktaxi_notice', JSON.stringify({ text: tr(`Заказ принят. Маршрут открыт на карте. Пассажир заплатит напрямую ${money(res.request.agreedPrice)}.`, `Тапсырыс қабылданды. Маршрут картада ашылды. Жолаушы тікелей ${money(res.request.agreedPrice)} төлейді.`), type: 'success' }));
          close();
          await ctx.refresh();
          ctx.reload();
        } catch (err) {
          btn.disabled = false;
          if (err.code === 'BALANCE') {
            toast(err.message, 'error');
            openTopup(ctx, 1000);
          } else toast(err.message, 'error');
        }
      });
    },
  });
}

async function declineOrder(ctx, requestId) {
  const ok = await confirmModal({
    title: 'Отказаться от заказа?', iconName: 'x', danger: true,
    text: 'Заказ исчезнет из вашей ленты, а ваша ставка будет отозвана. Пассажир не увидит отказ.',
    confirmText: 'Отказаться',
  });
  if (!ok) return;
  try {
    await api(`/city/requests/${requestId}/decline`, { method: 'POST' });
    toast('Заказ скрыт из вашей ленты', 'success');
    ctx.reload();
  } catch (e) { toast(e.message, 'error'); }
}

function startDriverPolling(root, ctx, seenList) {
  const seen = new Set(seenList);
  let pendingReload = false;
  const timer = setInterval(async () => {
    if (document.hidden) return;
    if (!root.querySelector('#driver-orders')) { clearInterval(timer); return; }
    if (pendingReload && !document.querySelector('.modal-overlay')) {
      pendingReload = false;
      clearInterval(timer);
      ctx.reload();
      return;
    }
    try {
      const fresh = await api('/city/requests');
      const newOrders = fresh.open.filter((r) => !seen.has(r.id));
      if (!newOrders.length) return;
      newOrders.forEach((r) => seen.add(r.id));
      const first = newOrders[0];
      showMapNotice(tr(`Новый заказ в ${kmLabel(first.distanceKm)}: ${first.from} → ${first.to} · ${money(first.offeredPrice)}`, `Жаңа тапсырыс ${kmLabel(first.distanceKm)}: ${first.from} → ${first.to} · ${money(first.offeredPrice)}`), 'success', 6000);
      if (document.querySelector('.modal-overlay')) pendingReload = true;
      else { clearInterval(timer); ctx.reload(); }
    } catch { /* polling should not break the page */ }
  }, 12000);
}

function bidModal(ctx, requestId, needVerify, blocked) {
  if (needVerify) return toast('Сначала пройдите верификацию', 'error');
  if (blocked) return toast('Пополните баланс комиссии — заказы не приходят', 'error');
  api('/city/requests').then(({ open }) => {
    const r = open.find((x) => x.id === requestId);
    if (!r) return toast('Заявка уже недоступна', 'error');
    const initialBid = Math.max(50, r.offeredPrice - 20);
    modal({
      title: 'Встречное предложение', subtitle: `${r.from} → ${r.to} · ${r.passengers || 1} пасс. · ${luggageLabel(r.luggage)} · ${kmLabel(r.distanceKm)}`,
      iconName: 'trending', size: 'narrow',
      body: `
        <div class="row" style="margin-bottom:16px">
          ${avatar(r.passenger)}<div><b>${esc(r.passenger.name)}</b><div>${stars(r.passenger.rating || 0)}</div></div>
        </div>
        <div class="field">
          <label>Ваша встречная цена</label>
          <div class="row wrap" style="gap:7px;margin-bottom:9px">
            ${[5, 10, 15].map((p) => `<button type="button" class="btn btn-sm btn-soft" data-markup="${p}">+${p}% · ${money(r.offeredPrice * (1 + p / 100))}</button>`).join('')}
          </div>
          <input class="input" id="bid-price" type="number" min="50" step="10" value="${initialBid}" />
          <div class="hint" id="bid-net">Пассажир платит напрямую ${money(initialBid)} · комиссия админа ${ctx.settings.commissionCity}%: <b>${money(initialBid * ctx.settings.commissionCity / 100)}</b> с баланса</div>
          <div class="hint">Ваш баланс комиссии: <b>${money(ctx.me.balance)}</b> · проверка пройдена</div>
        </div>
        <div class="field">
          <label>Время подачи, мин</label>
          <input class="input" id="bid-eta" type="number" min="1" max="60" value="5" />
        </div>
        <div class="field">
          <label>Комментарий</label>
          <input class="input" id="bid-comment" placeholder="Например: белый Kia Rio, буду через 5 минут" />
        </div>
        <div class="notice yellow">${icon('wallet', 'sm')}<div>Встречное предложение не списывает деньги, но принять его сможет только водитель с положительным балансом. Комиссия удерживается после завершения поездки.</div></div>
        <div class="modal-foot" style="padding:20px 0 0">
          <button class="btn btn-ghost" data-modal-close>Отмена</button>
          <button class="btn btn-primary" id="bid-submit">${icon('send', 'sm')} Отправить ставку</button>
        </div>`,
      onMount(el, close) {
        const price = el.querySelector('#bid-price');
        el.querySelectorAll('[data-markup]').forEach((b) => b.addEventListener('click', () => {
          price.value = Math.round(r.offeredPrice * (1 + Number(b.dataset.markup) / 100));
          price.dispatchEvent(new Event('input'));
        }));
        price.addEventListener('input', () => {
          const commission = Math.max(0, Number(price.value) * ctx.settings.commissionCity / 100);
          el.querySelector('#bid-net').innerHTML = `Пассажир платит напрямую ${money(Number(price.value) || 0)} · комиссия ${ctx.settings.commissionCity}%: <b>${money(commission)}</b> с баланса`;
        });
        el.querySelector('#bid-submit').addEventListener('click', async () => {
          const btn = el.querySelector('#bid-submit');
          btn.disabled = true;
          try {
            await api(`/city/requests/${r.id}/bids`, {
              method: 'POST',
              body: { price: Number(price.value), etaMin: Number(el.querySelector('#bid-eta').value), comment: el.querySelector('#bid-comment').value },
            });
            toast('Встречное предложение отправлено пассажиру', 'success');
            close(); ctx.reload();
          } catch (e) { toast(e.message, 'error'); btn.disabled = false; }
        });
      },
    });
  }).catch((e) => toast(e.message, 'error'));
}

async function tripAction(ctx, path, message) {
  try {
    await api(path, { method: 'POST' });
    toast(message, 'success');
    await ctx.refresh();
    ctx.reload();
  } catch (e) { toast(e.message, 'error'); }
}
