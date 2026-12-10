import { api } from '../api.js';
import {
  icon, money, esc, avatar, stars, badge, modal, toast, empty, spinnerBlock,
  dateLabel, bind, confirmModal,
} from '../ui.js';
import { openTopup, startCall, openSos, openReview } from '../actions.js';
import { tr } from '../i18n.js';

export default async function renderIntercity(root, ctx) {
  root.innerHTML = spinnerBlock('Загружаем межгородские рейсы…');
  let data;
  try {
    data = await api('/intercity/trips');
  } catch (e) {
    root.innerHTML = empty('sos', 'Не удалось загрузить рейсы', e.message);
    return;
  }
  if (ctx.me.role === 'driver') renderDriver(root, ctx, data);
  else renderPassenger(root, ctx, data);
}

const seatsTaken = (trip) => trip.passengers.flatMap((p) => p.seatNumbers || []);
const totalLuggage = (trip) => trip.passengers.reduce((a, p) => a + (p.luggage || 0), 0);
const plural = (n, one, few, many) => `${n} ${Number(n) === 1 ? one : Number(n) < 5 ? few : many}`;
const seatsText = (n) => plural(n, 'место', 'места', 'мест');
const passengersText = (n) => plural(n, 'пассажир', 'пассажира', 'пассажиров');

const MAP_W = 760;
const MAP_H = 300;
const MAP_PAD = 100;

function destPicker(destinations = [], selected = '') {
  return `<div class="dest-picker">
    <div class="dest-head">
      <div><b>${tr('Куда едем?', 'Қайда барамыз?')}</b><span>${tr('Выберите пункт назначения — покажем водителей на карте и в списке', 'Межелі жерді таңдаңыз — жүргізушілерді картада және тізімде көрсетеміз')}</span></div>
      <span class="pill blue">${icon('route', 'sm')} ${tr(`${destinations.length} направлений`, `${destinations.length} бағыт`)}</span>
    </div>
    <div class="dest-chips" id="dest-chips">
      <button class="dest-chip ${selected ? '' : 'active'}" data-dest="">${icon('map-pin', 'sm')} ${tr('Все направления', 'Барлық бағыттар')}</button>
      ${destinations.map((d) => `<button class="dest-chip ${selected === d.to ? 'active' : ''}" data-dest="${esc(d.to)}">
        ${icon('car', 'sm')} ${esc(d.to)}
        <small>${d.count} · ${tr('от', 'бастап')} ${money(d.minPrice)}</small>
      </button>`).join('')}
    </div>
  </div>`;
}

function mapPanel(trips) {
  const valid = trips.filter((t) => t.fromPoint && t.toPoint);
  if (!valid.length) {
    return `<div class="ic-map-wrap empty-map">
      <div class="empty" style="padding:34px"><div class="empty-ic">${icon('map-pin', 'lg')}</div><b>${tr('Водителей по направлению пока нет', 'Бұл бағытта әзірге жүргізуші жоқ')}</b><p>${tr('Выберите другое направление или измените дату.', 'Басқа бағытты таңдаңыз немесе күнді өзгертіңіз.')}</p></div>
    </div>`;
  }
  const points = valid.flatMap((t) => [t.fromPoint, t.toPoint, t.driverPoint || t.fromPoint]);
  let minLat = Math.min(...points.map((p) => p.lat));
  let maxLat = Math.max(...points.map((p) => p.lat));
  let minLng = Math.min(...points.map((p) => p.lng));
  let maxLng = Math.max(...points.map((p) => p.lng));
  if (maxLat - minLat < 0.35) { const mid = (maxLat + minLat) / 2; minLat = mid - 0.18; maxLat = mid + 0.18; }
  if (maxLng - minLng < 0.55) { const mid = (maxLng + minLng) / 2; minLng = mid - 0.28; maxLng = mid + 0.28; }
  const x = (lng) => MAP_PAD + ((lng - minLng) / (maxLng - minLng)) * (MAP_W - MAP_PAD * 2);
  const y = (lat) => MAP_PAD + ((maxLat - lat) / (maxLat - minLat)) * (MAP_H - MAP_PAD * 2);
  const labels = new Map();
  valid.forEach((t) => {
    labels.set(t.from, { name: t.from, point: t.fromPoint });
    labels.set(t.to, { name: t.to, point: t.toPoint });
  });
  const minPrice = Math.min(...valid.map((t) => t.pricePerSeat));
  return `<div class="ic-map-wrap">
    <div class="ic-map-head">
      <div><b>${icon('map-pin', 'sm')} ${tr('Водители на карте', 'Картадағы жүргізушілер')}</b><span>${tr(`${valid.length} ${valid.length === 1 ? 'экипаж' : 'экипажа'} · направление и цена`, `${valid.length} экипаж · бағыт және баға`)}</span></div>
      <span class="pill blue">${tr('от', 'бастап')} ${money(minPrice)}</span>
    </div>
    <div class="ic-map-canvas">
      <svg viewBox="0 0 ${MAP_W} ${MAP_H}" role="img" aria-label="${tr('Карта водителей', 'Жүргізушілер картасы')}">
        <defs>
          <pattern id="map-grid" width="36" height="36" patternUnits="userSpaceOnUse">
            <path d="M 36 0 L 0 0 0 36" fill="none" stroke="rgba(255,255,255,.035)" stroke-width="1" />
          </pattern>
          <radialGradient id="map-glow" cx="50%" cy="45%" r="60%">
            <stop offset="0%" stop-color="rgba(99,169,255,.18)" />
            <stop offset="100%" stop-color="rgba(99,169,255,0)" />
          </radialGradient>
        </defs>
        <rect width="${MAP_W}" height="${MAP_H}" fill="url(#map-grid)" />
        <ellipse cx="${MAP_W * 0.55}" cy="${MAP_H * 0.5}" rx="300" ry="150" fill="url(#map-glow)" />
        ${valid.map((t) => {
          const a = t.fromPoint; const b = t.toPoint;
          return `<line x1="${x(a.lng)}" y1="${y(a.lat)}" x2="${x(b.lng)}" y2="${y(b.lat)}" class="map-route" />`;
        }).join('')}
        ${[...labels.values()].map((c) => {
          const isOrigin = valid.some((t) => t.from === c.name);
          return `<g class="map-city" transform="translate(${x(c.point.lng)},${y(c.point.lat)})">
            <circle r="4.5"></circle><text x="${isOrigin ? 0 : 9}" y="${isOrigin ? 38 : 4.5}" ${isOrigin ? 'text-anchor="middle"' : ''}>${esc(c.name)}</text>
          </g>`;
        }).join('')}
        ${valid.map((t, i) => {
          const p = t.driverPoint || t.fromPoint;
          const jx = ((i % 2) - 0.5) * 68;
          const jy = -20 - Math.floor(i / 2) * 46;
          const cx = x(p.lng) + jx; const cy = y(p.lat) + jy;
          return `<g class="map-marker" data-map-trip="${t.id}" transform="translate(${cx},${cy})" role="button" tabindex="0">
            <circle class="map-marker-halo" r="18"></circle>
            <circle class="map-marker-dot" r="11"></circle>
            <text class="map-marker-icon" y="4" text-anchor="middle">${esc((t.driver.name || 'В').slice(0, 1))}</text>
            <text class="map-marker-price" y="-23" text-anchor="middle">${money(t.pricePerSeat)}</text>
          </g>`;
        }).join('')}
      </svg>
    </div>
    <div class="ic-map-legend">
      <span><i class="lg-driver"></i> ${tr('водитель', 'жүргізуші')}</span>
      <span><i class="lg-route"></i> ${tr('маршрут', 'маршрут')}</span>
      <span class="muted">${tr('Нажмите на машину, чтобы открыть рейс', 'Рейсті ашу үшін көлікті басыңыз')}</span>
    </div>
  </div>`;
}

