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

const pluralRu = (n, one, few, many) => {
  const abs = Math.abs(Number(n) || 0);
  const mod10 = abs % 10;
  const mod100 = abs % 100;
  if (mod10 === 1 && mod100 !== 11) return one;
  if (mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14)) return few;
  return many;
};
const operationsWord = (n) => tr(`${n} ${pluralRu(n, 'операция', 'операции', 'операций')}`, `${n} операция`);


export default async function renderWallet(root, ctx) {
  root.innerHTML = spinnerBlock(tr('Загружаем кошелёк…', 'Әмиян жүктелуде…'));
  let data;
  try { data = await api('/wallet'); } catch (e) {
    root.innerHTML = empty('sos', tr('Не удалось загрузить кошелёк', 'Әмиянды жүктеу мүмкін болмады'), e.message); return;
  }
  const blocked = data.balance <= 0;
  const stats = ctx.me.driverStats || { completedTrips: 0, progress: 0 };
  const bonus = stats.bonus ?? ctx.me.bonus ?? 0;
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
      <div class="stack">
      <div class="card">
        <div class="card-head" style="margin-bottom:10px"><div><div class="card-title">${icon('shield', 'sm')} ${tr('Как работает предоплата', 'Алдын ала төлем қалай жұмыс істейді')}</div><div class="card-sub">${tr('Только для водителей', 'Тек жүргізушілер үшін')}</div></div></div>
        <div class="quick-row"><div class="q-ic">${icon('wallet', 'sm')}</div><div><b>${tr('Пополнение баланса', 'Балансты толықтыру')}</b><span>${tr('Мгновенно, без скрытых сборов', 'Бірден, жасырын алымдарсыз')}</span></div></div>
        <div class="quick-row"><div class="q-ic">${icon('percent', 'sm')}</div><div><b>${tr('Комиссия после поездки', 'Сапардан кейінгі комиссия')}</b><span>${tr(`${ctx.settings.commissionCity}% город · ${ctx.settings.commissionIntercity}% межгород`, `${ctx.settings.commissionCity}% қала · ${ctx.settings.commissionIntercity}% қалааралық`)}</span></div></div>
        <div class="quick-row"><div class="q-ic">${icon('ban', 'sm')}</div><div><b>${tr('Блокировка при нуле', 'Нөлде блоктау')}</b><span>${tr('Заказы и рейсы недоступны до пополнения', 'Толықтырғанға дейін тапсырыстар мен рейстер қолжетімсіз')}</span></div></div>
        <div class="divider"></div>
        <div class="row between small"><span class="muted">${tr('Комиссия город', 'Қала комиссиясы')}</span><b>${ctx.settings.commissionCity}%</b></div>
        <div class="row between small" style="margin-top:6px"><span class="muted">${tr('Комиссия межгород', 'Қалааралық комиссия')}</span><b>${ctx.settings.commissionIntercity}%</b></div>
      </div>
      <div class="card wallet-bonus-card">
        <div class="card-head" style="margin-bottom:8px">
          <div><div class="card-title">${icon('gift', 'sm')} ${tr('Бонусы', 'Бонустар')}</div><div class="card-sub">${tr('За поездки и активность', 'Сапарлар мен белсенділік үшін')}</div></div>
          <span class="pill yellow">${money(bonus)}</span>
        </div>
        <div class="w-note">${tr('Бонусы начисляются за выполненные заказы и серии поездок. 1 бонус = 1 ₸, списываются вместе с комиссией.', 'Бонустар орындалған тапсырыстар мен сапарлар сериясы үшін есептеледі. 1 бонус = 1 ₸, комиссиямен бірге есептен шығады.')}</div>
        <div class="bonus-progress"><span style="width:${Math.min(100, (stats.completedTrips % 5) * 20)}%"></span></div>
        <div class="tiny muted">${tr(`Ещё ${Math.max(0, 5 - (stats.completedTrips % 5))} ${pluralRu(Math.max(0, 5 - (stats.completedTrips % 5)), 'поездка', 'поездки', 'поездок')} до следующего бонуса`, `Келесі бонусқа дейін ${Math.max(0, 5 - (stats.completedTrips % 5))} сапар`)}</div>
      </div>
      </div>
    </div>

    <div class="notice wallet-warning" style="margin-top:18px;border-color:rgba(255,95,102,.28);background:var(--red-soft);color:#ffc0c3">
      ${icon('ban', 'sm')}
      <div><b>${tr('Ценовой сговор запрещён.', 'Баға сөз байласуына тыйым салынған.')}</b> ${tr('Не согласовывайте цены с другими водителями и не координируйте ставки. За нарушение — блокировка аккаунта.', 'Басқа жүргізушілермен бағаны келіспеңіз және ставкаларды үйлестірмеңіз. Бұзушылық үшін аккаунт блокталады.')}</div>
    </div>

    <div class="section" style="margin-top:22px">
      <div class="section-title"><h3>${icon('credit-card', 'sm')} ${tr('Способы оплаты', 'Төлем әдістері')}</h3><span class="muted small">${tr('Пассажир платит напрямую', 'Жолаушы тікелей төлейді')}</span></div>
      <div class="grid-2 payment-grid">
        <div class="card tight payment-method"><div class="q-ic">${icon('wallet', 'sm')}</div><div><b>${tr('Наличные', 'Қолма-қол')}</b><span>${tr('Пассажир передаёт сумму водителю после поездки', 'Жолаушы сапардан кейін соманы жүргізушіге береді')}</span></div></div>
        <div class="card tight payment-method"><div class="q-ic">${icon('credit-card', 'sm')}</div><div><b>${tr('Перевод на карту', 'Картаға аударым')}</b><span>${tr('Kaspi или банковский перевод по договорённости', 'Kaspi немесе банк аударымы келісім бойынша')}</span></div></div>
      </div>
      <div class="hint" style="margin-top:8px">${tr('KokTaxi не принимает деньги пассажира. Комиссия списывается только с баланса водителя.', 'KokTaxi жолаушы ақшасын қабылдамайды. Комиссия тек жүргізуші балансынан алынады.')}</div>
    </div>

    ${blocked ? `<div class="gate" style="margin-top:18px">
      <div class="gate-icon">${icon('ban', 'lg')}</div>
      <div><b>${tr('Баланс комиссии 0 ₸ — доступ заблокирован', 'Комиссия балансы 0 ₸ — қолжетімділік блокталды')}</b><p>${tr('Пополните баланс, чтобы снова принимать заказы и публиковать рейсы.', 'Тапсырыстарды қайта қабылдау және рейстерді жариялау үшін балансты толықтырыңыз.')}</p></div>
      <button class="btn btn-primary btn-sm" data-topup>${icon('plus', 'sm')} ${tr('Пополнить', 'Толықтыру')}</button>
    </div>` : ''}

    <div class="section" style="margin-top:22px">
      <div class="section-title"><h3>${icon('history', 'sm')} ${tr('История операций', 'Операциялар тарихы')}</h3><span class="muted small">${operationsWord(data.transactions.length)}</span></div>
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
