import { api, setToken } from '../api.js';
import {
  icon, money, esc, avatar, stars, badge, toast, empty, spinnerBlock, modal,
  timeAgo, bind, confirmModal,
} from '../ui.js';
import { startCall } from '../actions.js';
import { tr } from '../i18n.js';

export default async function renderAdmin(root, ctx, page = 'overview') {
  root.innerHTML = spinnerBlock(tr('Загружаем панель администратора…', 'Әкімші панелі жүктелуде…'));
  let data;
  try { data = await api('/admin/overview'); } catch (e) {
    root.innerHTML = empty('sos', tr('Не удалось загрузить панель', 'Панельді жүктеу мүмкін болмады'), e.message); return;
  }
  if (page === 'verification') renderVerification(root, ctx, data);
  else if (page === 'commissions') renderCommissions(root, ctx, data);
  else if (page === 'sos') renderSos(root, ctx, data);
  else if (page === 'users') renderUsers(root, ctx, data);
  else renderOverview(root, ctx, data);
}

function statsRow(data) {
  const s = data.stats;
  return `<div class="grid-4">
    <div class="stat"><div class="stat-top"><span>${tr('Пользователи', 'Пайдаланушылар')}</span><div class="stat-icon">${icon('users', 'sm')}</div></div><b>${s.users}</b><small>${tr(`${s.drivers} водителей · ${s.verifiedDrivers} проверено`, `${s.drivers} жүргізуші · ${s.verifiedDrivers} тексерілді`)}</small></div>
    <div class="stat"><div class="stat-top"><span>${tr('Активные поездки', 'Белсенді сапарлар')}</span><div class="stat-icon blue">${icon('car', 'sm')}</div></div><b>${s.activeTrips}</b><small>${tr(`${s.completedTrips} завершено всего`, `барлығы ${s.completedTrips} аяқталды`)}</small></div>
    <div class="stat"><div class="stat-top"><span>${tr('Комиссия сервиса', 'Сервис комиссиясы')}</span><div class="stat-icon green">${icon('percent', 'sm')}</div></div><b>${money(s.commissionEarned)}</b><small>${tr('оборот', 'айналым')} ${money(s.grossRevenue)}</small></div>
    <div class="stat"><div class="stat-top"><span>${tr('Требуют внимания', 'Назар аударуды қажет етеді')}</span><div class="stat-icon purple">${icon('sos', 'sm')}</div></div><b>${s.openSos + s.pendingVerifications}</b><small>${s.openSos} SOS · ${tr(`${s.pendingVerifications} на верификации`, `${s.pendingVerifications} верификацияда`)}</small></div>
  </div>`;
}