function tripCard(ctx, trip) {
  const taken = seatsTaken(trip);
  const seatsLeft = trip.seatsTotal - trip.seatsTaken;
  return `<div class="ic-card" data-trip-card="${trip.id}">
    <div class="ic-top">
      <div>
        <div class="ic-route">${esc(trip.from)} ${icon('arrow-right')} ${esc(trip.to)}</div>
        <div class="ic-when" style="margin-top:8px">
          <span>${icon('calendar', 'sm')} ${dateLabel(trip.date)}</span>
          <span>${icon('clock', 'sm')} ${trip.time}</span>
          <span>${icon('users', 'sm')} ${tr(`${seatsLeft} из ${trip.seatsTotal} мест`, `${trip.seatsTotal} орынның ${seatsLeft} бос`)}</span>
        </div>
      </div>
      ${badge(trip.status)}
    </div>
    <div class="row" style="gap:10px">
      ${avatar(trip.driver, 'sm')}
      <div class="grow"><b class="link-name" style="font-size:12.5px" data-driver-profile="${trip.driver.id}">${esc(trip.driver.name)}</b><div class="row" style="gap:5px">${stars(trip.driver.rating || 0)} <span class="muted tiny">${esc(trip.driver.car?.model || '')}</span></div></div>
      <div class="seat-dots">${Array.from({ length: trip.seatsTotal }, (_, i) => `<i class="${taken.includes(i + 1) ? 'taken' : ''}"></i>`).join('')}</div>
    </div>
    <div class="row wrap" style="gap:6px">
      <span class="pill ${trip.luggageIncluded ? 'green' : 'outline'}">${icon('luggage', 'sm')} ${trip.luggageIncluded ? tr('багаж включён', 'жүк кіреді') : tr(`багаж ${money(trip.luggagePrice)}/шт`, `жүк ${money(trip.luggagePrice)}/дана`)}</span>
      ${trip.comment ? `<span class="pill">${esc(trip.comment)}</span>` : ''}
    </div>
    <div class="ic-bottom">
      <div class="price-tag"><b>${money(trip.pricePerSeat)}</b><span>${tr('за место', 'орынға')}</span></div>
      <button class="btn btn-sm btn-primary" data-book="${trip.id}" ${seatsLeft <= 0 ? 'disabled' : ''}>${icon('seat', 'sm')} ${tr('Забронировать', 'Брондау')}</button>
    </div>
  </div>`;
}

