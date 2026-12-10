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
  const payLabel = trip.paymentMethod === 'transfer' ? tr('переводом', 'аударыммен') : tr('наличными', 'қолма-қол');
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
function renderPassengerLegacy(root, ctx, data) {
  const active = data.active?.type === 'city' ? data.active : null;
  const mine = data.mine.filter((r) => r.passengerId === ctx.me.id);
  const history = mine.filter((r) => ['completed', 'cancelled'].includes(r.status));

  root.innerHTML = `
    <div class="mode-hero">
      <div class="mode-banner">
        <div class="mode-icon">${icon('city', 'lg')}</div>
        <h2>Городские поездки с торгами</h2>
        <p>Назовите свою цену — водители рядом сделают ставки. Выберите лучшее предложение и оплатите поездку водителю напрямую.</p>
        <div class="row wrap" style="margin-top:18px;gap:8px">
          <button class="btn btn-primary" data-new>${icon('plus', 'sm')} Новая заявка</button>
          <span class="pill">${icon('users', 'sm')} ${data.open.length + mine.filter((r) => r.status === 'open').length} активных заявок</span>
          <span class="pill yellow">${icon('percent', 'sm')} комиссия ${data.settings.commissionCity}% платит водитель</span>
        </div>
      </div>
      <div class="quick-card">
        <div class="row between" style="margin-bottom:6px"><b style="font-size:13px">Как это работает</b><span class="pill">3 шага</span></div>
        <div class="quick-row"><div class="q-ic">${icon('map-pin', 'sm')}</div><div><b>Маршрут и цена</b><span>Укажите адреса и предложите сумму</span></div></div>
        <div class="quick-row"><div class="q-ic">${icon('users', 'sm')}</div><div><b>Ставки водителей</b><span>Сравните цену, ETA и рейтинг</span></div></div>
        <div class="quick-row"><div class="q-ic">${icon('wallet', 'sm')}</div><div><b>Оплата напрямую</b><span>Наличные или перевод водителю</span></div></div>
      </div>
    </div>

    ${cityMapShell({ drivers: data.map?.drivers?.length || 0, routes: data.map?.requests?.length || 0, active: !!active })}

    ${active ? `<div class="section-title"><h3>${icon('car', 'sm')} Текущая поездка</h3></div>${cityActiveCard(ctx, active)}` : ''}

    <div class="section">
      <div class="section-title">
        <h3>${icon('clock', 'sm')} Мои заявки</h3>
        <button class="btn btn-sm btn-ghost" data-refresh>${icon('refresh', 'sm')} Обновить</button>
      </div>
      ${mine.length ? `<div class="list">${mine.map((r) => passengerRequestRow(ctx, r)).join('')}</div>`
        : empty('city', 'Пока нет заявок', 'Создайте первую городскую заявку — водители поблизости увидят её и предложат цену.')}
    </div>

    <div class="section">
      <div class="section-title"><h3>${icon('history', 'sm')} История</h3></div>
      ${history.length ? `<div class="list">${history.map((r) => passengerHistoryRow(ctx, r)).join('')}</div>` : empty('history', 'История пуста', 'Завершённые поездки появятся здесь.')}
    </div>`;

  bind(root, '[data-topup]', 'click', () => openTopup(ctx, 1000));
  bind(root, '[data-driver-profile]', 'click', (e) => { location.hash = `#/driver/${e.currentTarget.dataset.driverProfile}`; });
  bind(root, '[data-new]', 'click', () => newRequestModal(ctx));
  bind(root, '[data-refresh]', 'click', () => ctx.reload());
  bind(root, '[data-chat]', 'click', (e) => { location.hash = `#/chats/${e.currentTarget.dataset.chat}`; });
  bind(root, '[data-call]', 'click', () => startCall(ctx, active?.peer, active ? { type: 'city', id: active.id } : null));
  bind(root, '[data-sos]', 'click', () => openSos(ctx, active ? `${active.from} → ${active.to}` : '', active ? { type: 'city', id: active.id } : null));
  bind(root, '[data-start]', 'click', () => tripAction(ctx, `/city/requests/${active.id}/start`, 'Поездка началась'));
  bind(root, '[data-complete]', 'click', () => completeCity(ctx, active));
  bind(root, '[data-cancel]', 'click', () => cancelCity(ctx, active));
  bind(root, '[data-bids]', 'click', (e) => bidsModal(ctx, e.currentTarget.dataset.bids));
  bind(root, '[data-review]', 'click', (e) => {
    const { reviewTo, reviewName, reviewTrip } = e.currentTarget.dataset;
    openReview(ctx, { toId: reviewTo, name: reviewName, tripRef: { type: 'city', id: reviewTrip } });
  });
  mountCityMap(root, data.map || {}, {
    onRequest(r) {
      if (r.passengerId === ctx.me.id && r.status === 'open') bidsModal(ctx, r.id);
    },
  });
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
  const drivers = data.map?.drivers?.length || 0;
  const sheetOpen = sessionStorage.getItem('koktaxi_sheet') === 'open';
  const geo = { lat: 43.2389, lng: 76.8897, label: tr('Моё местоположение', 'Менің орным') };
  let dropPoint = null;
  let pickMode = null;

  root.innerHTML = `
    <div class="city-map-screen" id="city-map-screen">
      <div id="city-map" class="map-full"></div>
      ${mapTopBar(ctx)}
      <div class="map-notice-host" id="map-notice"></div>
      <button class="map-locate" data-locate aria-label="${tr('Моё местоположение', 'Менің орным')}">${icon('map-pin')}</button>
      <div class="map-sheet ${sheetOpen ? 'open' : ''}" id="city-sheet">
        <button class="sheet-grip" data-sheet-toggle aria-label="${tr('Открыть панель', 'Панельді ашу')}"><span></span></button>
        <button class="sheet-peek" data-sheet-toggle>
          <div>
            <small>${tr('Городские поездки', 'Қалалық сапарлар')}</small>
            <b>${active ? tr('Поездка в пути', 'Сапар жолда') : tr('Куда едем?', 'Қайда барамыз?')}</b>
            <span>${active ? `${esc(active.from)} → ${esc(active.to)}` : tr('Свайп вверх · маршрут и цена', 'Жоғары сырғыту · маршрут және баға')}</span>
          </div>
          <span class="peek-badge">${active ? money(active.price) : tr('от 1 000 ₸', '1 000 ₸-ден')}</span>
        </button>
        <div class="sheet-body">
          ${active ? cityActiveCard(ctx, active) : ''}
          <div class="sheet-head">
            <div><h3>${tr('Новая заявка', 'Жаңа сұраныс')}</h3><p>${tr('Водители рядом предложат свою цену', 'Жақын жүргізушілер өз бағасын ұсынады')}</p></div>
            <span class="pill yellow">${drivers} ${tr('машин рядом', 'көлік жақын')}</span>
          </div>
          <div class="route-inputs">
            <div class="route-line"><span class="route-dot pickup"></span><span class="route-line-bar"></span><span class="route-dot drop"></span></div>
            <div class="route-fields">
              <div class="route-field">
                <input class="input" id="req-from" value="${tr('Моё местоположение', 'Менің орным')}" placeholder="${tr('Откуда', 'Қайдан')}" autocomplete="off" />
                <button type="button" data-pick="from" title="${tr('Выбрать на карте', 'Картадан таңдау')}">${icon('map-pin', 'sm')}</button>
              </div>
              <div class="route-field">
                <input class="input" id="req-to" placeholder="${tr('Куда', 'Қайда')}" autocomplete="off" />
                <button type="button" data-pick="to" title="${tr('Выбрать на карте', 'Картадан таңдау')}">${icon('map-pin', 'sm')}</button>
              </div>
            </div>
            <button type="button" class="route-swap" data-swap title="${tr('Поменять местами', 'Орындарын ауыстыру')}">${icon('refresh', 'sm')}</button>
          </div>
          <div class="pass-price-row">
            <div class="pass-block">
              <label>${tr('Пассажиры', 'Жолаушылар')}</label>
              <div class="big-stepper"><button type="button" data-pass="-1">−</button><b id="req-passengers-value">1</b><button type="button" data-pass="1">+</button></div>
              <input type="hidden" id="req-passengers" value="1" />
            </div>
            <div class="price-block">
              <label>${tr('Ваша цена', 'Сіздің бағаңыз')}</label>
              <div class="price-big"><input id="req-price" inputmode="numeric" value="1500" /><span>₸</span></div>
            </div>
          </div>
          <div class="price-chips">
            ${[1000, 1500, 2000, 2500].map((p, i) => `<button type="button" class="${i === 1 ? 'active' : ''}" data-price="${p}">${p.toLocaleString('ru-RU')} ₸</button>`).join('')}
          </div>
          <label class="check-row">
            <input type="checkbox" id="req-luggage" />
            <span class="checkbox">${icon('check', 'sm')}</span>
            <div><b>${tr('Есть багаж', 'Жүк бар')}</b><small>${tr('Сумка или чемодан в багажнике', 'Сөмке немесе шабадан')}</small></div>
          </label>
          <div class="field" style="margin-top:14px">
            <label>${tr('Оплата водителю', 'Жүргізушіге төлем')}</label>
            <div class="segmented wide" id="req-pay">
              <button type="button" class="active" data-pay="cash">${icon('wallet', 'sm')} ${tr('Наличные', 'Қолма-қол')}</button>
              <button type="button" data-pay="transfer">${icon('credit-card', 'sm')} ${tr('Перевод', 'Аударым')}</button>
            </div>
          </div>
          <div class="field">
            <label>${tr('Комментарий для водителя', 'Жүргізушіге түсініктеме')}</label>
            <textarea class="input" id="req-comment" placeholder="${tr('Подъезд, ориентир, багаж, детское кресло…', 'Кіреберіс, бағдар, жүк, балалар креслосы…')}"></textarea>
          </div>
          <div class="notice yellow">${icon('wallet', 'sm')}<div>${tr('Оплата только водителю: наличными или переводом. Приложение деньги не принимает.', 'Төлем тек жүргізушіге: қолма-қол немесе аударым. Қосымша ақша қабылдамайды.')}</div></div>
          <button class="btn btn-primary btn-lg btn-block sheet-submit" id="req-submit">${icon('send', 'sm')} ${tr('Опубликовать заявку', 'Сұранысты жариялау')}</button>
          <div class="sheet-safe">${icon('shield', 'sm')} ${tr('Геопоиск по вашему местоположению · радиус', 'Геоіздеу орныңыз бойынша · радиус')} ${data.radiusKm || data.settings.cityRadiusKm} ${tr('км', 'км')}</div>
        </div>
      </div>
    </div>`;

  bindMapChrome(root, ctx);
  const screen = root.querySelector('#city-map-screen');
  const sheet = root.querySelector('#city-sheet');
  const setSheet = (open) => {
    sheet.classList.toggle('open', open);
    sessionStorage.setItem('koktaxi_sheet', open ? 'open' : 'closed');
  };
  bind(root, '[data-sheet-toggle]', 'click', () => setSheet(!sheet.classList.contains('open')));
  let touchY = 0;
  sheet.addEventListener('touchstart', (e) => { touchY = e.touches[0].clientY; }, { passive: true });
  sheet.addEventListener('touchend', (e) => {
    const dy = e.changedTouches[0].clientY - touchY;
    if (dy < -35) setSheet(true);
    else if (dy > 35) setSheet(false);
  }, { passive: true });

  const passInput = root.querySelector('#req-passengers');
  const passValue = root.querySelector('#req-passengers-value');
  bind(root, '[data-pass]', 'click', (e) => {
    const next = Math.min(4, Math.max(1, Number(passInput.value) + Number(e.currentTarget.dataset.pass)));
    passInput.value = next; passValue.textContent = next;
  });
  const priceInput = root.querySelector('#req-price');
  bind(root, '[data-price]', 'click', (e) => {
    priceInput.value = e.currentTarget.dataset.price;
    root.querySelectorAll('[data-price]').forEach((b) => b.classList.remove('active'));
    e.currentTarget.classList.add('active');
  });
  root.querySelector('#req-pay').querySelectorAll('[data-pay]').forEach((b) => b.addEventListener('click', () => {
    root.querySelectorAll('#req-pay [data-pay]').forEach((x) => x.classList.remove('active'));
    b.classList.add('active');
  }));
  root.querySelector('[data-swap]').addEventListener('click', () => {
    const a = root.querySelector('#req-from');
    const b = root.querySelector('#req-to');
    const tmp = a.value; a.value = b.value; b.value = tmp;
  });
  root.querySelector('[data-locate]').addEventListener('click', () => {
    locate();
    showMapNotice(tr('Определяем ваше местоположение…', 'Орныңызды анықтаймыз…'), 'info', 2400);
  });

  const map = mountCityMap(root, data.map || {}, {
    onRequest(r) {
      if (r.passengerId === ctx.me.id && r.status === 'open') bidsModal(ctx, r.id);
    },
  });

  function locate() {
    if (!navigator.geolocation) return;
    navigator.geolocation.getCurrentPosition((pos) => {
      geo.lat = pos.coords.latitude; geo.lng = pos.coords.longitude;
      const input = root.querySelector('#req-from');
      if (input && (!input.value || input.value === 'Моё местоположение' || input.value === 'Менің орным')) input.value = geo.label;
      showMapNotice(tr('Точка подачи обновлена по геолокации', 'Келу нүктесі геолокация бойынша жаңартылды'), 'success', 3500);
    }, () => {}, { enableHighAccuracy: true, timeout: 6000 });
  }
  locate();

  bind(root, '[data-pick]', 'click', (e) => {
    pickMode = e.currentTarget.dataset.pick;
    setSheet(false);
    screen.classList.add('picking');
    showMapNotice(tr('Нажмите на карту, чтобы выбрать точку', 'Нүктені таңдау үшін картаға басыңыз'), 'info', 9000);
  });
  if (map) {
    map.on('click', (e) => {
      if (!pickMode) return;
      const { lat, lng } = e.latlng;
      const label = tr('Точка на карте', 'Картадағы нүкте');
      const input = root.querySelector(pickMode === 'from' ? '#req-from' : '#req-to');
      if (input) input.value = `${label} · ${lat.toFixed(4)}, ${lng.toFixed(4)}`;
      if (pickMode === 'from') { geo.lat = lat; geo.lng = lng; }
      else dropPoint = { lat, lng };
      if (window.L) window.L.circleMarker([lat, lng], { radius: 9, color: '#ffd60a', fillColor: '#ffd60a', fillOpacity: 1, weight: 3 }).addTo(map);
      pickMode = null;
      screen.classList.remove('picking');
      setSheet(true);
      showMapNotice(tr('Точка выбрана на карте', 'Нүкте картада таңдалды'), 'success', 2600);
    });
  }

  bind(root, '[data-chat]', 'click', (e) => { location.hash = `#/chats/${e.currentTarget.dataset.chat}`; });
  bind(root, '[data-call]', 'click', () => startCall(ctx, active?.peer, active ? { type: 'city', id: active.id } : null));
  bind(root, '[data-sos]', 'click', () => openSos(ctx, active ? `${active.from} → ${active.to}` : '', active ? { type: 'city', id: active.id } : null));
  bind(root, '[data-start]', 'click', () => tripAction(ctx, `/city/requests/${active.id}/start`, tr('Поездка началась', 'Сапар басталды')));
  bind(root, '[data-complete]', 'click', () => completeCity(ctx, active));
  bind(root, '[data-cancel]', 'click', () => cancelCity(ctx, active));
  bind(root, '[data-bids]', 'click', (e) => bidsModal(ctx, e.currentTarget.dataset.bids));
  bind(root, '[data-review]', 'click', (e) => {
    const { reviewTo, reviewName, reviewTrip } = e.currentTarget.dataset;
    openReview(ctx, { toId: reviewTo, name: reviewName, tripRef: { type: 'city', id: reviewTrip } });
  });

  root.querySelector('#req-submit').addEventListener('click', async () => {
    const btn = root.querySelector('#req-submit');
    const from = root.querySelector('#req-from').value.trim();
    const to = root.querySelector('#req-to').value.trim();
    const price = Number(priceInput.value);
    if (!from || !to) return showMapNotice(tr('Укажите откуда и куда', 'Қайдан және қайда екенін жазыңыз'), 'warning');
    if (!price || price < 100) return showMapNotice(tr('Укажите цену поездки', 'Сапар бағасын жазыңыз'), 'warning');
    btn.disabled = true;
    try {
      const res = await api('/city/requests', {
        method: 'POST',
        body: {
          from, to,
          comment: root.querySelector('#req-comment').value,
          offeredPrice: price,
          passengers: Number(passInput.value) || 1,
          luggage: root.querySelector('#req-luggage').checked ? 1 : 0,
          pickup: { lat: geo.lat, lng: geo.lng },
          pickupLabel: geo.label,
          drop: dropPoint,
          dropLabel: dropPoint ? tr('Точка на карте', 'Картадағы нүкте') : '',
          paymentMethod: root.querySelector('#req-pay .active')?.dataset.pay || 'cash',
        },
      });
      sessionStorage.setItem('koktaxi_notice', JSON.stringify({
        text: tr(`Заявка опубликована. ${res.broadcastTo} машин рядом получили её.`, `Сұраныс жарияланды. Жақын ${res.broadcastTo} көлік оны алды.`),
        type: 'success',
      }));
      sessionStorage.setItem('koktaxi_sheet', 'open');
      await ctx.refresh();
      ctx.reload();
    } catch (e) {
      showMapNotice(e.message, 'warning');
      btn.disabled = false;
    }
  });

  const pending = sessionStorage.getItem('koktaxi_notice');
  if (pending) {
    try {
      const n = JSON.parse(pending);
      setTimeout(() => showMapNotice(n.text, n.type, 5200), 650);
    } catch { /* ignore */ }
    sessionStorage.removeItem('koktaxi_notice');
  } else if (drivers) {
    setTimeout(() => showMapNotice(tr(`${drivers} машины рядом. Водители увидят вашу заявку.`, `Жақын жерде ${drivers} көлік. Жүргізушілер сұранысты көреді.`), 'info', 4800), 900);
  }
  applyI18n(root);
}


