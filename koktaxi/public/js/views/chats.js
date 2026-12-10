import { api } from '../api.js';
import { icon, esc, avatar, stars, toast, empty, spinnerBlock, timeAgo, clock, bind } from '../ui.js';
import { startCall, openSos } from '../actions.js';

export default async function renderChats(root, ctx, chatId = null) {
  root.innerHTML = spinnerBlock('Загружаем чаты…');
  let list;
  try { list = await api('/chats'); } catch (e) {
    root.innerHTML = empty('sos', 'Не удалось загрузить чаты', e.message); return;
  }
  let current = null;
  if (chatId) {
    try {
      const res = await api(`/chats/${chatId}`);
      current = res.chat;
      current.messages = res.messages;
    } catch (e) {
      toast(e.message, 'error');
      chatId = null;
    }
  }

  const totalUnread = list.chats.reduce((a, c) => a + c.unread, 0);
  root.innerHTML = `
    <div class="chat-layout">
      <aside class="chat-list-panel ${chatId ? 'hide-mobile' : ''}" id="chat-list-panel">
        <div class="chat-list-head row between">
          <span>${icon('chat', 'sm')} Диалоги</span>
          ${totalUnread ? `<span class="chat-unread">${totalUnread}</span>` : ''}
        </div>
        <div class="chat-list">
          ${list.chats.length ? list.chats.map((c) => `
            <a class="chat-list-item ${c.id === chatId ? 'active' : ''}" href="#/chats/${c.id}">
              ${avatar(c.peer, '')}
              <div class="grow">
                <b>${esc(c.peer?.name || 'Диалог')} ${c.peer?.verified ? `<span style="color:var(--yellow)">${icon('badge-check', 'sm')}</span>` : ''}</b>
                <p>${c.lastMessage ? `${c.lastMessage.senderId === ctx.me.id ? 'Вы: ' : ''}${esc(c.lastMessage.text)}` : 'Нет сообщений'}</p>
              </div>
              <div style="display:flex;flex-direction:column;align-items:flex-end;gap:5px">
                <time>${c.lastMessage ? timeAgo(c.lastMessage.at) : ''}</time>
                ${c.unread ? `<span class="chat-unread">${c.unread}</span>` : ''}
              </div>
            </a>`).join('') : empty('chat', 'Диалогов пока нет', 'Чат создаётся автоматически после принятия ставки или бронирования рейса.')}
        </div>
      </aside>

      <section class="chat-panel">
        ${current ? `
          <div class="chat-head">
            <a class="icon-btn" href="#/chats" style="width:34px;height:34px;display:none" id="chat-back">${icon('arrow-left', 'sm')}</a>
            ${avatar(current.peer, '')}
            <div class="grow">
              <b>${esc(current.peer.name)} ${current.peer.verified ? `<span class="pill green" style="height:19px;padding:0 6px">${icon('badge-check', 'sm')}</span>` : ''}</b>
              <span>${stars(current.peer.rating || 0)} · ${esc(current.subject || 'Поездка')}</span>
            </div>
            <div class="actions">
              <button class="btn btn-sm btn-soft" data-call>${icon('phone', 'sm')} Позвонить</button>
              <button class="btn btn-sm btn-ghost" data-sos title="Тревожная кнопка">${icon('sos', 'sm')}</button>
            </div>
          </div>
          <div class="messages" id="messages">
            ${current.messages.length ? current.messages.map((m) => `
              <div class="msg ${m.mine ? 'mine' : ''}">
                <div class="bubble">${esc(m.text)}</div>
                <time>${clock(m.at)}</time>
              </div>`).join('') : `<div class="chat-empty">${icon('chat', 'lg')}<span class="small">Начните диалог — сообщения видны только вам двоим</span></div>`}
          </div>
          <form class="chat-input" id="chat-form">
            <input class="input" id="chat-text" placeholder="Написать сообщение…" autocomplete="off" maxlength="1000" />
            <button class="btn btn-primary btn-icon" type="submit" aria-label="Отправить">${icon('send', 'sm')}</button>
          </form>
        ` : `<div class="chat-empty">
            <div class="empty-ic" style="width:64px;height:64px;border-radius:20px;background:rgba(255,255,255,.04);display:grid;place-items:center;color:var(--muted-2)">${icon('chat', 'lg')}</div>
            <b style="color:var(--text)">Выберите диалог</b>
            <span class="small">Здесь появятся чаты с водителями и пассажирами</span>
            <span class="pill" style="margin-top:4px">${icon('shield', 'sm')} номера скрыты · звонки через прокси</span>
          </div>`}
      </section>
    </div>`;

  const back = root.querySelector('#chat-back');
  if (back && window.innerWidth <= 980) back.style.display = 'grid';

  bind(root, '[data-call]', 'click', () => startCall(ctx, current?.peer, current?.ref || null));
  bind(root, '[data-sos]', 'click', () => {
    const loc = ctx.activeTrip ? `${ctx.activeTrip.from} → ${ctx.activeTrip.to}` : (current?.subject || '');
    openSos(ctx, loc, current?.ref || null);
  });

  if (!current) return;

  const messagesEl = root.querySelector('#messages');
  const scrollBottom = () => { messagesEl.scrollTop = messagesEl.scrollHeight; };
  scrollBottom();

  const renderMessages = (messages) => {
    if (!messages.length) {
      messagesEl.innerHTML = `<div class="chat-empty">${icon('chat', 'lg')}<span class="small">Начните диалог — сообщения видны только вам двоим</span></div>`;
      return;
    }
    const atBottom = messagesEl.scrollHeight - messagesEl.scrollTop - messagesEl.clientHeight < 60;
    messagesEl.innerHTML = messages.map((m) => `
      <div class="msg ${m.mine ? 'mine' : ''}">
        <div class="bubble">${esc(m.text)}</div>
        <time>${clock(m.at)}</time>
      </div>`).join('');
    if (atBottom) scrollBottom();
  };

  root.querySelector('#chat-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const input = root.querySelector('#chat-text');
    const text = input.value.trim();
    if (!text) return;
    input.value = '';
    try {
      const { message } = await api(`/chats/${current.id}/messages`, { method: 'POST', body: { text } });
      current.messages.push(message);
      renderMessages(current.messages);
      scrollBottom();
    } catch (err) { toast(err.message, 'error'); input.value = text; }
  });

  let lastCount = current.messages.length;
  const poll = setInterval(async () => {
    if (!document.body.contains(messagesEl) || document.hidden) { clearInterval(poll); return; }
    try {
      const res = await api(`/chats/${current.id}`);
      if (res.messages.length !== lastCount) {
        lastCount = res.messages.length;
        current.messages = res.messages;
        renderMessages(res.messages);
      }
    } catch { /* noop */ }
  }, 3000);
}