/* ============================== PASSENGER ============================== */
function renderPassenger(root, ctx, data) {
  const active = data.active?.type === 'intercity' ? data.active : null;
  const myBookings = data.mine.filter((t) => t.myBooking);
  const myOffers = data.mine.filter((t) => t.myOffer && !t.myBooking);
  const trips = data.trips.filter((t) => !t.myBooking);

  root.innerHTML = `

    <div class="mode-hero">
      <div class="mode-banner" style="background:linear-gradient(120deg,rgba(99,169,255,.14),rgba(99,169,255,.02) 55%),var(--panel);border-color:rgba(99,169,255,.22)">
        <div class="mode-icon" style="background:var(--blue);color:#08121f">${icon('route', 'lg')}</div>
        <h2>${tr('Межгород без торгов', 'Саудасыз қалааралық')}</h2>
        <p>${tr('Фиксированная цена за место. Выберите дату, места и багаж — оплата водителю напрямую, наличными или переводом.', 'Орынға белгіленген баға. Күнді, орындарды және жүкті таңдаңыз — төлем жүргізушіге тікелей, қолма-қол немесе аударыммен.')}</p>
        <div class="row wrap" style="margin-top:18px;gap:8px">
          <span class="pill blue">${icon('wallet', 'sm')} ${tr('оплата напрямую', 'тікелей төлем')}</span>
          <span class="pill">${icon('luggage', 'sm')} ${tr('багаж', 'жүк')}</span>
          <span class="pill">${icon('calendar', 'sm')} ${tr('выбор даты', 'күнді таңдау')}</span>
          <span class="pill">${icon('shield', 'sm')} ${tr('фиксированная цена', 'белгіленген баға')}</span>
        </div>
      </div>
      <div class="quick-card">
        <div class="row between" style="margin-bottom:6px"><b style="font-size:13px">${tr('Ближайший рейс', 'Ең жақын рейс')}</b>${data.trips[0] ? `<span class="pill blue">${dateLabel(data.trips[0].date)} · ${data.trips[0].time}</span>` : ''}</div>
        ${data.trips[0] ? `
          <div class="quick-row"><div class="q-ic">${icon('route', 'sm')}</div><div><b>${esc(data.trips[0].from)} → ${esc(data.trips[0].to)}</b><span>${esc(data.trips[0].driver.name)} · ${money(data.trips[0].pricePerSeat)} ${tr('за место', 'орынға')}</span></div></div>
          <div class="quick-row"><div class="q-ic">${icon('seat', 'sm')}</div><div><b>${tr(`${data.trips[0].seatsTotal - data.trips[0].seatsTaken} свободных мест`, `${data.trips[0].seatsTotal - data.trips[0].seatsTaken} бос орын`)}</b><span>${tr(`${data.trips[0].seatsTotal} всего · ${data.trips[0].passengers.length} пассажиров`, `барлығы ${data.trips[0].seatsTotal} · ${data.trips[0].passengers.length} жолаушы`)}</span></div></div>
          <div class="quick-row"><div class="q-ic">${icon('luggage', 'sm')}</div><div><b>${data.trips[0].luggageIncluded ? tr('Багаж включён', 'Жүк кіреді') : tr(`Багаж ${money(data.trips[0].luggagePrice)}`, `Жүк ${money(data.trips[0].luggagePrice)}`)}</b><span>${tr('уточните у водителя в чате', 'жүргізушіден чатта нақтылаңыз')}</span></div></div>`
        : '<div class="muted small" style="padding:20px 0">'+tr('Пока нет доступных рейсов', 'Әзірге қолжетімді рейс жоқ')+'</div>'}
      </div>
    </div>

    ${destPicker(data.destinations || [], '')}
    <div id="trips-map">${mapPanel(trips)}</div>

    ${active ? intercityActiveCard(ctx, active) : ''}

    <form class="search-bar" id="ic-search">
      <div class="field"><label>${tr('Откуда', 'Қайдан')}</label><div class="input-group">${icon('map-pin')}<input class="input" name="from" placeholder="Алматы" /></div></div>
      <div class="field"><label>${tr('Куда', 'Қайда')}</label><div class="input-group">${icon('map-pin')}<input class="input" name="to" placeholder="Астана" /></div></div>
      <div class="field"><label>${tr('Дата', 'Күні')}</label><div class="input-group">${icon('calendar')}<input class="input" name="date" type="date" min="${new Date().toISOString().slice(0, 10)}" /></div></div>
      <button class="btn btn-primary" type="submit">${icon('search', 'sm')} ${tr('Найти рейсы', 'Рейстерді табу')}</button>
    </form>

    <div class="section">
      <div class="section-title"><h3>${icon('route', 'sm')} ${tr('Доступные рейсы', 'Қолжетімді рейстер')}</h3><span class="muted small" id="trips-count">${tr(`${trips.length} рейсов`, `${trips.length} рейс`)}</span></div>
      <div class="trip-grid" id="trips-grid">
        ${trips.length ? trips.map((t) => tripCard(ctx, t)).join('') : empty('route', tr('Рейсы не найдены', 'Рейстер табылмады'), tr('Попробуйте изменить дату или направление. Новые рейсы появляются ежедневно.', 'Күнді немесе бағытты өзгертіп көріңіз. Жаңа рейстер күн сайын пайда болады.'))}
      </div>
    </div>

    <div class="section">
      <div class="section-title"><h3>${icon('history', 'sm')} ${tr('Мои бронирования', 'Менің брондарым')}</h3></div>
      ${myBookings.length ? `<div class="list">${myBookings.map((t) => myBookingRow(ctx, t)).join('')}</div>` : empty('seat', tr('Бронирований пока нет', 'Әзірге брон жоқ'), tr('Выберите рейс и забронируйте место — оно закрепится за вами.', 'Рейсті таңдап, орын брондаңыз — ол сізге бекітіледі.'))}
    </div>

    ${myOffers.length ? `<div class="section">
      <div class="section-title"><h3>${icon('send', 'sm')} ${tr('Мои предложения', 'Менің ұсыныстарым')}</h3><span class="pill yellow">${myOffers.length}</span></div>
      <div class="list">${myOffers.map((t) => myOfferRow(ctx, t)).join('')}</div>
    </div>` : ''}`;

  bind(root, '[data-topup]', 'click', () => openTopup(ctx, 1000));
  bind(root, '[data-driver-profile]', 'click', (e) => { location.hash = `#/driver/${e.currentTarget.dataset.driverProfile}`; });
  bind(root, '[data-chat]', 'click', (e) => { location.hash = `#/chats/${e.currentTarget.dataset.chat}`; });
  bind(root, '[data-call]', 'click', (e) => {
    const trip = data.mine.find((t) => t.id === e.currentTarget.dataset.trip);
    startCall(ctx, trip?.driver, trip ? { type: 'intercity', id: trip.id } : null);
  });
  bind(root, '[data-sos]', 'click', () => openSos(ctx, active ? `${active.from} → ${active.to}` : '', active ? { type: 'intercity', id: active.id } : null));
  bind(root, '[data-review]', 'click', (e) => {
    const { reviewTo, reviewName, reviewTrip } = e.currentTarget.dataset;
    openReview(ctx, { toId: reviewTo, name: reviewName, tripRef: { type: 'intercity', id: reviewTrip } });
  });

  let selectedDest = '';
  const bindCards = (list) => {
    const grid = root.querySelector('#trips-grid');
    bind(grid, '[data-book]', 'click', (e) => {
      const trip = list.find((t) => t.id === e.currentTarget.dataset.book);
      if (trip) bookingModal(ctx, trip);
    });
    root.querySelectorAll('[data-map-trip]').forEach((marker) => {
      const openCard = () => {
        const card = root.querySelector(`[data-trip-card="${marker.dataset.mapTrip}"]`);
        if (!card) return;
        card.scrollIntoView({ behavior: 'smooth', block: 'center' });
        card.classList.add('map-focus');
        setTimeout(() => card.classList.remove('map-focus'), 1800);
      };
      marker.addEventListener('click', openCard);
      marker.addEventListener('keydown', (ev) => { if (ev.key === 'Enter') openCard(); });
    });
  };
  const applyTrips = (list, dest = selectedDest) => {
    selectedDest = dest;
    root.querySelector('#trips-map').innerHTML = mapPanel(list);
    root.querySelector('#trips-grid').innerHTML = list.length
      ? list.map((t) => tripCard(ctx, t)).join('')
      : empty('route', tr('Рейсы не найдены', 'Рейстер табылмады'), tr('Попробуйте изменить дату или направление. Новые рейсы появляются ежедневно.', 'Күнді немесе бағытты өзгертіп көріңіз. Жаңа рейстер күн сайын пайда болады.'));
    root.querySelector('#trips-count').textContent = tr(`${list.length} рейсов`, `${list.length} рейс`);
    root.querySelectorAll('[data-dest]').forEach((b) => b.classList.toggle('active', (b.dataset.dest || '') === dest));
    bindCards(list);
  };
  const loadTrips = async (params = {}) => {
    const q = new URLSearchParams();
    ['from', 'to', 'date'].forEach((k) => { if (params[k]) q.set(k, params[k]); });
    const res = await api(`/intercity/trips?${q}`);
    const list = res.trips.filter((t) => !t.myBooking);
    applyTrips(list, params.to || '');
    return list;
  };
  bind(root, '[data-dest]', 'click', async (e) => {
    const chip = e.currentTarget;
    const dest = chip.dataset.dest || '';
    chip.disabled = true;
    try {
      await loadTrips({ to: dest });
    } catch (err) { toast(err.message, 'error'); }
    finally { chip.disabled = false; }
  });
  bindCards(trips);

  root.querySelector('#ic-search').addEventListener('submit', async (e) => {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    const btn = e.currentTarget.querySelector('button[type=submit]');
    btn.disabled = true;
    try {
      await loadTrips({ from: fd.get('from'), to: fd.get('to'), date: fd.get('date') });
    } catch (err) { toast(err.message, 'error'); }
    btn.disabled = false;
  });
}

function myBookingRow(ctx, trip) {
  const booking = trip.myBooking;
  const chatId = trip.chatIds?.[ctx.me.id];
  return `<div class="list-item">
    <div class="li-main">
      <b>${esc(trip.from)} → ${esc(trip.to)}</b>
      <span>${dateLabel(trip.date)} · ${trip.time} · места ${booking.seatNumbers.join(', ')} · ${booking.luggage ? `багаж ${booking.luggage} шт` : 'без багажа'}</span>
    </div>
    ${badge(trip.status)}
    <div class="li-right"><b>${money(booking.paid)}</b><span class="tiny muted">${booking.paymentMethod === 'transfer' ? 'перевод' : 'наличные'}</span></div>
    <div class="row" style="gap:6px">
      ${chatId ? `<button class="btn btn-sm btn-soft" data-chat="${chatId}" title="Чат">${icon('chat', 'sm')}</button>` : ''}
      <button class="btn btn-sm btn-soft" data-call data-trip="${trip.id}" title="Позвонить">${icon('phone', 'sm')}</button>
      ${trip.status === 'completed' ? `<button class="btn btn-sm btn-soft" data-review data-review-to="${trip.driver.id}" data-review-name="${esc(trip.driver.name)}" data-review-trip="${trip.id}">${icon('star', 'sm')} Оценить</button>` : ''}
    </div>
  </div>`;
}