function passengerRequestRow(ctx, r) {
  const open = r.status === 'open';
  const min = r.bids.length ? Math.min(...r.bids.map((b) => b.price)) : null;
  return `<div class="list-item">
    <div class="q-ic" style="width:38px;height:38px;border-radius:11px;background:rgba(255,255,255,.05);display:grid;place-items:center;color:var(--yellow)">${icon(open ? 'clock' : 'car', 'sm')}</div>
    <div class="li-main">
      <b>${esc(r.from)} → ${esc(r.to)}</b>
      <span>${timeAgo(r.createdAt)} · ${r.passengers || 1} пасс. · ${luggageLabel(r.luggage)} · ${r.bids.length} ${r.bids.length === 1 ? 'предложение' : 'предложений'}${min ? ` · от ${money(min)}` : ''}</span>
    </div>
    <div class="row" style="gap:10px">
      ${badge(r.status)}
      <div class="li-right"><b>${money(r.offeredPrice)}</b><span class="tiny muted">ваша цена</span></div>
      ${open ? `<button class="btn btn-sm btn-primary" data-bids="${r.id}">Предложения ${r.bids.length ? `(${r.bids.length})` : ''}</button>` : ''}
    </div>
  </div>`;
}

function passengerHistoryRow(ctx, r) {
  return `<div class="list-item">
    <div class="li-main"><b>${esc(r.from)} → ${esc(r.to)}</b><span>${new Date(r.createdAt).toLocaleDateString('ru-RU', { day: 'numeric', month: 'long' })} · ${badge(r.status)}</span></div>
    <div class="li-right"><b>${money(r.agreedPrice ?? r.offeredPrice)}</b></div>
    ${r.status === 'completed' && r.driver ? `<button class="btn btn-sm btn-soft" data-review data-review-to="${r.driver.id}" data-review-name="${esc(r.driver.name)}" data-review-trip="${r.id}">${icon('star', 'sm')} Оценить</button>` : ''}
  </div>`;
}