function renderOverview(root, ctx, data) {
  root.innerHTML = `
    ${statsRow(data)}
    <div class="admin-split" style="margin-top:18px">
      <div class="stack">
        <div class="card">
          <div class="card-head"><div><div class="card-title">${icon('percent', 'sm')} ${tr('Комиссия по режимам', 'Режимдер бойынша комиссия')}</div><div class="card-sub">${tr('Действует для новых поездок и рейсов', 'Жаңа сапарлар мен рейстерге қолданылады')}</div></div><a class="btn btn-sm btn-ghost" href="#/admin/commissions">${icon('settings', 'sm')} ${tr('Настроить', 'Баптау')}</a></div>
          <div class="commission-box">
            <div class="commission-item"><div class="c-head">${icon('city', 'sm')} ${tr('Городские торги', 'Қалалық сауда')}</div><div class="c-val">${data.settings.commissionCity}%</div><div class="hint">${tr(`Из 500 ₸ водителю ${money(500 * (1 - data.settings.commissionCity / 100))} · радиус ${data.settings.cityRadiusKm || 5} км`, `500 ₸-ден жүргізушіге ${money(500 * (1 - data.settings.commissionCity / 100))} · радиус ${data.settings.cityRadiusKm || 5} км`)}</div></div>
            <div class="commission-item"><div class="c-head">${icon('route', 'sm')} ${tr('Межгород', 'Қалааралық')}</div><div class="c-val">${data.settings.commissionIntercity}%</div><div class="hint">${tr(`Из 1 500 ₸ водителю ${money(1500 * (1 - data.settings.commissionIntercity / 100))} · тариф от ${money(data.settings.intercityMinPricePerSeat || 300)}`, `1 500 ₸-ден жүргізушіге ${money(1500 * (1 - data.settings.commissionIntercity / 100))} · тариф ${money(data.settings.intercityMinPricePerSeat || 300)}-ден`)}</div></div>
          </div>
        </div>

        <div class="card">
          <div class="card-head"><div><div class="card-title">${icon('camera', 'sm')} ${tr('Верификация водителей', 'Жүргізушілерді верификациялау')}</div><div class="card-sub">${tr(`${data.verificationQueue.length} ожидают проверки`, `${data.verificationQueue.length} тексеруді күтуде`)}</div></div><a class="btn btn-sm btn-ghost" href="#/admin/verification">${tr('Все', 'Барлығы')} ${icon('chevron-right', 'sm')}</a></div>
          ${data.verificationQueue.length ? `<div class="stack">${data.verificationQueue.slice(0, 2).map((q) => verificationRow(ctx, q, data)).join('')}</div>` : empty('shield', tr('Очередь пуста', 'Кезек бос'), tr('Новые заявки на верификацию появятся здесь.', 'Жаңа верификация өтінімдері осында пайда болады.'))}
        </div>

        <div class="card">
          <div class="card-head"><div><div class="card-title">${icon('history', 'sm')} ${tr('Последние операции', 'Соңғы операциялар')}</div><div class="card-sub">${tr('Движение средств по платформе', 'Платформадағы қаражат қозғалысы')}</div></div></div>
          ${data.recentTransactions.length ? data.recentTransactions.slice(0, 6).map((tx) => `
            <div class="tx">
              <div class="tx-ic ${tx.amount > 0 ? 'plus' : 'minus'}">${icon(tx.type === 'commission' ? 'percent' : tx.type === 'payment' ? 'car' : tx.type === 'topup' ? 'plus' : 'trending', 'sm')}</div>
              <div class="grow"><b>${esc(tx.user?.name || '')}</b><span>${esc(tx.description)}</span></div>
              <div class="amount ${tx.amount > 0 ? 'plus' : 'minus'}">${tx.amount > 0 ? '+' : ''}${money(tx.amount)}</div>
            </div>`).join('') : empty('history', tr('Операций нет', 'Операция жоқ'), '')}
        </div>
      </div>

      <div class="stack">
        <div class="card">
          <div class="card-head"><div><div class="card-title">${icon('sos', 'sm')} SOS-${tr('центр', 'орталығы')}</div><div class="card-sub">${tr(`${data.sos.filter((s) => s.status === 'new').length} активных сигналов`, `${data.sos.filter((s) => s.status === 'new').length} белсенді сигнал`)}</div></div><a class="btn btn-sm btn-ghost" href="#/admin/sos">${tr('Все', 'Барлығы')} ${icon('chevron-right', 'sm')}</a></div>
          ${data.sos.length ? `<div class="stack">${data.sos.slice(0, 2).map((s) => sosRow(ctx, s)).join('')}</div>` : `<div class="empty" style="padding:26px"><div class="empty-ic" style="background:var(--green-soft);color:var(--green)">${icon('shield', 'lg')}</div><b>${tr('Сигналов нет', 'Сигнал жоқ')}</b><p>${tr('Все спокойно', 'Барлығы тыныш')}</p></div>`}
        </div>

        <div class="card" id="autocall-card">
          <div class="card-head"><div><div class="card-title">${icon('phone', 'sm')} AutoCall.kz</div><div class="card-sub">${tr('Баланс SMS и звонков', 'SMS және қоңыраулар балансы')}</div></div><button class="btn btn-sm btn-ghost" data-autocall-refresh>${icon('refresh', 'sm')} ${tr('Проверить', 'Тексеру')}</button></div>
          <div id="autocall-body"><div class="tiny muted">${tr('Проверяем баланс…', 'Баланс тексерілуде…')}</div></div>
        </div>

        <div class="card">
          <div class="card-head"><div><div class="card-title">${icon('users', 'sm')} ${tr('Пользователи', 'Пайдаланушылар')}</div><div class="card-sub">${tr('Балансы и доступ', 'Баланстар мен қолжетімділік')}</div></div><a class="btn btn-sm btn-ghost" href="#/admin/users">${tr('Все', 'Барлығы')} ${icon('chevron-right', 'sm')}</a></div>
          ${data.users.filter((u) => u.role !== 'admin').slice(0, 4).map((u) => `
            <div class="row between" style="padding:8px 0;border-bottom:1px solid var(--line)">
              <div class="row" style="gap:9px">${avatar(u, 'sm')}<div><b class="small">${esc(u.name)}</b><div class="tiny muted">${u.role === 'driver' ? tr('Водитель', 'Жүргізуші') : tr('Пассажир', 'Жолаушы')} · ${esc(u.phone)}</div></div></div>
              <b class="small">${money(u.balance)}</b>
            </div>`).join('')}
        </div>

        <div class="card tight">
          <div class="row between"><div><b class="small">${tr('Демо-данные', 'Демо-деректер')}</b><div class="tiny muted">${tr('Сбросить и вернуть исходное состояние', 'Қалпына келтіріп, бастапқы күйге қайтару')}</div></div><button class="btn btn-sm btn-ghost" data-reset>${icon('refresh', 'sm')} ${tr('Сбросить', 'Қалпына келтіру')}</button></div>
        </div>
      </div>
    </div>`;

  bindActions(root, ctx, data);
  loadAutocallCard(root);
}