function myOfferRow(ctx, trip) {
  const offer = trip.myOffer;
  return `<div class="list-item">
    <div class="li-main">
      <b>${esc(trip.from)} → ${esc(trip.to)}</b>
      <span>${dateLabel(trip.date)} · ${trip.time} · ${seatsText(offer.seats)} · багаж ${offer.luggage} · ожидает ответа водителя</span>
    </div>
    <span class="pill yellow">${icon('send', 'sm')} ваша цена</span>
    <div class="li-right"><b>${money(offer.pricePerSeat)}</b><span class="tiny muted">за место</span></div>
    <div class="li-right"><b>${money(offer.total)}</b><span class="tiny muted">итого</span></div>
  </div>`;
}

function intercityActiveCard(ctx, active) {
  return `<div class="trip-card live" style="margin-bottom:18px">
    <div class="trip-head">
      <div class="row"><span class="pill yellow">${icon('route', 'sm')} Межгород в пути</span>${badge(active.status)}</div>
      <div class="price-tag" style="text-align:right"><b>${money(active.price)}</b><span>за место</span></div>
    </div>
    <div class="trip-route"><div class="route-dots"><i></i><span></span><i></i></div>
      <div class="route-text grow"><b>${esc(active.from)} → ${esc(active.to)}</b><span>${dateLabel(active.date)} · ${active.time}</span></div>
    </div>
    <div class="trip-foot">
      <div class="driver-line">${avatar(active.peer)}<div><b class="${active.role === 'passenger' ? 'link-name' : ''}" ${active.role === 'passenger' ? `data-driver-profile="${active.peer?.id}"` : ''}>${esc(active.peer?.name || '')}</b><span>${active.role === 'driver' ? 'водитель' : 'пассажир'}</span></div></div>
      <div class="trip-actions">
        ${active.role === 'driver' ? `<button class="btn btn-sm btn-success" data-complete-trip="${active.id}">${icon('check', 'sm')} Завершить</button>` : ''}
        ${active.chatId ? `<button class="btn btn-sm btn-soft" data-chat="${active.chatId}">${icon('chat', 'sm')} Чат</button>` : ''}
        <button class="btn btn-sm btn-soft" data-call data-trip="${active.id}">${icon('phone', 'sm')} Позвонить</button>
        <button class="btn btn-sm btn-ghost" data-sos>${icon('sos', 'sm')} SOS</button>
      </div>
    </div>
  </div>`;
}

function bookingModal(ctx, trip) {
  const taken = [...new Set([...seatsTaken(trip), ...(trip.reservedSeats || [])])];
  let selected = [];
  let luggage = 0;
  let offerPrice = trip.pricePerSeat;
  const minFare = ctx.settings.intercityMinPricePerSeat || 300;
  const free = trip.seatsLeft ?? (trip.seatsTotal - trip.seatsTaken);
  const maxSeats = Math.min(free, 4);
  const calc = () => offerPrice * selected.length + (trip.luggageIncluded ? 0 : trip.luggagePrice * luggage);
  const m = modal({
    title: `Бронирование · ${trip.from} → ${trip.to}`, subtitle: `${dateLabel(trip.date)} в ${trip.time} · ${esc(trip.driver.name)}`,
    size: 'wide', iconName: 'seat',
    body: `
      <div class="grid-2" style="gap:18px">
        <div>
          <div class="row between" style="margin-bottom:6px"><label class="small muted">Выберите места</label><span class="pill">свободно ${free}</span></div>
          <div class="seat-grid">
            ${Array.from({ length: trip.seatsTotal }, (_, i) => {
              const n = i + 1;
              const isTaken = taken.includes(n);
              return `<button type="button" class="seat ${isTaken ? 'taken' : 'free'}" ${isTaken ? 'disabled' : ''} data-seat="${n}">
                ${icon('seat', 'sm')}<small>${n}</small></button>`;
            }).join('')}
          </div>
          <div class="legend"><span><i class="free"></i>свободно</span><span><i class="sel"></i>выбрано</span><span><i class="taken"></i>занято</span></div>
          <div class="field" style="margin-top:14px">
            <label>Багаж</label>
            <div class="row between">
              <span class="small muted">${trip.luggageIncluded ? 'Включён в стоимость' : `${money(trip.luggagePrice)} за место багажа`}</span>
              <div class="row" style="gap:8px">
                <button type="button" class="btn btn-sm btn-soft" data-lug="-1">−</button>
                <b id="lug-val">0</b>
                <button type="button" class="btn btn-sm btn-soft" data-lug="1">+</button>
              </div>
            </div>
          </div>
        </div>
        <div class="stack">
          <div class="field">
            <label>Ваша цена за место</label>
            <input class="input" id="book-price" type="number" min="${minFare}" step="50" value="${trip.pricePerSeat}" />
            <div class="hint" id="price-hint">Тариф админа — минимум ${money(minFare)} за место.</div>
          </div>
          <div class="field">
            <label>Оплата водителю</label>
            <div class="segmented wide" id="book-pay">
              <button type="button" class="active" data-pay="cash">${icon('wallet', 'sm')} Наличные</button>
              <button type="button" data-pay="transfer">${icon('credit-card', 'sm')} Перевод</button>
            </div>
          </div>
          <div class="summary-box">
            <div class="summary-row"><span>Места</span><b id="sum-seats">не выбраны</b></div>
            <div class="summary-row"><span>Цена водителя</span><b>${money(trip.pricePerSeat)}</b></div>
            <div class="summary-row"><span>Ваша цена</span><b id="sum-price">${money(trip.pricePerSeat)}</b></div>
            <div class="summary-row"><span>Багаж</span><b id="sum-lug">${trip.luggageIncluded ? 'включён' : money(0)}</b></div>
            <div class="summary-row total"><span>Итого</span><b id="sum-total">${money(0)}</b></div>
          </div>
          <div class="notice yellow" id="book-note">${icon('wallet', 'sm')}<div>Оплата напрямую водителю после поездки. Приложение деньги не принимает.</div></div>
          <div class="row" style="gap:8px">${avatar(trip.driver, 'sm')}<div><b class="small">${esc(trip.driver.name)}</b><div class="tiny muted">${esc(trip.driver.car?.model || '')} · ${esc(trip.driver.car?.plate || '')}</div></div><div style="margin-left:auto">${stars(trip.driver.rating || 0)}</div></div>
        </div>
      </div>
      <div class="modal-foot" style="padding:20px 0 0">
        <button class="btn btn-ghost" data-modal-close>Отмена</button>
        <button class="btn btn-primary" id="book-submit" disabled>${icon('check', 'sm')} Забронировать место</button>
      </div>`,
    onMount(el, close) {
      const seatEls = [...el.querySelectorAll('[data-seat]')];
      const priceInput = el.querySelector('#book-price');
      const payInput = el.querySelector('#book-pay');
      payInput.querySelectorAll('[data-pay]').forEach((b) => b.addEventListener('click', () => {
        payInput.querySelectorAll('[data-pay]').forEach((x) => x.classList.remove('active'));
        b.classList.add('active');
      }));
      const paint = () => {
        seatEls.forEach((s) => {
          const n = Number(s.dataset.seat);
          s.classList.toggle('selected', selected.includes(n));
        });
        offerPrice = Number(priceInput.value) || 0;
        const below = offerPrice < trip.pricePerSeat;
        const invalid = offerPrice < minFare;
        const total = calc();
        el.querySelector('#sum-seats').textContent = selected.length ? `${selected.length} · №${selected.join(', ')}` : 'не выбраны';
        el.querySelector('#sum-price').textContent = money(offerPrice);
        el.querySelector('#sum-lug').textContent = trip.luggageIncluded ? 'включён' : money(trip.luggagePrice * luggage);
        el.querySelector('#sum-total').textContent = money(total);
        el.querySelector('#lug-val').textContent = luggage;
        const hint = el.querySelector('#price-hint');
        hint.classList.toggle('red', invalid);
        hint.innerHTML = invalid
          ? `Ниже тарифа админа. Минимум — <b>${money(minFare)}</b> за место.`
          : below
            ? `Ниже цены водителя на <b>${money(trip.pricePerSeat - offerPrice)}</b>. Водитель получит предложение и подтвердит его. Мин. тариф админа — ${money(minFare)}.`
            : `Цена водителя. Бронирование подтвердится сразу.`;
        const submit = el.querySelector('#book-submit');
        submit.disabled = selected.length === 0 || invalid;
        submit.innerHTML = below ? `${icon('send', 'sm')} Отправить предложение` : `${icon('check', 'sm')} Забронировать место`;
        el.querySelector('#book-note').innerHTML = `${icon('wallet', 'sm')}<div>${invalid ? 'Укажите цену не ниже тарифа админа.' : below ? 'Водитель подтвердит цену, оплата — напрямую после поездки.' : `Оплата водителю напрямую: ${money(total)}.`} Приложение деньги не принимает.</div>`;
      };
      seatEls.forEach((s) => s.addEventListener('click', () => {
        const n = Number(s.dataset.seat);
        if (selected.includes(n)) selected = selected.filter((x) => x !== n);
        else {
          if (selected.length >= maxSeats) return toast(`Можно выбрать не более ${maxSeats} мест`, 'error');
          selected.push(n);
        }
        paint();
      }));
      el.querySelectorAll('[data-lug]').forEach((b) => b.addEventListener('click', () => {
        luggage = Math.max(0, Math.min(4, luggage + Number(b.dataset.lug)));
        paint();
      }));
      priceInput.addEventListener('input', paint);
      el.querySelector('#book-submit').addEventListener('click', async () => {
        const btn = el.querySelector('#book-submit');
        btn.disabled = true;
        try {
          const res = await api(`/intercity/trips/${trip.id}/book`, {
            method: 'POST',
            body: { seats: selected.length, seatNumbers: selected, luggage, pricePerSeat: offerPrice, paymentMethod: payInput.querySelector('.active')?.dataset.pay || 'cash' },
          });
          if (res.pending) {
            toast(`Предложение ${money(offerPrice)}/место отправлено. Водитель получит уведомление.`, 'success');
          } else {
            toast(`Места ${selected.join(', ')} забронированы. Оплата водителю напрямую: ${money(calc())}.`, 'success');
          }
          close();
          await ctx.refresh();
          ctx.reload();
        } catch (e) {
          toast(e.message, 'error');
          btn.disabled = false;
        }
      });
      paint();
    },
  });
  return m;
}