function newRequestModal(ctx) {
  const prices = [300, 450, 600, 800];
  modal({
    title: 'Новая городская заявка', subtitle: 'Водители поблизости увидят её и предложат свою цену',
    iconName: 'city', size: 'wide',
    body: `
      <div class="field-row">
        <div class="field"><label>Откуда</label><div class="input-group">${icon('map-pin')}<input class="input" id="req-from" placeholder="ул. Баумана, 12" /></div></div>
        <div class="field"><label>Куда</label><div class="input-group">${icon('map-pin')}<input class="input" id="req-to" placeholder="Кок-Тобе" /></div></div>
      </div>
      <div class="field-row">
        <div class="field"><label>Пассажиров</label><input class="input" id="req-passengers" type="number" min="1" max="4" value="1" /></div>
        <div class="field"><label>Мест багажа</label><input class="input" id="req-luggage" type="number" min="0" max="6" value="0" /></div>
      </div>
      <div class="field">
        <label>Район подачи</label>
        <select class="input" id="req-area">
          <option value="55.7906,49.1221" data-label="Баумана">Центр · Баумана</option>
          <option value="55.7985,49.1055" data-label="Кремль">Кремль</option>
          <option value="55.6060,49.2780" data-label="Аэропорт">Аэропорт Алматы</option>
          <option value="55.8500,49.1800" data-label="Горки">Горки</option>
        </select>
        <div class="hint">Геопоиск: заказ увидят только водители в радиусе ${ctx.settings.cityRadiusKm || 5} км от точки подачи.</div>
      </div>
      <div class="field">
        <label>Комментарий для водителя</label>
        <textarea class="input" id="req-comment" placeholder="Подъезд, ориентир, багаж, детское кресло…"></textarea>
      </div>
      <div class="field">
        <label>Оплата водителю</label>
        <div class="segmented wide" id="req-pay">
          <button type="button" class="active" data-pay="cash">${icon('wallet', 'sm')} Наличные</button>
          <button type="button" data-pay="transfer">${icon('credit-card', 'sm')} Перевод</button>
        </div>
        <div class="hint">Приложение не принимает деньги. Вы платите водителю напрямую после поездки.</div>
      </div>
      <div class="field">
        <label>Ваша цена</label>
        <div class="row wrap" style="gap:7px;margin-bottom:9px">
          ${prices.map((p, i) => `<button type="button" class="btn btn-sm ${i === 1 ? 'btn-primary' : 'btn-soft'}" data-price="${p}">${p} ₸</button>`).join('')}
        </div>
        <input class="input" id="req-price" type="number" min="100" step="10" value="450" />
        <div class="hint">Водитель платит комиссию ${ctx.settings.commissionCity}% из своего баланса. Для вас поездка оплачивается напрямую.</div>
      </div>
      <div class="notice yellow">${icon('wallet', 'sm')}<div>Наличные или перевод — водителю после поездки. Никаких списаний с карты в приложении.</div></div>
      <div class="modal-foot" style="padding:20px 0 0">
        <button class="btn btn-ghost" data-modal-close>Отмена</button>
        <button class="btn btn-primary" id="req-submit">${icon('arrow-right', 'sm')} Опубликовать заявку</button>
      </div>`,
    onMount(el, close) {
      const priceInput = el.querySelector('#req-price');
      const payInput = el.querySelector('#req-pay');
      el.querySelectorAll('[data-price]').forEach((b) => b.addEventListener('click', () => {
        priceInput.value = b.dataset.price;
        el.querySelectorAll('[data-price]').forEach((x) => { x.classList.remove('btn-primary'); x.classList.add('btn-soft'); });
        b.classList.remove('btn-soft'); b.classList.add('btn-primary');
      }));
      payInput.querySelectorAll('[data-pay]').forEach((b) => b.addEventListener('click', () => {
        payInput.querySelectorAll('[data-pay]').forEach((x) => x.classList.remove('active'));
        b.classList.add('active');
      }));
      el.querySelector('#req-submit').addEventListener('click', async () => {
        const btn = el.querySelector('#req-submit');
        btn.disabled = true;
        try {
          await api('/city/requests', {
            method: 'POST',
            body: {
              from: el.querySelector('#req-from').value,
              to: el.querySelector('#req-to').value,
              comment: el.querySelector('#req-comment').value,
              offeredPrice: Number(priceInput.value),
              passengers: Number(el.querySelector('#req-passengers').value) || 1,
              luggage: Number(el.querySelector('#req-luggage').value) || 0,
              pickup: (() => {
                const [lat, lng] = el.querySelector('#req-area').value.split(',').map(Number);
                return { lat, lng };
              })(),
              pickupLabel: el.querySelector('#req-area').selectedOptions[0]?.dataset.label || '',
              paymentMethod: payInput.querySelector('.active')?.dataset.pay || 'cash',
            },
          });
          toast('Заявка опубликована. Ждём ставки водителей.', 'success');
          close(); ctx.reload();
        } catch (e) {
          toast(e.message, 'error');
          btn.disabled = false;
        }
      });
    },
  });
}