async function loadAutocallCard(root, force = false) {
  const body = root.querySelector('#autocall-body');
  if (!body) return;
  body.innerHTML = `<div class="tiny muted">${tr('Проверяем баланс…', 'Баланс тексерілуде…')}</div>`;
  try {
    const { autocall } = await api(`/admin/integrations/autocall/balance${force ? '?refresh=1' : ''}`);
    body.innerHTML = `
      <div class="row between"><span class="muted small">${tr('Баланс', 'Баланс')}</span><b style="font-size:22px">${money(autocall.balance)}</b></div>
      <div class="row between" style="margin-top:6px"><span class="muted small">${tr('Порог предупреждения', 'Ескерту шегі')}</span><span class="small">${money(autocall.threshold)}</span></div>
      <div class="row between" style="margin-top:6px"><span class="muted small">${tr('Проверено', 'Тексерілді')}</span><span class="tiny muted">${timeAgo(autocall.checkedAt)}</span></div>
      ${autocall.low ? `<div class="notice yellow" style="margin-top:10px">${icon('info', 'sm')}<div>${tr('Баланс ниже порога. Пополните счёт AutoCall, иначе SMS и звонки могут остановиться.', 'Баланс шектен төмен. AutoCall шотын толықтырыңыз, әйтпесе SMS мен қоңыраулар тоқтауы мүмкін.')}</div></div>` : ''}
    `;
  } catch (err) {
    body.innerHTML = `<div class="notice yellow">${icon('info', 'sm')}<div>${esc(err.message)}</div></div>`;
  }
}

