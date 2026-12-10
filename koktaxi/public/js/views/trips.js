import { api } from '../api.js';
import { icon, money, esc, avatar, badge, toast, empty, spinnerBlock, dateLabel, bind } from '../ui.js';
import { openReview } from '../actions.js';

export default async function renderTrips(root, ctx) {
  root.innerHTML = spinnerBlock('Собираем историю поездок…');
  let city;
  let inter;
  try {
    [city, inter] = await Promise.all([api('/city/requests'), api('/intercity/trips')]);
  } catch (e) {
    root.innerHTML = empty('sos', 'Не удалось загрузить поездки', e.message); return;
  }

  const cityRows = city.mine.map((r) => ({
    id: r.id, mode: 'city', route: `${r.from} → ${r.to}`, when: r.createdAt, status: r.status,
    price: r.offeredPrice, role: r.passengerId === ctx.me.id ? 'passenger' : 'driver',
    peer: r.passengerId === ctx.me.id ? r.driver : r.passenger, chatId: r.chatId,
    seatInfo: '', tripRef: { type: 'city', id: r.id },
  }));
  const interRows = inter.mine.map((t) => {
    const booking = t.myBooking;
    const isDriver = t.driverId === ctx.me.id;
    const peer = isDriver ? t.passengers[0]?.user : t.driver;
    const chatId = isDriver ? t.chatIds?.[t.passengers[0]?.userId] : t.chatIds?.[ctx.me.id];
    return {
      id: t.id, mode: 'intercity', route: `${t.from} → ${t.to}`,
      when: `${t.date}T${t.time || '00:00'}`, status: t.status,
      price: isDriver ? t.passengers.reduce((a, p) => a + p.paid, 0) : booking?.paid || t.pricePerSeat,
      role: isDriver ? 'driver' : 'passenger', peer, chatId,
      seatInfo: booking ? `места ${booking.seatNumbers.join(', ')} · багаж ${booking.luggage}` : `${t.seatsTaken}/${t.seatsTotal} мест`,
      tripRef: { type: 'intercity', id: t.id },
    };
  });
  const rows = [...cityRows, ...interRows].sort((a, b) => new Date(b.when) - new Date(a.when));
  const done = rows.filter((r) => ['completed', 'departed'].includes(r.status)).length;
  const active = rows.filter((r) => ['open', 'accepted', 'in_progress', 'scheduled', 'departed'].includes(r.status)).length;
  const spent = rows.filter((r) => r.role === 'passenger' && r.status === 'completed').reduce((a, r) => a + r.price, 0);
  const earned = rows.filter((r) => r.role === 'driver' && ['completed', 'departed'].includes(r.status)).reduce((a, r) => a + r.price, 0);

  root.innerHTML = `
    <div class="grid-4" style="margin-bottom:22px">
      <div class="stat"><div class="stat-top"><span>Всего поездок</span><div class="stat-icon">${icon('route', 'sm')}</div></div><b>${rows.length}</b><small>в обоих режимах</small></div>
      <div class="stat"><div class="stat-top"><span>Активные</span><div class="stat-icon blue">${icon('car', 'sm')}</div></div><b>${active}</b><small>сейчас в работе</small></div>
      <div class="stat"><div class="stat-top"><span>Завершено</span><div class="stat-icon green">${icon('check', 'sm')}</div></div><b>${done}</b><small>успешных поездок</small></div>
      <div class="stat"><div class="stat-top"><span>${ctx.me.role === 'driver' ? 'Оплата пассажиров' : 'Оплачено напрямую'}</span><div class="stat-icon purple">${icon('wallet', 'sm')}</div></div><b>${money(ctx.me.role === 'driver' ? earned : spent)}</b><small>${ctx.me.role === 'driver' ? 'до комиссии' : 'без комиссии сервиса'}</small></div>
    </div>

    <div class="section">
      <div class="section-title"><h3>${icon('history', 'sm')} Все поездки</h3><span class="muted small">${rows.length} записей</span></div>
      ${rows.length ? `<div class="list">${rows.map((r) => `
        <div class="list-item" style="flex-wrap:wrap">
          <div class="q-ic" style="width:38px;height:38px;border-radius:11px;background:${r.mode === 'city' ? 'var(--yellow-soft)' : 'var(--blue-soft)'};display:grid;place-items:center;color:${r.mode === 'city' ? 'var(--yellow)' : 'var(--blue)'}">${icon(r.mode === 'city' ? 'city' : 'route', 'sm')}</div>
          <div class="li-main">
            <b>${esc(r.route)}</b>
            <span>${r.mode === 'city' ? 'Город' : 'Межгород'} · ${new Date(r.when).toLocaleDateString('ru-RU', { day: 'numeric', month: 'long' })}${r.seatInfo ? ` · ${esc(r.seatInfo)}` : ''} · вы ${r.role === 'driver' ? 'водитель' : 'пассажир'}</span>
          </div>
          ${badge(r.status)}
          <div class="row" style="gap:10px">
            ${r.peer ? `<div class="row" style="gap:7px">${avatar(r.peer, 'sm')}<span class="small muted">${esc(r.peer.name)}</span></div>` : ''}
            <div class="li-right"><b>${money(r.price)}</b></div>
          </div>
          <div class="row" style="gap:6px">
            ${r.chatId ? `<a class="btn btn-sm btn-soft btn-icon" href="#/chats/${r.chatId}" title="Чат">${icon('chat', 'sm')}</a>` : ''}
            ${r.status === 'completed' && r.peer ? `<button class="btn btn-sm btn-soft" data-review data-to="${r.peer.id}" data-name="${esc(r.peer.name)}" data-trip="${r.tripRef.type}" data-id="${r.tripRef.id}">${icon('star', 'sm')} Оценить</button>` : ''}
          </div>
        </div>`).join('')}</div>` : empty('route', 'Поездок пока нет', 'Создайте городскую заявку или забронируйте межгород — история появится здесь.')}
    </div>`;

  bind(root, '[data-review]', 'click', (e) => {
    const b = e.currentTarget;
    openReview(ctx, { toId: b.dataset.to, name: b.dataset.name, tripRef: { type: b.dataset.trip, id: b.dataset.id } });
  });
  void toast;
  void dateLabel;
}