async function bidsModal(ctx, requestId) {
  let data;
  try { data = await api('/city/requests'); } catch (e) { return toast(e.message, 'error'); }
  const request = data.mine.find((r) => r.id === requestId);
  if (!request) return toast('Заявка не найдена', 'error');
  const sorted = [...request.bids].sort((a, b) => a.price - b.price);
  const m = modal({
    title: 'Предложения водителей', subtitle: `${request.from} → ${request.to} · ${request.passengers || 1} пасс. · ${luggageLabel(request.luggage)} · ваша цена ${money(request.offeredPrice)}`,
    size: 'wide', iconName: 'users',
    body: sorted.length ? `<div class="list">${sorted.map((b, i) => `
      <div class="bid-row ${i === 0 ? 'best' : ''}">
        ${avatar(b.driver, '')}
        <div class="grow">
          <div class="row" style="gap:7px"><b>${esc(b.driver.name)}</b>${b.driver.verified ? `<span class="pill green" style="height:20px;padding:0 7px">${icon('badge-check', 'sm')} проверен</span>` : ''}</div>
          <div class="row" style="gap:8px;margin-top:2px">${stars(b.driver.rating || 0)} <span class="muted tiny">${esc(b.driver.car?.model || '')} ${esc(b.driver.car?.plate || '')}</span></div>
          <div class="muted tiny" style="margin-top:5px">${esc(b.comment || 'Без комментария')} · подача ${b.etaMin} мин</div>
        </div>
        <div class="bid-price"><b>${money(b.price)}</b><span>${b.price <= request.offeredPrice ? 'в вашу цену' : 'выше на ' + money(b.price - request.offeredPrice)}</span></div>
        <button class="btn btn-sm btn-primary" data-accept="${b.id}">Выбрать</button>
      </div>`).join('')}</div>`
      : empty('users', 'Ставок пока нет', 'Водители рядом получат уведомление. Обычно первое предложение приходит за 1–2 минуты.'),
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
    toast('Поездка отменена. Оплата напрямую не потребовалась.', 'success');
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