function renderVerification(root, ctx, data) {
  root.innerHTML = `
    ${statsRow(data)}
    <div class="section" style="margin-top:22px">
      <div class="section-title"><h3>${icon('camera', 'sm')} Очередь верификации</h3><span class="pill ${data.verificationQueue.length ? 'yellow' : 'green'}">${data.verificationQueue.length} заявок</span></div>
      ${data.verificationQueue.length ? `<div class="stack">${data.verificationQueue.map((q) => verificationRow(ctx, q, data, true)).join('')}</div>`
        : `<div class="card">${empty('shield', 'Очередь пуста', 'Когда водитель отправит селфи через камеру, заявка появится здесь с фото и данными.')}</div>`}
    </div>
    <div class="card" style="margin-top:18px">
      <div class="card-head"><div><div class="card-title">${icon('users', 'sm')} Все водители</div><div class="card-sub">Статус проверки и доступ</div></div></div>
      <div class="table-wrap"><table class="data"><thead><tr><th>Водитель</th><th>Телефон</th><th>Авто</th><th>Баланс</th><th>Рейтинг</th><th>Верификация</th></tr></thead><tbody>
        ${data.users.filter((u) => u.role === 'driver').map((u) => `<tr>
          <td data-label="Водитель"><div class="row" style="gap:8px">${avatar(u, 'sm')}<b>${esc(u.name)}</b></div></td>
          <td data-label="Телефон">${esc(u.phone)}</td><td data-label="Авто">${esc(u.car?.model || '')}<br/><span class="muted tiny">${esc(u.car?.plate || '')}</span></td>
          <td data-label="Баланс комиссии">${money(u.balance)}</td><td data-label="Рейтинг">${stars(u.rating || 0)}</td><td data-label="Верификация">${badge(u.verification?.status || 'none')}</td>
        </tr>`).join('')}
      </tbody></table></div>
    </div>`;
  bindActions(root, ctx, data);
}

function verificationRow(ctx, q, data, full = false) {
  const labels = { passport: 'Паспорт', license: 'Права', car: 'Авто', selfie: 'Селфи' };
  const photos = q.photos || (q.photo ? { selfie: q.photo } : {});
  return `<div class="queue-card">
    ${q.photo ? `<img class="queue-photo" src="${q.photo}" alt="Селфи ${esc(q.user.name)}" />` : `<div class="queue-photo" style="display:grid;place-items:center;color:var(--muted)">${icon('camera')}</div>`}
    <div class="grow">
      <div class="row" style="gap:8px"><b>${esc(q.user.name)}</b>${badge('pending')}</div>
      <div class="small muted">${esc(q.user.phone)} · ${esc(q.user.car?.model || 'Авто не указано')} ${esc(q.user.car?.plate || '')}</div>
      <div class="tiny muted" style="margin-top:4px">Отправлено ${timeAgo(q.submittedAt)} · рейтинг ${(q.user.rating || 0).toFixed(1)}</div>
      <div class="queue-photos">${Object.entries(photos).map(([k, src]) => `<img src="${esc(src)}" title="${esc(labels[k] || k)}" alt="${esc(labels[k] || k)}" />`).join('')}</div>
    </div>
    <div class="row" style="gap:7px">
      <button class="btn btn-sm btn-success" data-approve="${q.user.id}">${icon('check', 'sm')} Одобрить</button>
      <button class="btn btn-sm btn-ghost" data-reject="${q.user.id}">${icon('x', 'sm')} Отклонить</button>
      ${full ? `<button class="btn btn-sm btn-soft btn-icon" data-call-user="${q.user.id}" title="Позвонить">${icon('phone', 'sm')}</button>` : ''}
    </div>
  </div>`;
}