/* ============================== DRIVER ============================== */
function renderDriver(root, ctx, data) {
  const needVerify = !ctx.me.verified;
  const blocked = ctx.me.balance <= 0;
  const active = data.active?.type === 'intercity' ? data.active : null;
  const myTrips = data.mine.filter((t) => t.driverId === ctx.me.id);
  const scheduled = myTrips.filter((t) => t.status === 'scheduled');

  root.innerHTML = `
    ${needVerify ? `<div class="gate" style="border-color:rgba(255,214,10,.3);background:linear-gradient(90deg,rgba(255,214,10,.12),transparent)">
      <div class="gate-icon" style="background:var(--yellow-soft);color:var(--yellow)">${icon('camera', 'lg')}</div>
      <div><b>Верификация обязательна</b><p>Пройдите проверку через камеру, чтобы публиковать межгородские рейсы.</p></div>
      <a class="btn btn-primary btn-sm" href="#/verification">${icon('arrow-right', 'sm')} Пройти</a>
    </div>` : ''}
    ${blocked ? `<div class="gate">
      <div class="gate-icon">${icon('ban', 'lg')}</div>
      <div><b>Баланс комиссии 0 ₸ — рейсы не публикуются</b><p>Пополните баланс, чтобы создавать новые межгородские рейсы.</p></div>
      <button class="btn btn-primary btn-sm" data-topup>${icon('plus', 'sm')} Пополнить</button>
    </div>` : ''}

    <div class="mode-hero">
      <div class="mode-banner" style="background:linear-gradient(120deg,rgba(99,169,255,.14),rgba(99,169,255,.02) 55%),var(--panel);border-color:rgba(99,169,255,.22)">
        <div class="mode-icon" style="background:var(--blue);color:#08121f">${icon('route', 'lg')}</div>
        <h2>Межгородские рейсы</h2>
        <p>Публикуйте рейс с фиксированной ценой за место. Управляйте местами, багажом и пассажирами, отправляйтесь и подтвердите прибытие.</p>
        <div class="row wrap" style="margin-top:18px;gap:8px">
          <button class="btn btn-primary" data-create ${needVerify || blocked ? 'disabled' : ''}>${icon('plus', 'sm')} Создать рейс</button>
          <span class="pill">${icon('calendar', 'sm')} ${scheduled.length} запланировано</span>
          <span class="pill green">${icon('percent', 'sm')} комиссия ${data.settings.commissionIntercity}%</span>
        </div>
      </div>
      <div class="quick-card">
        <div class="row between" style="margin-bottom:6px"><b style="font-size:13px">Ваш профиль</b>${stars(ctx.me.rating || 0)}</div>
        <div class="quick-row"><div class="q-ic">${icon('wallet', 'sm')}</div><div><b>${money(ctx.me.balance)}</b><span>баланс комиссии · списание после прибытия</span></div></div>
        <div class="quick-row"><div class="q-ic">${icon('car', 'sm')}</div><div><b>${esc(ctx.me.car?.model || 'Авто не указано')}</b><span>${esc(ctx.me.car?.plate || '')}</span></div></div>
        <div class="quick-row"><div class="q-ic">${icon('users', 'sm')}</div><div><b>${passengersText(myTrips.reduce((a, t) => a + t.passengers.length, 0))}</b><span>во всех рейсах</span></div></div>
      </div>
    </div>

    ${active ? intercityActiveCard(ctx, active) : ''}

    <div class="section">
      <div class="section-title"><h3>${icon('route', 'sm')} Мои рейсы</h3><button class="btn btn-sm btn-ghost" data-refresh>${icon('refresh', 'sm')} Обновить</button></div>
      ${myTrips.length ? `<div class="stack">${myTrips.map((t) => driverTripCard(ctx, t)).join('')}</div>`
        : empty('route', 'Рейсов пока нет', 'Создайте первый межгородской рейс: маршрут, дата, цена за место и количество мест.')}
    </div>`;

  bind(root, '[data-topup]', 'click', () => openTopup(ctx, 1000));
  bind(root, '[data-create]', 'click', () => createTripModal(ctx, needVerify, blocked));
  bind(root, '[data-refresh]', 'click', () => ctx.reload());
  bind(root, '[data-depart]', 'click', (e) => departModal(ctx, myTrips.find((t) => t.id === e.currentTarget.dataset.depart)));
  bind(root, '[data-complete-trip]', 'click', (e) => completeTrip(ctx, myTrips.find((t) => t.id === e.currentTarget.dataset.completeTrip)));
  bind(root, '[data-cancel-trip]', 'click', (e) => cancelTrip(ctx, myTrips.find((t) => t.id === e.currentTarget.dataset.cancelTrip)));
  bind(root, '[data-offer-accept]', 'click', (e) => acceptOffer(ctx, e.currentTarget.dataset.offerTrip, e.currentTarget.dataset.offerAccept, e.currentTarget));
  bind(root, '[data-offer-decline]', 'click', (e) => declineOffer(ctx, e.currentTarget.dataset.offerTrip, e.currentTarget.dataset.offerDecline));
  bind(root, '[data-chat]', 'click', (e) => { location.hash = `#/chats/${e.currentTarget.dataset.chat}`; });
  bind(root, '[data-call]', 'click', (e) => {
    const trip = myTrips.find((t) => t.id === e.currentTarget.dataset.trip);
    const passenger = trip?.passengers.find((p) => p.userId === e.currentTarget.dataset.peer);
    startCall(ctx, passenger?.user, trip ? { type: 'intercity', id: trip.id } : null);
  });
  bind(root, '[data-sos]', 'click', () => openSos(ctx, active ? `${active.from} → ${active.to}` : '', active ? { type: 'intercity', id: active.id } : null));
  bind(root, '[data-review]', 'click', (e) => {
    const { reviewTo, reviewName, reviewTrip } = e.currentTarget.dataset;
    openReview(ctx, { toId: reviewTo, name: reviewName, tripRef: { type: 'intercity', id: reviewTrip } });
  });
}

