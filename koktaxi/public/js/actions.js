import { api } from './api.js';
import { modal, toast, money, avatar, icon, stars, esc } from './ui.js';

export function openTopup(ctx, preset = 1000) {
  const balance = ctx.me.balance;
  const m = modal({
    title: 'Пополнение баланса комиссии',
    subtitle: 'Комиссия списывается после поездки. При нуле заказы блокируются',
    iconName: 'wallet', iconTone: 'green', size: 'narrow',
    body: `
      <div class="summary-box" style="margin-bottom:16px;display:flex;align-items:center;justify-content:space-between">
        <span class="muted small">Баланс комиссии</span><b>${money(balance)}</b>
      </div>
      <div class="field">
        <label>Сумма пополнения</label>
        <div class="row wrap" style="gap:8px;margin-bottom:10px">
          ${[500, 1000, 2000, 5000].map((v) => `<button type="button" class="btn btn-sm ${v === preset ? 'btn-primary' : 'btn-soft'}" data-amount="${v}">${v.toLocaleString('ru-RU')} ₸</button>`).join('')}
        </div>
        <input class="input" id="topup-amount" type="number" min="${ctx.settings.minTopup}" step="50" value="${preset}" />
        <div class="hint">Минимум ${money(ctx.settings.minTopup)}. Демо-пополнение проходит мгновенно.</div>
      </div>
      <div class="row" style="gap:10px;margin-top:16px">
        <div class="pill"><svg class="icon sm"><use href="#i-credit-card"></use></svg> Карта •• 4417</div>
        <div class="pill green">${icon('shield', 'sm')} Безопасно</div>
      </div>
      <div class="modal-foot" style="padding:20px 0 0">
        <button class="btn btn-ghost" data-modal-close>Отмена</button>
        <button class="btn btn-primary" id="topup-submit">${icon('plus', 'sm')} Пополнить</button>
      </div>`,
    onMount(el, close) {
      const input = el.querySelector('#topup-amount');
      el.querySelectorAll('[data-amount]').forEach((b) => b.addEventListener('click', () => {
        input.value = b.dataset.amount;
        el.querySelectorAll('[data-amount]').forEach((x) => x.classList.remove('btn-primary'));
        el.querySelectorAll('[data-amount]').forEach((x) => x.classList.add('btn-soft'));
        b.classList.remove('btn-soft'); b.classList.add('btn-primary');
      }));
      const submit = async () => {
        const btn = el.querySelector('#topup-submit');
        btn.disabled = true; btn.textContent = 'Пополняем…';
        try {
          const res = await api('/wallet/topup', { method: 'POST', body: { amount: Number(input.value) } });
          toast(`Баланс пополнен на ${money(res.balance - balance)}`, 'success');
          close();
          await ctx.refresh();
          ctx.reload();
        } catch (e) {
          toast(e.message, 'error');
          btn.disabled = false; btn.innerHTML = `${icon('plus', 'sm')} Пополнить`;
        }
      };
      el.querySelector('#topup-submit').addEventListener('click', submit);
      input.addEventListener('keydown', (e) => { if (e.key === 'Enter') submit(); });
    },
  });
  return m;
}