function renderCommissions(root, ctx, data) {
  const s = data.settings;
  root.innerHTML = `
    <div class="grid-2" style="align-items:start">
      <div class="card">
        <div class="card-head"><div><div class="card-title">${icon('percent', 'sm')} Комиссия по режимам</div><div class="card-sub">Меняется отдельно для города и межгорода</div></div><span class="pill yellow">0–40%</span></div>
        <div class="field">
          <label>Городские поездки (торги)</label>
          <div class="row between"><span class="muted small">Комиссия сервиса</span><b id="city-val" style="font-size:20px">${s.commissionCity}%</b></div>
          <input type="range" min="0" max="40" step="1" value="${s.commissionCity}" id="city-range" style="width:100%;accent-color:var(--yellow);margin-top:8px" />
          <div class="hint">Пассажир платит 500 ₸ напрямую · с баланса спишется <b id="city-net">${money(500 * s.commissionCity / 100)}</b></div>
        </div>
        <div class="field">
          <label>Межгород (фиксированная цена)</label>
          <div class="row between"><span class="muted small">Комиссия сервиса</span><b id="inter-val" style="font-size:20px">${s.commissionIntercity}%</b></div>
          <input type="range" min="0" max="40" step="1" value="${s.commissionIntercity}" id="inter-range" style="width:100%;accent-color:var(--yellow);margin-top:8px" />
          <div class="hint">Пассажир платит 1 500 ₸ напрямую · с баланса спишется <b id="inter-net">${money(1500 * s.commissionIntercity / 100)}</b></div>
        </div>
        <div class="field">
          <label>Геопоиск · радиус трансляции</label>
          <div class="row between"><span class="muted small">Заказы видят водители в радиусе</span><b id="radius-val" style="font-size:20px">${s.cityRadiusKm || 5} км</b></div>
          <input type="range" min="1" max="20" step="1" value="${s.cityRadiusKm || 5}" id="radius-range" style="width:100%;accent-color:var(--yellow);margin-top:8px" />
          <div class="hint">Новый городской заказ получают только верифицированные водители с положительным балансом внутри радиуса.</div>
        </div>
        <div class="field">
          <label>Межгород · минимальный тариф</label>
          <div class="row between"><span class="muted small">Нижняя граница цены за место</span><b id="minfare-val" style="font-size:20px">${money(s.intercityMinPricePerSeat || 300)}</b></div>
          <input type="range" min="100" max="1500" step="50" value="${s.intercityMinPricePerSeat || 300}" id="minfare-range" style="width:100%;accent-color:var(--yellow);margin-top:8px" />
          <div class="hint">Пассажир не может предложить цену ниже тарифа. Водитель тоже не публикует рейс дешевле.</div>
        </div>
        <button class="btn btn-primary" id="save-commission">${icon('check', 'sm')} Сохранить настройки</button>
        <div class="notice yellow" style="margin-top:14px">${icon('info', 'sm')}<div>Комиссия списывается с баланса водителя после завершения поездки. Уже завершённые поездки не пересчитываются.</div></div>
      </div>

      <div class="stack">
        <div class="card">
          <div class="card-head"><div><div class="card-title">${icon('trending', 'sm')} Калькулятор комиссии</div><div class="card-sub">Сколько спишется с водителя</div></div></div>
          <div class="field"><label>Стоимость поездки / рейса</label><input class="input" id="calc-amount" type="number" min="0" step="50" value="1000" /></div>
          <div class="summary-box">
            <div class="summary-row"><span>Город · комиссия <b id="calc-city-pct">${s.commissionCity}%</b></span><b id="calc-city-net">${money(1000 * s.commissionCity / 100)}</b></div>
            <div class="summary-row"><span>Межгород · комиссия <b id="calc-inter-pct">${s.commissionIntercity}%</b></span><b id="calc-inter-net">${money(1000 * s.commissionIntercity / 100)}</b></div>
            <div class="summary-row total"><span>Пассажир платит водителю напрямую</span><b id="calc-city-fee">${money(1000)}</b></div>
          </div>
        </div>
        <div class="card">
          <div class="card-head"><div><div class="card-title">${icon('wallet', 'sm')} Текущие ставки</div><div class="card-sub">Действуют сейчас</div></div></div>
          <div class="row between" style="padding:9px 0;border-bottom:1px solid var(--line)"><span class="muted small">${icon('city', 'sm')} Город</span><b>${s.commissionCity}%</b></div>
          <div class="row between" style="padding:9px 0"><span class="muted small">${icon('route', 'sm')} Межгород</span><b>${s.commissionIntercity}%</b></div>
          <div class="hint">Начислено комиссии за всё время: <b>${money(data.stats.commissionEarned)}</b></div>
        </div>
      </div>
    </div>`;

  const cityRange = root.querySelector('#city-range');
  const interRange = root.querySelector('#inter-range');
  const radiusRange = root.querySelector('#radius-range');
  const minFareRange = root.querySelector('#minfare-range');
  const calc = root.querySelector('#calc-amount');
  const paint = () => {
    const city = Number(cityRange.value);
    const inter = Number(interRange.value);
    const radius = Number(radiusRange.value);
    const minFare = Number(minFareRange.value);
    root.querySelector('#city-val').textContent = `${city}%`;
    root.querySelector('#inter-val').textContent = `${inter}%`;
    root.querySelector('#radius-val').textContent = `${radius} км`;
    root.querySelector('#minfare-val').textContent = money(minFare);
    root.querySelector('#city-net').textContent = money(500 * city / 100);
    root.querySelector('#inter-net').textContent = money(1500 * inter / 100);
    const amount = Number(calc.value) || 0;
    root.querySelector('#calc-city-pct').textContent = `${city}%`;
    root.querySelector('#calc-inter-pct').textContent = `${inter}%`;
    root.querySelector('#calc-city-net').textContent = money(amount * city / 100);
    root.querySelector('#calc-inter-net').textContent = money(amount * inter / 100);
    root.querySelector('#calc-city-fee').textContent = money(amount);
  };
  cityRange.addEventListener('input', paint);
  interRange.addEventListener('input', paint);
  radiusRange.addEventListener('input', paint);
  minFareRange.addEventListener('input', paint);
  calc.addEventListener('input', paint);

  root.querySelector('#save-commission').addEventListener('click', async (e) => {
    const btn = e.currentTarget;
    btn.disabled = true;
    try {
      await api('/admin/settings', { method: 'PATCH', body: { commissionCity: Number(cityRange.value), commissionIntercity: Number(interRange.value), cityRadiusKm: Number(radiusRange.value), intercityMinPricePerSeat: Number(minFareRange.value) } });
      toast('Комиссия, радиус и тариф межгорода обновлены', 'success');
      await ctx.refresh();
      ctx.reload();
    } catch (err) { toast(err.message, 'error'); btn.disabled = false; }
  });
  bindActions(root, ctx, data);
}

