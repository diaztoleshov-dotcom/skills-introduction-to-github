import { api } from '../api.js';
import { icon, money, esc, avatar, stars, badge, toast, empty, spinnerBlock, modal, bind } from '../ui.js';
import { tr } from '../i18n.js';

export default async function renderProfile(root, ctx) {
  root.innerHTML = spinnerBlock(tr('Загружаем профиль…', 'Профиль жүктелуде…'));
  const me = ctx.me;
  let profile = null;
  let reviews = [];
  try {
    profile = await api(`/users/${me.id}/profile`);
    reviews = profile.reviews;
  } catch {
    try { reviews = (await api(`/users/${me.id}/reviews`)).reviews; } catch { /* noop */ }
  }
  const stats = profile?.stats || { completedTrips: 0, cityTrips: 0, intercityTrips: 0 };
  const history = profile?.history || [];
  const roleLabel = { passenger: tr('Пассажир', 'Жолаушы'), driver: tr('Водитель', 'Жүргізуші'), admin: tr('Администратор', 'Әкімші') }[me.role];
  const verification = me.verification || { status: 'none' };
  const docLabels = { passport: 'Паспорт', license: 'Права', car: 'Авто', selfie: 'Селфи' };

  root.innerHTML = `
    <div class="profile-hero">
      ${avatar(me, 'xl')}
      <div class="grow">
        <h2>${esc(me.name)} ${me.role === 'driver' && me.verified ? `<span style="color:var(--yellow)">${icon('badge-check', 'lg')}</span>` : ''}</h2>
        <div class="p-sub">
          <span class="pill ${me.role === 'driver' ? 'yellow' : me.role === 'admin' ? 'purple' : 'blue'}">${icon(me.role === 'driver' ? 'car' : me.role === 'admin' ? 'dashboard' : 'user', 'sm')} ${roleLabel}</span>
          <span>${esc(me.phone)}</span>
          ${me.car ? `<span>· ${esc(me.car.model)} ${esc(me.car.plate)}</span>` : ''}
        </div>
        <div class="row" style="margin-top:9px;gap:8px;flex-wrap:wrap">
          ${stars(me.rating || 0, me.ratingCount || 0)}
          ${me.role === 'driver' ? badge(verification.status) : ''}
        </div>
      </div>
      <div class="p-right">
        <div class="p-stat"><b>${me.role === 'passenger' ? '0%' : money(me.balance)}</b><span>${me.role === 'passenger' ? tr('комиссия', 'комиссия') : tr('баланс комиссии', 'комиссия балансы')}</span></div>
        <div class="p-stat"><b>${me.ratingCount || 0}</b><span>${tr('отзывов', 'пікір')}</span></div>
        <div class="p-stat"><b>${(me.rating || 0).toFixed(1)}</b><span>${tr('рейтинг', 'рейтинг')}</span></div>
      </div>
    </div>

    <div class="grid-2" style="margin-top:18px;align-items:start">
      <div class="stack">
        <div class="card">
          <div class="card-head"><div><div class="card-title">${icon('user', 'sm')} ${tr('Личные данные', 'Жеке деректер')}</div><div class="card-sub">${tr('Профиль видят только участники поездки', 'Профильді тек сапарға қатысушылар көреді')}</div></div><button class="btn btn-sm btn-soft" data-edit>${icon('edit', 'sm')} ${tr('Изменить', 'Өзгерту')}</button></div>
          <div class="row between" style="padding:8px 0;border-bottom:1px solid var(--line)"><span class="muted small">${tr('ФИО', 'Аты-жөні')}</span><b>${esc(me.name)}</b></div>
          <div class="row between" style="padding:8px 0;border-bottom:1px solid var(--line)"><span class="muted small">${tr('Телефон', 'Телефон')}</span><b>${esc(me.phone)}</b></div>
          ${me.email ? `<div class="row between" style="padding:8px 0;border-bottom:1px solid var(--line)"><span class="muted small">Email</span><b>${esc(me.email)}</b></div>` : ''}
          <div class="row between" style="padding:8px 0;border-bottom:1px solid var(--line)"><span class="muted small">${tr('Роль', 'Рөл')}</span><b>${roleLabel}</b></div>
          ${me.role === 'passenger' && me.birthDate ? `<div class="row between" style="padding:8px 0;border-bottom:1px solid var(--line)"><span class="muted small">${tr('Дата рождения', 'Туған күні')}</span><b>${new Date(`${me.birthDate}T00:00:00`).toLocaleDateString('ru-RU')}</b></div>` : ''}
          ${me.car ? `<div class="row between" style="padding:8px 0;border-bottom:1px solid var(--line)"><span class="muted small">${tr('Автомобиль', 'Көлік')}</span><b>${esc(me.car.model)} · ${esc(me.car.color || '')}</b></div>
          <div class="row between" style="padding:8px 0"><span class="muted small">${tr('Госномер', 'Мемлекеттік нөмір')}</span><b class="mono">${esc(me.car.plate)}</b></div>` : ''}
        </div>

        ${me.role === 'passenger' ? `<div class="card">
          <div class="card-head"><div><div class="card-title">${icon('wallet', 'sm')} ${tr('Оплата поездок', 'Сапар төлемі')}</div><div class="card-sub">${tr('Напрямую водителю', 'Жүргізушіге тікелей')}</div></div><span class="pill green">${tr('без комиссии', 'комиссиясыз')}</span></div>
          <div class="quick-row"><div class="q-ic">${icon('wallet', 'sm')}</div><div><b>${tr('Наличные', 'Қолма-қол')}</b><span>${tr('Отдаёте водителю после поездки', 'Сапардан кейін жүргізушіге бересіз')}</span></div></div>
          <div class="quick-row"><div class="q-ic">${icon('credit-card', 'sm')}</div><div><b>${tr('Банковский перевод', 'Банктік аударым')}</b><span>${tr('Реквизиты водителя — в чате поездки', 'Жүргізуші деректемелері — сапар чатында')}</span></div></div>
          <div class="notice yellow" style="margin-top:12px">${icon('shield', 'sm')}<div>${tr('KokTaxi не принимает деньги пассажиров. Приложение только сводит вас с водителем.', 'KokTaxi жолаушылардың ақшасын қабылдамайды. Қосымша тек сізді жүргізушімен байланыстырады.')}</div></div>
        </div>` : ''}

        ${me.role === 'driver' ? `<div class="card">
          <div class="card-head"><div><div class="card-title">${icon('camera', 'sm')} ${tr('Верификация водителя', 'Жүргізуші верификациясы')}</div><div class="card-sub">${tr('Обязательная проверка через камеру', 'Камера арқылы міндетті тексеру')}</div></div>${badge(verification.status)}</div>
          <p class="small muted" style="line-height:1.6">${verification.status === 'approved' ? 'Документы и автомобиль проверены. Доступ к заказам открыт.' : verification.status === 'pending' ? 'Документы отправлены. Администратор проверит паспорт, права, авто и селфи в ближайшее время.' : verification.status === 'rejected' ? 'Проверка не пройдена. Переснимите документы и автомобиль при хорошем освещении.' : 'Сделайте 4 фото: паспорт, права, автомобиль и селфи, чтобы получить доступ к заказам.'}</p>
          ${verification.photos ? `<div class="verify-docs" style="grid-template-columns:repeat(4,1fr)">${Object.entries(verification.photos).map(([k, src]) => `<div class="verify-doc"><img src="${esc(src)}" alt="${esc(docLabels[k] || k)}" /><span>${esc(docLabels[k] || k)}</span></div>`).join('')}</div>` : ''}
          ${verification.status !== 'approved' ? `<a class="btn btn-primary btn-sm" href="#/verification" style="margin-top:14px">${icon('camera', 'sm')} ${verification.status === 'pending' ? 'Статус проверки' : 'Пройти верификацию'}</a>` : ''}
        </div>` : ''}

        <div class="card">
          <div class="card-head"><div><div class="card-title">${icon('shield', 'sm')} ${tr('Безопасность', 'Қауіпсіздік')}</div><div class="card-sub">${tr('Защита во время поездки', 'Сапар кезіндегі қорғаныс')}</div></div></div>
          <div class="quick-row"><div class="q-ic">${icon('phone', 'sm')}</div><div><b>${tr('Маскировка номеров', 'Нөмірлерді жасыру')}</b><span>${tr('Звонки идут через прокси-номер', 'Қоңыраулар прокси-нөмір арқылы жүреді')}</span></div></div>
          <div class="quick-row"><div class="q-ic">${icon('sos', 'sm')}</div><div><b>${tr('Тревожная кнопка', 'Дабыл түймесі')}</b><span>${tr('Сигнал в службу безопасности 24/7', 'Қауіпсіздік қызметіне 24/7 сигнал')}</span></div></div>
          <div class="quick-row"><div class="q-ic">${icon('chat', 'sm')}</div><div><b>${tr('Встроенный чат', 'Кіріктірілген чат')}</b><span>${tr('Переписка хранится в поездке', 'Хат-хабар сапарда сақталады')}</span></div></div>
        </div>
      </div>

      <div class="card">
        <div class="card-head"><div><div class="card-title">${icon('star', 'sm')} ${tr('Отзывы обо мне', 'Мен туралы пікірлер')}</div><div class="card-sub">${tr(`${reviews.length} последних отзывов`, `${reviews.length} соңғы пікір`)}</div></div>${stars(me.rating || 0)}</div>
        ${reviews.length ? reviews.map((r) => `
          <div class="review">
            <div class="row between"><div class="row" style="gap:9px">${avatar(r.from, 'sm')}<div><b class="small">${esc(r.from.name)}</b><div class="tiny muted">${new Date(r.createdAt).toLocaleDateString('ru-RU', { day: 'numeric', month: 'long' })}</div></div></div>${stars(r.rating)}</div>
            ${r.text ? `<p>${esc(r.text)}</p>` : ''}
          </div>`).join('') : empty('star', tr('Отзывов пока нет', 'Әзірге пікір жоқ'), tr('После первой завершённой поездки здесь появятся оценки.', 'Алғашқы аяқталған сапардан кейін бағалар осында пайда болады.'))}
        <div class="divider"></div>
        <button class="btn btn-ghost btn-block" data-logout>${icon('logout', 'sm')} ${tr('Выйти из аккаунта', 'Аккаунттан шығу')}</button>
      </div>
    </div>

    <div class="section" style="margin-top:18px">
      <div class="section-title">
        <h3>${icon('history', 'sm')} ${tr('История поездок', 'Сапарлар тарихы')}</h3>
        <span class="pill">${stats.completedTrips} завершено · ${stats.cityTrips} город · ${stats.intercityTrips} межгород</span>
      </div>
      <div class="card">
        ${history.length ? history.map((h) => profileTripRow(h)).join('') : empty('history', tr('История пуста', 'Тарих бос'), tr('Завершённые поездки появятся здесь.', 'Аяқталған сапарлар осында пайда болады.'))}
      </div>
    </div>`;

  bind(root, '[data-logout]', 'click', () => ctx.logout());
  bind(root, '[data-edit]', 'click', () => editModal(ctx, me));
}