function driverTripCard(ctx, trip) {
  const taken = seatsTaken(trip);
  const offers = (trip.offers || []).filter((o) => o.status === 'pending');
  const gross = trip.passengers.reduce((a, p) => a + p.paid, 0);
  const commission = Math.round(gross * ctx.settings.commissionIntercity) / 100;
  return `<div class="card">
    <div class="card-head">
      <div>
        <div class="ic-route" style="font-size:18px">${esc(trip.from)} ${icon('arrow-right')} ${esc(trip.to)}</div>
        <div class="ic-when" style="margin-top:7px">
          <span>${icon('calendar', 'sm')} ${dateLabel(trip.date)}</span>
          <span>${icon('clock', 'sm')} ${trip.time}</span>
          <span>${icon('seat', 'sm')} ${trip.seatsTaken}/${trip.seatsTotal}</span>
          <span>${icon('luggage', 'sm')} ${totalLuggage(trip)}</span>
        </div>
      </div>
      <div class="row" style="gap:8px">${badge(trip.status)}<span class="pill blue">${money(trip.pricePerSeat)}/место</span></div>
    </div>

    <div class="grid-2" style="gap:18px;align-items:start">
      <div>
        <div class="row between" style="margin-bottom:7px"><span class="small muted">Схема мест</span><span class="tiny muted">${trip.seatsTotal - trip.seatsTaken} свободно</span></div>
        <div class="seat-grid" style="grid-template-columns:repeat(2,76px);gap:8px">
          ${Array.from({ length: trip.seatsTotal }, (_, i) => `<div class="seat ${taken.includes(i + 1) ? 'taken' : ''}" style="height:50px;width:76px"><b style="font-size:14px">${i + 1}</b><span style="font-size:9px;color:${taken.includes(i + 1) ? 'var(--muted-2)' : 'var(--green)'}">${taken.includes(i + 1) ? 'занято' : 'свободно'}</span></div>`).join('')}
        </div>
        <div class="summary-box" style="margin-top:10px">
          <div class="summary-row"><span>Собрано с пассажиров</span><b>${money(gross)}</b></div>
          <div class="summary-row"><span>Комиссия ${ctx.settings.commissionIntercity}%</span><b>−${money(commission)}</b></div>
          <div class="summary-row total"><span>Останется после комиссии</span><b>${money(gross - commission)}</b></div>
        </div>
      </div>
      <div>
        <div class="row between" style="margin-bottom:7px"><span class="small muted">Пассажиры и багаж</span><span class="pill">${trip.passengers.length}</span></div>
        ${trip.passengers.length ? `<div class="stack">${trip.passengers.map((p) => `
          <div class="bid-row" style="padding:10px">
            ${avatar(p.user, 'sm')}
            <div class="grow"><b class="small">${esc(p.user.name)}</b><div class="tiny muted">места ${p.seatNumbers.join(', ')} · багаж ${p.luggage} · ${money(p.paid)}</div></div>
            <div class="row" style="gap:5px">
              ${trip.chatIds?.[p.userId] ? `<button class="btn btn-sm btn-soft btn-icon" data-chat="${trip.chatIds[p.userId]}" title="Чат">${icon('chat', 'sm')}</button>` : ''}
              <button class="btn btn-sm btn-soft btn-icon" data-call data-trip="${trip.id}" data-peer="${p.userId}" title="Позвонить">${icon('phone', 'sm')}</button>
            </div>
          </div>`).join('')}</div>` : `<div class="empty" style="padding:22px"><p>Пока нет пассажиров. Рейс виден в поиске.</p></div>`}
        ${offers.length ? `<div class="driver-offers">
          <div class="row between" style="margin-bottom:7px"><span class="small muted">${icon('send', 'sm')} Предложения пассажиров</span><span class="pill yellow">${offers.length}</span></div>
          ${offers.map((o) => `<div class="offer-row">
            ${avatar(o.user, 'sm')}
            <div class="grow">
              <b class="small">${esc(o.user.name)}</b>
              <div class="tiny muted">${seatsText(o.seats)} · багаж ${o.luggage} · рейтинг ${(o.user.rating || 0).toFixed(1)}★</div>
              <div class="tiny muted">места ${o.seatNumbers.join(', ')} · ожидает ответа</div>
            </div>
            <div class="offer-price"><b>${money(o.pricePerSeat)}</b><span>за место</span></div>
            <div class="row" style="gap:5px">
              <button class="btn btn-sm btn-success btn-icon" data-offer-accept="${o.id}" data-offer-trip="${trip.id}" title="Принять">${icon('check', 'sm')}</button>
              <button class="btn btn-sm btn-ghost btn-icon" data-offer-decline="${o.id}" data-offer-trip="${trip.id}" title="Отклонить">${icon('x', 'sm')}</button>
            </div>
          </div>`).join('')}
        </div>` : ''}
        <div class="row wrap" style="gap:7px;margin-top:14px">
          ${trip.status === 'scheduled' ? `<button class="btn btn-sm btn-primary" data-depart="${trip.id}">${icon('arrow-right', 'sm')} Отправиться</button>` : ''}
          ${trip.status === 'departed' ? `<button class="btn btn-sm btn-success" data-complete-trip="${trip.id}">${icon('check', 'sm')} Завершить</button>` : ''}
          ${trip.status === 'scheduled' ? `<button class="btn btn-sm btn-ghost" data-cancel-trip="${trip.id}">Отменить</button>` : ''}
          ${trip.status === 'completed' ? `<span class="pill green">${icon('check', 'sm')} рейс завершён</span>` : ''}
        </div>
      </div>
    </div>
    ${trip.comment ? `<div class="muted tiny" style="margin-top:12px">${icon('info', 'sm')} ${esc(trip.comment)}</div>` : ''}
  </div>`;
}