function sosRow(ctx, s) {
  return `<div class="sos-card ${s.status === 'resolved' ? 'resolved' : ''}">
    <div class="row between" style="margin-bottom:8px">
      <div class="row" style="gap:8px">${s.status === 'new' ? '<span class="sos-pulse"></span>' : icon('check', 'sm')}<b class="small">${s.status === 'new' ? 'Активный сигнал' : 'Обработан'}</b></div>
      <span class="tiny muted">${timeAgo(s.createdAt)}</span>
    </div>
    <div class="row" style="gap:9px;margin-bottom:8px">${avatar(s.user, 'sm')}<div><b class="small">${esc(s.user?.name || 'Пользователь')}</b><div class="tiny muted">${s.role === 'driver' ? 'Водитель' : 'Пассажир'} · ${esc(s.user?.phone || '')}</div></div></div>
    <div class="small" style="margin-bottom:8px">${icon('map-pin', 'sm')} ${esc(s.location)}</div>
    <div class="row" style="gap:6px">
      ${s.status === 'new' ? `<button class="btn btn-sm btn-danger" data-resolve="${s.id}">${icon('check', 'sm')} Обработать</button>` : ''}
      <button class="btn btn-sm btn-soft" data-call-user="${s.userId}">${icon('phone', 'sm')} Позвонить</button>
    </div>
  </div>`;
}