export async function startCall(ctx, peer, ref = null) {
  if (!peer) return toast('Абонент не найден', 'error');
  try {
    const { call } = await api('/calls', { method: 'POST', body: { peerId: peer.id, ref } });
    let seconds = 0;
    let muted = false;
    let speaker = false;
    let timerId = null;
    const fmt = (s) => `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
    const m = modal({
      title: 'Защищённый звонок', subtitle: 'Номера обоих абонентов скрыты', size: 'narrow', dismissible: false,
      body: `
        <div class="call-ui">
          ${avatar(peer, 'xl')}
          <h3>${esc(peer.name)}</h3>
          <div class="call-status" id="call-status">Соединение через прокси-номер…</div>
          <div class="call-timer" id="call-timer">00:00</div>
          <div class="masked-numbers">
            <span>${icon('shield', 'sm')}</span>
            <div>Ваш номер <b>${call.maskedMine}</b><br/>Номер собеседника <b>${call.maskedPeer}</b></div>
          </div>
          <div class="call-controls">
            <button class="call-ctl" id="call-mute" title="Микрофон">${icon('mic')}</button>
            <button class="call-ctl" id="call-speaker" title="Динамик">${icon('volume')}</button>
            <button class="call-ctl end" id="call-end" title="Завершить">${icon('call-end', 'lg')}</button>
          </div>
          <p class="hint" style="margin-top:16px">Демо-звонок: аудио не передаётся, номера маскируются на сервере</p>
        </div>`,
      onMount(el, close) {
        const timerEl = el.querySelector('#call-timer');
        const statusEl = el.querySelector('#call-status');
        setTimeout(() => { statusEl.textContent = 'Соединено'; }, 1400);
        timerId = setInterval(() => { seconds += 1; timerEl.textContent = fmt(seconds); }, 1000);
        el.querySelector('#call-mute').addEventListener('click', (e) => {
          muted = !muted; e.currentTarget.classList.toggle('active', muted);
          toast(muted ? 'Микрофон выключен' : 'Микрофон включён');
        });
        el.querySelector('#call-speaker').addEventListener('click', (e) => {
          speaker = !speaker; e.currentTarget.classList.toggle('active', speaker);
          toast(speaker ? 'Динамик включён' : 'Динамик выключен');
        });
        const end = async () => {
          clearInterval(timerId);
          statusEl.textContent = 'Звонок завершён';
          try { await api(`/calls/${call.id}/end`, { method: 'POST', body: { duration: seconds } }); } catch { /* noop */ }
          close();
          toast(`Звонок завершён · ${fmt(seconds)}`);
        };
        el.querySelector('#call-end').addEventListener('click', end);
      },
    });
  } catch (e) {
    toast(e.message, 'error');
  }
}

export function openSos(ctx, location = '', tripRef = null) {
  const m = modal({
    title: 'Тревожная кнопка', subtitle: 'Сигнал мгновенно получит служба безопасности', size: 'narrow',
    iconName: 'sos', iconTone: 'red',
    body: `
      <div class="notice" style="background:var(--red-soft);border-color:rgba(255,95,102,.25);color:#ffb3b6">
        ${icon('info', 'sm')}
        <div>Используйте только в реальной опасности. При угрозе жизни сначала звоните <b>112</b>.</div>
      </div>
      <div class="field" style="margin-top:14px">
        <label>Ваше местоположение</label>
        <input class="input" id="sos-location" value="${esc(location)}" placeholder="Адрес или ориентир" />
      </div>
      <div class="summary-box small muted">
        В сигнал войдут: ваш профиль, роль, текущая поездка и геометка. Администратор увидит его в SOS-центре.
      </div>
      <div class="modal-foot" style="padding:20px 0 0">
        <button class="btn btn-ghost" data-modal-close>Отмена</button>
        <button class="btn btn-danger" id="sos-send">${icon('sos', 'sm')} Отправить сигнал</button>
      </div>`,
    onMount(el, close) {
      el.querySelector('#sos-send').addEventListener('click', async () => {
        const btn = el.querySelector('#sos-send');
        btn.disabled = true;
        try {
          const { alert } = await api('/sos', { method: 'POST', body: { location: el.querySelector('#sos-location').value, tripRef } });
          close();
          modal({
            title: 'Сигнал отправлен', subtitle: `Обращение ${alert.id.toUpperCase()}`, size: 'narrow',
            iconName: 'shield', iconTone: 'green',
            body: `<p class="muted" style="font-size:13px;line-height:1.65">Служба безопасности KokTaxi получила сигнал. С вами свяжутся в течение минуты. Если ситуация угрожает жизни — звоните <b>112</b>.</p>
              <div class="modal-foot" style="padding:20px 0 0"><button class="btn btn-primary" data-modal-close>Понятно</button></div>`,
          });
          toast('Сигнал SOS отправлен', 'success');
        } catch (e) {
          toast(e.message, 'error'); btn.disabled = false;
        }
      });
    },
  });
  return m;
}

export function openReview(ctx, { toId, name, tripRef, route = '', auto = false }) {
  let score = 5;
  let selected = new Set();
  const positives = ['Чистый салон', 'Аккуратная езда', 'Помог с багажом', 'Приятная беседа'];
  const complaints = ['Грубость водителя', 'Опасная езда', 'Грязный салон', 'Курил в салоне', 'Не приехал вовремя', 'Попросил доплату'];
  const m = modal({
    title: 'Оцените поездку', subtitle: `${name} · отзыв влияет на рейтинг и доступ к заказам`, iconName: 'star',
    body: `
      ${auto ? `<div class="notice yellow" style="margin-bottom:16px">${icon('check', 'sm')}<div><b>Поездка завершена${route ? ` · ${esc(route)}` : ''}.</b> Оцените водителя и отметьте проблемы, если они были.</div></div>` : ''}
      <div style="text-align:center;margin-bottom:18px">
        <div class="stars" id="review-stars" style="gap:8px;cursor:pointer">
          ${Array.from({ length: 5 }, (_, i) => `<svg class="icon" data-star="${i + 1}" style="width:34px;height:34px;fill:currentColor;stroke:none"><use href="#i-star"></use></svg>`).join('')}
        </div>
        <div class="small muted" id="review-score" style="margin-top:8px">5 из 5 — отлично</div>
      </div>
      <div id="review-chips"></div>
      <div class="field" style="margin:14px 0 0">
        <label>Комментарий</label>
        <textarea class="input" id="review-text" placeholder="Расскажите, как прошла поездка"></textarea>
      </div>
      <div class="modal-foot" style="padding:20px 0 0">
        <button class="btn btn-ghost" data-modal-close>Позже</button>
        <button class="btn btn-primary" id="review-send">${icon('send', 'sm')} Отправить отзыв</button>
      </div>`,
    onMount(el, close) {
      const starEls = [...el.querySelectorAll('[data-star]')];
      const scoreEl = el.querySelector('#review-score');
      const chipsEl = el.querySelector('#review-chips');
      const labels = ['', 'плохо', 'так себе', 'нормально', 'хорошо', 'отлично'];
      const paintStars = () => starEls.forEach((s, i) => { s.style.color = i < score ? 'var(--yellow)' : 'rgba(255,255,255,.16)'; });
      const paintChips = () => {
        const list = score <= 3 ? complaints : positives;
        selected = new Set([...selected].filter((c) => list.includes(c)));
        const complaintMode = score <= 3;
        chipsEl.innerHTML = `
          <div class="row between" style="margin-bottom:8px">
            <span class="small muted">${complaintMode ? 'Что пошло не так?' : 'Что понравилось?'}</span>
            <span class="pill ${complaintMode ? 'red' : 'yellow'}">${complaintMode ? 'готовые жалобы' : 'готовые теги'}</span>
          </div>
          <div class="row wrap" style="gap:7px;margin-bottom:4px">
            ${list.map((c) => `<button type="button" class="pill outline ${complaintMode ? 'complaint' : ''}" data-chip="${esc(c)}">${esc(c)}</button>`).join('')}
          </div>`;
        if (complaintMode) chipsEl.insertAdjacentHTML('beforeend', `<div class="hint" style="margin-top:6px">Жалоба попадёт в службу безопасности и повлияет на рейтинг водителя.</div>`);
        chipsEl.querySelectorAll('[data-chip]').forEach((b) => {
          if (selected.has(b.dataset.chip)) b.classList.add(complaintMode ? 'red' : 'yellow');
          b.addEventListener('click', () => {
            const c = b.dataset.chip;
            if (selected.has(c)) { selected.delete(c); b.classList.remove(complaintMode ? 'red' : 'yellow'); }
            else { selected.add(c); b.classList.add(complaintMode ? 'red' : 'yellow'); }
          });
        });
      };
      const paint = () => {
        paintStars();
        scoreEl.textContent = `${score} из 5 — ${labels[score]}`;
        paintChips();
      };
      starEls.forEach((s) => s.addEventListener('click', () => {
        score = Number(s.dataset.star);
        paint();
      }));
      paint();
      el.querySelector('#review-send').addEventListener('click', async () => {
        const btn = el.querySelector('#review-send');
        btn.disabled = true;
        const text = [el.querySelector('#review-text').value.trim(), ...selected].filter(Boolean).join('. ');
        try {
          await api('/reviews', { method: 'POST', body: { toId, tripRef, rating: score, text } });
          toast('Спасибо! Отзыв опубликован', 'success');
          close();
          await ctx.refresh();
          ctx.reload();
        } catch (e) {
          toast(e.message, 'error'); btn.disabled = false;
        }
      });
    },
  });
  return m;
}

export function openPassengerReview(ctx, { toId, name, tripRef }) {
  let score = 5;
  const selected = new Set();
  const tags = ['Пассажир был пьян', 'Мусорил в салоне', 'Грубость', 'Не пришёл вовремя', 'Просил остановить не по маршруту'];
  modal({
    title: 'Оцените пассажира',
    subtitle: `${name} · отзыв влияет на рейтинг пассажира`,
    iconName: 'star',
    body: `
      <div class="notice yellow" style="margin-bottom:16px">${icon('check', 'sm')}<div><b>Поездка завершена.</b> Отметьте проблемы, если они были, и оставьте комментарий.</div></div>
      <div style="text-align:center;margin-bottom:18px">
        <div class="stars" id="passenger-stars" style="gap:8px;cursor:pointer">
          ${Array.from({ length: 5 }, (_, i) => `<svg class="icon" data-star="${i + 1}" style="width:34px;height:34px;fill:currentColor;stroke:none"><use href="#i-star"></use></svg>`).join('')}
        </div>
        <div class="small muted" id="passenger-score" style="margin-top:8px">5 из 5 — отлично</div>
      </div>
      <div class="row between" style="margin-bottom:8px"><span class="small muted">Готовые варианты</span><span class="pill red">жалобы</span></div>
      <div class="row wrap" style="gap:7px;margin-bottom:8px">
        ${tags.map((t) => `<button type="button" class="pill outline complaint" data-chip="${esc(t)}">${esc(t)}</button>`).join('')}
      </div>
      <div class="field" style="margin:14px 0 0">
        <label>Комментарий</label>
        <textarea class="input" id="passenger-review-text" placeholder="Что нужно знать другим водителям"></textarea>
      </div>
      <div class="modal-foot" style="padding:20px 0 0">
        <button class="btn btn-ghost" data-modal-close>Позже</button>
        <button class="btn btn-primary" id="passenger-review-send">${icon('send', 'sm')} Отправить отзыв</button>
      </div>`,
    onMount(el, close) {
      const stars = [...el.querySelectorAll('[data-star]')];
      const scoreEl = el.querySelector('#passenger-score');
      const labels = ['', 'плохо', 'так себе', 'нормально', 'хорошо', 'отлично'];
      const paint = () => {
        stars.forEach((s, i) => { s.style.color = i < score ? 'var(--yellow)' : 'rgba(255,255,255,.16)'; });
        scoreEl.textContent = `${score} из 5 — ${labels[score]}`;
      };
      stars.forEach((s) => s.addEventListener('click', () => { score = Number(s.dataset.star); paint(); }));
      el.querySelectorAll('[data-chip]').forEach((b) => b.addEventListener('click', () => {
        if (selected.has(b.dataset.chip)) { selected.delete(b.dataset.chip); b.classList.remove('red'); }
        else { selected.add(b.dataset.chip); b.classList.add('red'); }
      }));
      paint();
      el.querySelector('#passenger-review-send').addEventListener('click', async () => {
        const btn = el.querySelector('#passenger-review-send');
        btn.disabled = true;
        const text = [el.querySelector('#passenger-review-text').value.trim(), ...selected].filter(Boolean).join('. ');
        try {
          await api('/reviews', { method: 'POST', body: { toId, tripRef, rating: score, text } });
          toast('Спасибо! Отзыв о пассажире опубликован', 'success');
          close();
          await ctx.refresh();
          ctx.reload();
        } catch (e) {
          toast(e.message, 'error'); btn.disabled = false;
        }
      });
    },
  });
}

export function openNotifications(ctx) {
  const panel = document.createElement('div');
  panel.className = 'notif-panel';
  panel.innerHTML = `<div class="notif-head"><span>Уведомления</span><span class="spinner" style="width:16px;height:16px;border-width:2px"></span></div>`;
  document.body.appendChild(panel);
  const close = (e) => {
    if (!panel.contains(e.target) && !e.target.closest('[data-notifications]')) {
      panel.remove(); document.removeEventListener('mousedown', close);
    }
  };
  setTimeout(() => document.addEventListener('mousedown', close), 0);
  api('/notifications').then(({ notifications }) => {
    panel.innerHTML = `<div class="notif-head"><span>Уведомления</span><button class="btn btn-sm btn-ghost" id="read-all">Прочитать</button></div>
      ${notifications.length ? notifications.map((n) => `
        <a class="notif-item ${n.read ? 'read' : ''}" href="${esc(n.link || '#/profile')}">
          <span class="n-dot"></span>
          <div><p>${esc(n.text)}</p><time>${new Date(n.at).toLocaleString('ru-RU', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}</time></div>
        </a>`).join('') : `<div style="padding:34px 18px;text-align:center" class="muted small">Пока нет уведомлений</div>`}`;
    panel.querySelectorAll('.notif-item').forEach((a) => a.addEventListener('click', () => panel.remove()));
    panel.querySelector('#read-all')?.addEventListener('click', async () => {
      await api('/notifications/read', { method: 'POST' });
      panel.querySelectorAll('.notif-item').forEach((n) => n.classList.add('read'));
      const dot = document.querySelector('[data-notifications] .dot');
      if (dot) dot.remove();
      toast('Все уведомления прочитаны');
    });
  }).catch(() => { panel.remove(); toast('Не удалось загрузить уведомления', 'error'); });
}

export const ratingLine = (user) => `${stars(user.rating || 0)} <span class="muted tiny">${user.ratingCount || 0} отзывов</span>`;