function profileTripRow(trip) {
  const driver = trip.role === 'driver';
  return `<div class="profile-trip">
    <div class="q-ic" style="width:34px;height:34px;border-radius:10px">${icon(trip.type === 'city' ? 'city' : 'route', 'sm')}</div>
    <div class="grow">
      <div class="pt-route">${esc(trip.from)} ${icon('arrow-right', 'sm')} ${esc(trip.to)}</div>
      <div class="pt-meta">${new Date(trip.at).toLocaleDateString('ru-RU', { day: 'numeric', month: 'long', year: 'numeric' })} · ${driver ? 'вы водитель' : 'вы пассажир'}${trip.peer ? ` · ${esc(trip.peer.name)}` : ''}</div>
    </div>
    <span class="pill ${trip.type === 'city' ? 'yellow' : 'blue'}">${trip.type === 'city' ? 'город' : 'межгород'}</span>
    <div class="li-right"><b>${money(trip.paid ?? trip.price)}</b><span class="tiny muted">${driver ? 'оплата напрямую' : 'оплата водителю'}</span></div>
  </div>`;
}

function editModal(ctx, me) {
  modal({
    title: 'Редактировать профиль', subtitle: 'Имя и данные автомобиля видны участникам поездки', size: 'narrow',
    iconName: 'edit',
    body: `
      <div class="field"><label>Имя и фамилия</label><input class="input" id="edit-name" value="${esc(me.name)}" /></div>
      ${me.role === 'passenger' ? `<div class="field"><label>Дата рождения</label><input class="input" id="edit-birth" type="date" value="${esc(me.birthDate || '')}" /></div>` : ''}
      ${me.role === 'driver' ? `
        <div class="field-row">
          <div class="field"><label>Модель авто</label><input class="input" id="edit-model" value="${esc(me.car?.model || '')}" /></div>
          <div class="field"><label>Цвет</label><input class="input" id="edit-color" value="${esc(me.car?.color || '')}" /></div>
        </div>
        <div class="field"><label>Госномер</label><input class="input" id="edit-plate" value="${esc(me.car?.plate || '')}" /></div>` : ''}
      <div class="modal-foot" style="padding:20px 0 0">
        <button class="btn btn-ghost" data-modal-close>Отмена</button>
        <button class="btn btn-primary" id="edit-save">${icon('check', 'sm')} Сохранить</button>
      </div>`,
    onMount(el, close) {
      el.querySelector('#edit-save').addEventListener('click', async () => {
        const btn = el.querySelector('#edit-save');
        btn.disabled = true;
        try {
          await api('/me', {
            method: 'PATCH',
            body: {
              name: el.querySelector('#edit-name').value,
              birthDate: me.role === 'passenger' ? el.querySelector('#edit-birth').value : undefined,
              car: me.role === 'driver' ? {
                model: el.querySelector('#edit-model').value,
                color: el.querySelector('#edit-color').value,
                plate: el.querySelector('#edit-plate').value,
              } : undefined,
            },
          });
          toast('Профиль обновлён', 'success');
          close();
          await ctx.refresh();
          ctx.reload();
        } catch (e) { toast(e.message, 'error'); btn.disabled = false; }
      });
    },
  });
}