function renderSos(root, ctx, data) {
  const active = data.sos.filter((s) => s.status === 'new');
  const resolved = data.sos.filter((s) => s.status !== 'new');
  root.innerHTML = `
    ${statsRow(data)}
    <div class="section" style="margin-top:22px">
      <div class="section-title"><h3>${icon('sos', 'sm')} Активные сигналы</h3><span class="pill ${active.length ? 'red' : 'green'}">${active.length}</span></div>
      ${active.length ? `<div class="stack">${active.map((s) => sosRow(ctx, s)).join('')}</div>` : `<div class="card">${empty('shield', 'Активных сигналов нет', 'Тревожные кнопки пассажиров и водителей попадают сюда мгновенно.')}</div>`}
    </div>
    <div class="section">
      <div class="section-title"><h3>${icon('history', 'sm')} Обработанные</h3><span class="muted small">${resolved.length}</span></div>
      ${resolved.length ? `<div class="stack">${resolved.map((s) => sosRow(ctx, s)).join('')}</div>` : empty('history', 'История пуста', 'Обработанные сигналы сохранятся здесь.')}
    </div>`;
  bindActions(root, ctx, data);
}

function renderUsers(root, ctx, data) {
  root.innerHTML = `
    ${statsRow(data)}
    <div class="section" style="margin-top:22px">
      <div class="section-title"><h3>${icon('users', 'sm')} Пользователи платформы</h3><span class="muted small">${data.users.length}</span></div>
      <div class="card tight">
        <div class="table-wrap"><table class="data"><thead><tr><th>Пользователь</th><th>Роль</th><th>Телефон</th><th>Баланс</th><th>Рейтинг</th><th>Верификация</th><th></th></tr></thead><tbody>
          ${data.users.map((u) => `<tr>
            <td data-label="Пользователь"><div class="row" style="gap:8px">${avatar(u, 'sm')}<div><b>${esc(u.name)}</b><div class="tiny muted">${u.car ? esc(u.car.model) : '—'}</div></div></div></td>
            <td data-label="Роль"><span class="pill ${u.role === 'driver' ? 'yellow' : u.role === 'admin' ? 'purple' : 'blue'}">${u.role === 'driver' ? 'Водитель' : u.role === 'admin' ? 'Админ' : 'Пассажир'}</span></td>
            <td data-label="Телефон">${esc(u.phone)}</td>
            <td data-label="Оплата / баланс"><b>${u.role === 'passenger' ? 'напрямую' : u.role === 'admin' ? '—' : money(u.balance)}</b>${u.role === 'driver' && u.balance <= 0 ? `<div class="tiny" style="color:var(--red)">заказы закрыты</div>` : ''}</td>
            <td data-label="Рейтинг">${stars(u.rating || 0)}</td>
            <td data-label="Верификация">${u.role === 'driver' ? badge(u.verification?.status || 'none') : '<span class="muted tiny">—</span>'}</td>
            <td data-label="Действия"><div class="row" style="gap:5px;justify-content:flex-end">
              <button class="btn btn-sm btn-soft btn-icon" data-call-user="${u.id}" title="Позвонить">${icon('phone', 'sm')}</button>
              ${u.role === 'driver' ? `<button class="btn btn-sm btn-soft" data-balance="${u.id}">${icon('wallet', 'sm')} Баланс</button>` : ''}
            </div></td>
          </tr>`).join('')}
        </tbody></table></div>
      </div>
    </div>`;
  bindActions(root, ctx, data);
}

