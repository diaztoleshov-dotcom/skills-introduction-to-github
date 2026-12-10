import { api } from '../api.js';
import { icon, money, esc, toast, empty, spinnerBlock, bind } from '../ui.js';
import { openTopup } from '../actions.js';
import { tr } from '../i18n.js';

const TX_META = {
  topup: { icon: 'plus', tone: 'plus' },
  commission: { icon: 'percent', tone: 'minus' },
  adjustment: { icon: 'settings', tone: '' },
};
const txLabel = (type) => ({
  topup: tr('Пополнение', 'Толықтыру'),
  commission: tr('Комиссия сервиса', 'Сервис комиссиясы'),
  adjustment: tr('Корректировка', 'Түзету'),
}[type] || type);

export default async function renderWallet(root, ctx) {
  root.innerHTML = spinnerBlock(tr('Загружаем кошелёк…', 'Әмиян жүктелуде…'));
  let data;
  try { data = await api('/wallet'); } catch (e) {
    root.innerHTML = empty('sos', tr('Не удалось загрузить кошелёк', 'Әмиянды жүктеу мүмкін болмады'), e.message); return;
  }
  const blocked = data.balance <= 0;
  root.innerHTML = `
    <div class="grid-2 wallet-grid">
      <div class="wallet-hero">
        <div class="w-label">${tr('Баланс комиссии', 'Комиссия балансы')}</div>
        <div class="w-amount">${money(data.balance)}</div>
        <div class="w-note">${tr(`Это предоплата комиссии водителя. После поездки система списывает ${ctx.settings.commissionCity}% за город или ${ctx.settings.commissionIntercity}% за межгород. При нулевом балансе новые заказы не приходят.`, `Бұл жүргізуші комиссиясының алдын ала төлемі. Сапардан кейін жүйе қала үшін ${ctx.settings.commissionCity}%, қалааралық үшін ${ctx.settings.commissionIntercity}% ұстайды. Баланс нөлге тең болса, жаңа тапсырыстар келмейді.`)}</div>
        <div class="w-actions">
          <button class="btn btn-lg" style="background:#15130a;color:#ffd60a" data-topup>${icon('plus', 'sm')} ${tr('Пополнить', 'Толықтыру')}</button>
          <button class="btn btn-lg btn-ghost" data-topup-500>+500 ₸</button>
          <button class="btn btn-lg btn-ghost" data-topup-2000>+2 000 ₸</button>
        </div>
      </div>
      <div class="card">
        <div class="card-head" style="margin-bottom:10px"><div><div class="card-title">${icon('shield', 'sm')} ${tr('Как работает предоплата', 'Алдын ала төлем қалай жұмыс істейді')}</div><div class="card-sub">${tr('Только для водителей', 'Тек жүргізушілер үшін')}</div></div></div>
        <div class="quick-row"><div class="q-ic">${icon('wallet', 'sm')}</div><div><b>${tr('Пополнение баланса', 'Балансты толықтыру')}</b><span>${tr('Мгновенно, без скрытых сборов', 'Бірден, жасырын алымдарсыз')}</span></div></div>
        <div class="quick-row"><div class="q-ic">${icon('percent', 'sm')}</div><div><b>${tr('Комиссия после поездки', 'Сапардан кейінгі комиссия')}</b><span>${tr(`${ctx.settings.commissionCity}% город · ${ctx.settings.commissionIntercity}% межгород`, `${ctx.settings.commissionCity}% қала · ${ctx.settings.commissionIntercity}% қалааралық`)}</span></div></div>
        <div class="quick-row"><div class="q-ic">${icon('ban', 'sm')}</div><div><b>${tr('Блокировка при нуле', 'Нөлде блоктау')}</b><span>${tr('Заказы и рейсы недоступны до пополнения', 'Толықтырғанға дейін тапсырыстар мен рейстер қолжетімсіз')}</span></div></div>
        <div class="divider"></div>
        <div class="row between small"><span class="muted">${tr('Комиссия город', 'Қала комиссиясы')}</span><b>${ctx.settings.commissionCity}%</b></div>
        <div class="row between small" style="margin-top:6px"><span class="muted">${tr('Комиссия межгород', 'Қалааралық комиссия')}</span><b>${ctx.settings.commissionIntercity}%</b></div>
      </div>
    </div>

    ${blocked ? `<div class="gate" style="margin-top:18px">
      <div class="gate-icon">${icon('ban', 'lg')}</div>
      <div><b>${tr('Баланс комиссии 0 ₸ — доступ заблокирован', 'Комиссия балансы 0 ₸ — қолжетімділік блокталды')}</b><p>${tr('Пополните баланс, чтобы снова принимать заказы и публиковать рейсы.', 'Тапсырыстарды қайта қабылдау және рейстерді жариялау үшін балансты толықтырыңыз.')}</p></div>
      <button class="btn btn-primary btn-sm" data-topup>${icon('plus', 'sm')} ${tr('Пополнить', 'Толықтыру')}</button>
    </div>` : ''}

    <div class="section" style="margin-top:22px">
      <div class="section-title"><h3>${icon('history', 'sm')} ${tr('История операций', 'Операциялар тарихы')}</h3><span class="muted small">${tr(`${data.transactions.length} операций`, `${data.transactions.length} операция`)}</span></div>
      <div class="card tight">
        ${data.transactions.length ? data.transactions.map((tx) => {
          const meta = TX_META[tx.type] || { icon: 'info', tone: '', label: tx.type };
          return `<div class="tx">
            <div class="tx-ic ${meta.tone}">${icon(meta.icon, 'sm')}</div>
            <div class="grow"><b>${esc(tx.description)}</b><span>${new Date(tx.at).toLocaleString('ru-RU', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })} · ${txLabel(tx.type)}</span></div>
            <div class="amount ${tx.amount > 0 ? 'plus' : tx.amount < 0 ? 'minus' : ''}">${tx.amount > 0 ? '+' : ''}${money(tx.amount)}</div>
          </div>`;
        }).join('') : empty('history', tr('Операций пока нет', 'Әзірге операция жоқ'), tr('Пополните баланс комиссии, чтобы начать работу.', 'Жұмысты бастау үшін комиссия балансын толықтырыңыз.'))}
      </div>
    </div>`;

  bind(root, '[data-topup]', 'click', () => openTopup(ctx, 1000));
  bind(root, '[data-topup-500]', 'click', () => openTopup(ctx, 500));
  bind(root, '[data-topup-2000]', 'click', () => openTopup(ctx, 2000));
  void toast;
}