function createTripModal(ctx, needVerify, blocked) {
  if (needVerify) return toast('Сначала пройдите верификацию', 'error');
  if (blocked) return toast('Пополните баланс комиссии — доступ заблокирован', 'error');
  const today = new Date().toISOString().slice(0, 10);
  modal({
    title: 'Новый межгородской рейс', subtitle: 'Фиксированная цена за место и точное время отправления',
    size: 'wide', iconName: 'route', iconTone: 'blue',
    body: `
      <div class="field-row">
        <div class="field"><label>${tr('Откуда', 'Қайдан')}</label><div class="input-group">${icon('map-pin')}<input class="input" id="trip-from" placeholder="Алматы" /></div></div>
        <div class="field"><label>${tr('Куда', 'Қайда')}</label><div class="input-group">${icon('map-pin')}<input class="input" id="trip-to" placeholder="Астана" /></div></div>
      </div>
      <div class="field-row">
        <div class="field"><label>${tr('Дата', 'Күні')}</label><input class="input" id="trip-date" type="date" min="${today}" value="${today}" /></div>
        <div class="field"><label>Время отправления</label><input class="input" id="trip-time" type="time" value="18:00" /></div>
      </div>
      <div class="field-row">
        <div class="field"><label>Цена за место</label><input class="input" id="trip-price" type="number" min="${ctx.settings.intercityMinPricePerSeat || 300}" step="50" value="800" /><div class="hint">Минимум по тарифу админа: ${money(ctx.settings.intercityMinPricePerSeat || 300)}</div></div>
        <div class="field"><label>Количество мест</label><select class="input" id="trip-seats">${[2, 3, 4, 5, 6].map((n) => `<option value="${n}" ${n === 4 ? 'selected' : ''}>${n} места</option>`).join('')}</select></div>
      </div>
      <div class="field">
        <label>Багаж</label>
        <div class="row between" style="background:var(--bg-soft);border:1px solid var(--line-strong);border-radius:11px;padding:11px 13px">
          <span class="small">Багаж включён в стоимость</span>
          <input type="checkbox" id="trip-lug" style="accent-color:var(--yellow);width:18px;height:18px" />
        </div>
        <input class="input" id="trip-lug-price" type="number" min="0" step="50" value="100" placeholder="Цена за место багажа" style="margin-top:9px" />
        <div class="hint">Если багаж не включён, пассажир доплачивает за каждое место багажа.</div>
      </div>
      <div class="field">
        <label>Комментарий</label>
        <input class="input" id="trip-comment" placeholder="Место сбора, остановки, кондиционер…" />
      </div>
      <div class="modal-foot" style="padding:20px 0 0">
        <button class="btn btn-ghost" data-modal-close>Отмена</button>
        <button class="btn btn-primary" id="trip-submit">${icon('plus', 'sm')} Опубликовать рейс</button>
      </div>`,
    onMount(el, close) {
      const lug = el.querySelector('#trip-lug');
      const lugPrice = el.querySelector('#trip-lug-price');
      lug.addEventListener('change', () => { lugPrice.classList.toggle('hide', lug.checked); });
      el.querySelector('#trip-submit').addEventListener('click', async () => {
        const btn = el.querySelector('#trip-submit');
        btn.disabled = true;
        try {
          await api('/intercity/trips', {
            method: 'POST',
            body: {
              from: el.querySelector('#trip-from').value,
              to: el.querySelector('#trip-to').value,
              date: el.querySelector('#trip-date').value,
              time: el.querySelector('#trip-time').value,
              pricePerSeat: Number(el.querySelector('#trip-price').value),
              seatsTotal: Number(el.querySelector('#trip-seats').value),
              luggageIncluded: lug.checked,
              luggagePrice: Number(lugPrice.value || 0),
              comment: el.querySelector('#trip-comment').value,
            },
          });
          toast('Рейс опубликован и виден пассажирам', 'success');
          close(); ctx.reload();
        } catch (e) { toast(e.message, 'error'); btn.disabled = false; }
      });
    },
  });
}

function departModal(ctx, trip) {
  if (!trip) return;
  const gross = trip.passengers.reduce((a, p) => a + p.paid, 0);
  const commission = Math.round(gross * ctx.settings.commissionIntercity) / 100;
  modal({
    title: 'Отправить рейс?', subtitle: `${trip.from} → ${trip.to} · ${dateLabel(trip.date)} в ${trip.time}`,
    iconName: 'car', size: 'narrow',
    body: `
      <div class="summary-box">
        <div class="summary-row"><span>Пассажиров</span><b>${trip.passengers.length}</b></div>
        <div class="summary-row"><span>Собрано</span><b>${money(gross)}</b></div>
        <div class="summary-row"><span>Комиссия ${ctx.settings.commissionIntercity}%</span><b>−${money(commission)}</b></div>
        <div class="summary-row total"><span>Останется после комиссии</span><b>${money(gross - commission)}</b></div>
      </div>
      <div class="notice yellow" style="margin-top:14px">${icon('info', 'sm')}<div>После отправления рейс нельзя отменить, а пассажиры получат уведомление. Комиссия спишется только после подтверждения прибытия.</div></div>
      <div class="modal-foot" style="padding:20px 0 0">
        <button class="btn btn-ghost" data-modal-close>Ещё нет</button>
        <button class="btn btn-primary" id="depart-yes">${icon('arrow-right', 'sm')} Отправиться</button>
      </div>`,
    onMount(el, close) {
      el.querySelector('#depart-yes').addEventListener('click', async () => {
        const btn = el.querySelector('#depart-yes');
        btn.disabled = true;
        try {
          await api(`/intercity/trips/${trip.id}/depart`, { method: 'POST' });
          toast('Рейс отправлен. Подтвердите прибытие по завершении.', 'success');
          close();
          await ctx.refresh();
          ctx.reload();
        } catch (e) { toast(e.message, 'error'); btn.disabled = false; }
      });
    },
  });
}

function acceptOffer(ctx, tripId, offerId, btn) {
  btn.disabled = true;
  api(`/intercity/trips/${tripId}/offers/${offerId}/accept`, { method: 'POST' })
    .then(async (res) => {
      toast(`Предложение принято. Пассажир оплатил ${money(res.offer.total)}.`, 'success');
      await ctx.refresh();
      ctx.reload();
    })
    .catch((e) => { toast(e.message, 'error'); btn.disabled = false; });
}