function bindActions(root, ctx, data) {
  bind(root, '[data-approve]', 'click', async (e) => {
    const btn = e.currentTarget;
    btn.disabled = true;
    try {
      await api(`/admin/verification/${btn.dataset.approve}`, { method: 'POST', body: { action: 'approve' } });
      toast('Водитель верифицирован, доступ открыт', 'success');
      await ctx.refresh();
      ctx.reload();
    } catch (err) { toast(err.message, 'error'); btn.disabled = false; }
  });

  bind(root, '[data-reject]', 'click', async (e) => {
    const ok = await confirmModal({ title: 'Отклонить верификацию?', text: 'Водитель получит уведомление и сможет отправить новое фото.', confirmText: 'Отклонить', danger: true, iconName: 'x' });
    if (!ok) return;
    try {
      await api(`/admin/verification/${e.currentTarget.dataset.reject}`, { method: 'POST', body: { action: 'reject' } });
      toast('Верификация отклонена', 'success');
      ctx.reload();
    } catch (err) { toast(err.message, 'error'); }
  });

  bind(root, '[data-resolve]', 'click', async (e) => {
    try {
      await api(`/admin/sos/${e.currentTarget.dataset.resolve}/resolve`, { method: 'POST' });
      toast('Сигнал обработан, пользователь уведомлён', 'success');
      ctx.reload();
    } catch (err) { toast(err.message, 'error'); }
  });

  bind(root, '[data-call-user]', 'click', (e) => {
    const user = data.users.find((u) => u.id === e.currentTarget.dataset.callUser);
    startCall(ctx, user, null);
  });

  bind(root, '[data-balance]', 'click', (e) => {
    const user = data.users.find((u) => u.id === e.currentTarget.dataset.balance);
    balanceModal(ctx, user);
  });

  bind(root, '[data-autocall-refresh]', 'click', async (e) => {
    const btn = e.currentTarget;
    btn.disabled = true;
    try { await loadAutocallCard(root, true); } finally { btn.disabled = false; }
  });

  bind(root, '[data-reset]', 'click', async () => {
    const ok = await confirmModal({ title: 'Сбросить демо-данные?', text: 'Все заявки, рейсы, сообщения и настройки вернутся к исходному состоянию. Текущая сессия завершится.', confirmText: 'Сбросить', danger: true, iconName: 'refresh' });
    if (!ok) return;
    try {
      await api('/admin/reset', { method: 'POST' });
      setToken(null);
      toast('Демо-данные сброшены', 'success');
      setTimeout(() => window.location.reload(), 500);
    } catch (err) { toast(err.message, 'error'); }
  });
}

function balanceModal(ctx, user) {
  modal({
    title: `Баланс · ${user.name}`, subtitle: `${user.role === 'driver' ? 'Водитель' : 'Пассажир'} · сейчас ${money(user.balance)}`,
    size: 'narrow', iconName: 'wallet', iconTone: 'green',
    body: `
      <div class="field">
        <label>Сумма корректировки</label>
        <input class="input" id="adj-amount" type="number" step="50" placeholder="Например: 500 или -200" />
        <div class="hint">Положительная сумма пополнит баланс комиссии, отрицательная — спишет. Нулевой баланс блокирует заказы.</div>
      </div>
      <div class="field"><label>Причина</label><input class="input" id="adj-reason" value="Корректировка администратором" /></div>
      <div class="modal-foot" style="padding:20px 0 0">
        <button class="btn btn-ghost" data-modal-close>Отмена</button>
        <button class="btn btn-primary" id="adj-save">${icon('check', 'sm')} Применить</button>
      </div>`,
    onMount(el, close) {
      el.querySelector('#adj-save').addEventListener('click', async () => {
        const btn = el.querySelector('#adj-save');
        btn.disabled = true;
        try {
          await api(`/admin/users/${user.id}/balance`, {
            method: 'POST',
            body: { amount: Number(el.querySelector('#adj-amount').value), reason: el.querySelector('#adj-reason').value },
          });
          toast('Баланс обновлён', 'success');
          close();
          await ctx.refresh();
          ctx.reload();
        } catch (e) { toast(e.message, 'error'); btn.disabled = false; }
      });
    },
  });
}
