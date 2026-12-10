import { api } from '../api.js';
import { icon, money, esc, avatar, stars, badge, empty, spinnerBlock } from '../ui.js';

export default async function renderDriverProfile(root, ctx, id) {
  root.innerHTML = spinnerBlock('Загружаем профиль водителя…');
  let data;
  try { data = await api(`/users/${id}/profile`); } catch (e) {
    root.innerHTML = empty('sos', 'Профиль недоступен', e.message); return;
  }
  const { user, stats, reviews, history } = data;
  root.innerHTML = `
    <a class="btn btn-sm btn-ghost" href="#/intercity" style="margin-bottom:14px">${icon('arrow-left', 'sm')} Назад к рейсам</a>
    <div class="profile-hero">
      ${avatar(user, 'xl')}
      <div class="grow">
        <h2>${esc(user.name)} ${user.verified ? `<span style="color:var(--yellow)">${icon('badge-check', 'lg')}</span>` : ''}</h2>
        <div class="p-sub">
          <span class="pill yellow">${icon('car', 'sm')} Водитель</span>
          <span>${esc(user.car?.model || 'Авто не указано')} ${esc(user.car?.plate || '')}</span>
          <span>· ${esc(user.car?.color || '')}</span>
        </div>
        <div class="row" style="margin-top:9px;gap:8px;flex-wrap:wrap">
          ${stars(user.rating || 0, user.ratingCount || 0)}
          ${user.verified ? `<span class="pill green">${icon('shield', 'sm')} проверен</span>` : badge('none')}
        </div>
      </div>
      <div class="p-right">
        <div class="p-stat"><b>${stats.completedTrips}</b><span>поездок</span></div>
        <div class="p-stat"><b>${stats.reviews || stats.ratingCount || 0}</b><span>отзывов</span></div>
        <div class="p-stat"><b>${(stats.rating || 0).toFixed(1)}</b><span>рейтинг</span></div>
      </div>
    </div>

    <div class="grid-2" style="margin-top:18px;align-items:start">
      <div class="stack">
        <div class="card">
          <div class="card-head"><div><div class="card-title">${icon('car', 'sm')} Автомобиль и данные</div><div class="card-sub">Проверено администратором</div></div></div>
          <div class="row between" style="padding:8px 0;border-bottom:1px solid var(--line)"><span class="muted small">ФИО</span><b>${esc(user.name)}</b></div>
          <div class="row between" style="padding:8px 0;border-bottom:1px solid var(--line)"><span class="muted small">Марка и модель</span><b>${esc(user.car?.model || '—')}</b></div>
          <div class="row between" style="padding:8px 0;border-bottom:1px solid var(--line)"><span class="muted small">Цвет</span><b>${esc(user.car?.color || '—')}</b></div>
          <div class="row between" style="padding:8px 0"><span class="muted small">Госномер</span><b class="mono">${esc(user.car?.plate || '—')}</b></div>
        </div>
        <div class="card">
          <div class="card-head"><div><div class="card-title">${icon('shield', 'sm')} Безопасность</div><div class="card-sub">Доступно во время поездки</div></div></div>
          <div class="quick-row"><div class="q-ic">${icon('chat', 'sm')}</div><div><b>Встроенный чат</b><span>Переписка внутри поездки</span></div></div>
          <div class="quick-row"><div class="q-ic">${icon('phone', 'sm')}</div><div><b>Маскировка номера</b><span>Звонок через прокси-номер</span></div></div>
          <div class="quick-row"><div class="q-ic">${icon('sos', 'sm')}</div><div><b>Тревожная кнопка</b><span>Сигнал в службу безопасности</span></div></div>
        </div>
      </div>

      <div class="stack">
        <div class="card">
          <div class="card-head"><div><div class="card-title">${icon('star', 'sm')} Отзывы пассажиров</div><div class="card-sub">${reviews.length} последних</div></div>${stars(user.rating || 0)}</div>
          ${reviews.length ? reviews.map((r) => `
            <div class="review">
              <div class="row between"><div class="row" style="gap:9px">${avatar(r.from, 'sm')}<div><b class="small">${esc(r.from.name)}</b><div class="tiny muted">${new Date(r.createdAt).toLocaleDateString('ru-RU', { day: 'numeric', month: 'long' })}</div></div></div>${stars(r.rating)}</div>
              ${r.text ? `<p>${esc(r.text)}</p>` : ''}
            </div>`).join('') : empty('star', 'Отзывов пока нет', 'После поездки пассажиры смогут оставить оценку.')}
        </div>

        <div class="card">
          <div class="card-head"><div><div class="card-title">${icon('history', 'sm')} История поездок</div><div class="card-sub">${stats.cityTrips} город · ${stats.intercityTrips} межгород</div></div></div>
          ${history.length ? history.map((t) => `
            <div class="profile-trip">
              <div class="q-ic" style="width:34px;height:34px;border-radius:10px">${icon(t.type === 'city' ? 'city' : 'route', 'sm')}</div>
              <div class="grow">
                <div class="pt-route">${esc(t.from)} ${icon('arrow-right', 'sm')} ${esc(t.to)}</div>
                <div class="pt-meta">${new Date(t.at).toLocaleDateString('ru-RU', { day: 'numeric', month: 'long', year: 'numeric' })}${t.peer ? ` · ${esc(t.peer.name)}` : ''}</div>
              </div>
              <span class="pill ${t.type === 'city' ? 'yellow' : 'blue'}">${t.type === 'city' ? 'город' : 'межгород'}</span>
              <div class="li-right"><b>${money(t.paid ?? t.price)}</b></div>
            </div>`).join('') : empty('history', 'Поездок пока нет', 'Завершённые поездки появятся здесь.')}
        </div>
      </div>
    </div>`;
}