async function declineOffer(ctx, tripId, offerId) {
  const ok = await confirmModal({
    title: 'Отклонить предложение?', iconName: 'x', danger: true,
    text: 'Пассажир получит уведомление и сможет выбрать другой рейс. Места освободятся.',
    confirmText: 'Отклонить',
  });
  if (!ok) return;
  try {
    await api(`/intercity/trips/${tripId}/offers/${offerId}/decline`, { method: 'POST' });
    toast('Предложение отклонено', 'success');
    await ctx.refresh();
    ctx.reload();
  } catch (e) { toast(e.message, 'error'); }
}

async function completeTrip(ctx, trip) {
  if (!trip) return;
  const gross = trip.passengers.reduce((a, p) => a + p.paid, 0);
  const commission = Math.round(gross * ctx.settings.commissionIntercity) / 100;
  const ok = await confirmModal({
    title: 'Завершить рейс?',
    iconName: 'map-pin',
    text: `${trip.from} → ${trip.to}. Пассажиров: ${trip.passengers.length}. Оплата напрямую: ${money(gross)}. Комиссия ${ctx.settings.commissionIntercity}% — ${money(commission)} спишется с баланса. После завершения система предложит обратный рейс.`,
    confirmText: 'Завершить',
  });
  if (!ok) return;
  try {
    const res = await api(`/intercity/trips/${trip.id}/complete`, { method: 'POST' });
    toast(`Прибытие подтверждено. Комиссия ${money(res.commission)} списана с баланса.`, 'success');
    await ctx.refresh();
    ctx.reload();
    if (res.returnSuggestion) setTimeout(() => returnPromptModal(ctx, res.returnSuggestion), 500);
  } catch (e) { toast(e.message, 'error'); }
}

function returnPromptModal(ctx, suggestion) {
  const minFare = ctx.settings.intercityMinPricePerSeat || 300;
  modal({
    title: 'Создать обратный рейс?', subtitle: `${suggestion.from} → ${suggestion.to}`,
    iconName: 'route', iconTone: 'blue', size: 'narrow',
    body: `
      <div class="return-hero">
        ${icon('route', 'lg')}
        <div><b>Рейс завершён · комиссия списана</b><span>Система подготовила обратный маршрут. Создать его сейчас?</span></div>
      </div>
      <div class="summary-box">
        <div class="summary-row"><span>Маршрут</span><b>${esc(suggestion.from)} → ${esc(suggestion.to)}</b></div>
        <div class="summary-row"><span>Дата и время</span><b>${dateLabel(suggestion.date)} · ${suggestion.time}</b></div>
        <div class="summary-row"><span>Цена за место</span><b>${money(suggestion.pricePerSeat)}</b></div>
        <div class="summary-row"><span>Мест</span><b>${suggestion.seatsTotal}</b></div>
        <div class="summary-row total"><span>Тариф админа</span><b>${money(minFare)}</b></div>
      </div>
      <div class="notice yellow" style="margin-top:14px">${icon('info', 'sm')}<div>При выборе «Да» откроется форма обратного рейса — можно проверить дату, время, цену и количество мест перед публикацией.</div></div>
      <div class="modal-foot" style="padding:20px 0 0">
        <button class="btn btn-ghost" id="return-no">Нет</button>
        <button class="btn btn-primary" id="return-yes">${icon('check', 'sm')} Да, создать</button>
      </div>`,
    onMount(el, close) {
      el.querySelector('#return-no').addEventListener('click', close);
      el.querySelector('#return-yes').addEventListener('click', () => {
        close();
        setTimeout(() => returnTripModal(ctx, suggestion), 180);
      });
    },
  });
}

function returnTripModal(ctx, suggestion) {
  const minFare = ctx.settings.intercityMinPricePerSeat || 300;
  modal({
    title: 'Создать обратный маршрут?', subtitle: `${suggestion.from} → ${suggestion.to}`,
    iconName: 'route', iconTone: 'blue', size: 'wide',
    body: `
      <div class="return-hero">
        ${icon('route', 'lg')}
        <div><b>Система подготовила обратный рейс</b><span>Маршрут, цена и места скопированы из завершённой поездки. Проверьте дату и время.</span></div>
      </div>
      <div class="field-row">
        <div class="field"><label>${tr('Откуда', 'Қайдан')}</label><input class="input" id="return-from" value="${esc(suggestion.from)}" readonly /></div>
        <div class="field"><label>${tr('Куда', 'Қайда')}</label><input class="input" id="return-to" value="${esc(suggestion.to)}" readonly /></div>
      </div>
      <div class="field-row">
        <div class="field"><label>${tr('Дата', 'Күні')}</label><input class="input" id="return-date" type="date" min="${new Date().toISOString().slice(0, 10)}" value="${suggestion.date}" /></div>
        <div class="field"><label>Время</label><input class="input" id="return-time" type="time" value="${suggestion.time}" /></div>
      </div>
      <div class="field-row">
        <div class="field"><label>Цена за место</label><input class="input" id="return-price" type="number" min="${minFare}" step="50" value="${suggestion.pricePerSeat}" /></div>
        <div class="field"><label>Мест</label><input class="input" id="return-seats" type="number" min="2" max="6" value="${suggestion.seatsTotal}" /></div>
      </div>
      <div class="notice yellow">${icon('wallet', 'sm')}<div>Тариф админа — минимум <b>${money(minFare)}</b> за место. Комиссия спишется после прибытия обратного рейса.</div></div>
      <div class="modal-foot" style="padding:20px 0 0">
        <button class="btn btn-ghost" data-modal-close>Позже</button>
        <button class="btn btn-primary" id="return-create">${icon('plus', 'sm')} Создать обратный рейс</button>
      </div>`,
    onMount(el, close) {
      el.querySelector('#return-create').addEventListener('click', async (e) => {
        const btn = e.currentTarget;
        btn.disabled = true;
        try {
          await api('/intercity/trips', {
            method: 'POST',
            body: {
              from: el.querySelector('#return-from').value,
              to: el.querySelector('#return-to').value,
              date: el.querySelector('#return-date').value,
              time: el.querySelector('#return-time').value,
              pricePerSeat: Number(el.querySelector('#return-price').value),
              seatsTotal: Number(el.querySelector('#return-seats').value),
              luggageIncluded: suggestion.luggageIncluded,
              luggagePrice: suggestion.luggagePrice,
              comment: suggestion.comment,
            },
          });
          toast('Обратный рейс создан и опубликован', 'success');
          close();
          ctx.reload();
        } catch (err) { toast(err.message, 'error'); btn.disabled = false; }
      });
    },
  });
}

async function cancelTrip(ctx, trip) {
  if (!trip) return;
  try {
    await api(`/intercity/trips/${trip.id}/cancel`, { method: 'POST' });
    toast('Рейс отменён, пассажирам возвращены деньги', 'success');
    await ctx.refresh();
    ctx.reload();
  } catch (e) { toast(e.message, 'error'); }
}
