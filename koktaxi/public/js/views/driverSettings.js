import { icon, esc, toast, bind, modal } from '../ui.js';
import { tr, applyI18n } from '../i18n.js';
import {
  loadDriverPrefs, saveDriverPrefs, applyTheme, DRIVER_TARIFFS, NAVIGATORS, ORDER_FILTERS,
} from '../driverPrefs.js';

export default async function renderDriverSettings(root, ctx) {
  let prefs = loadDriverPrefs();
  let tab = 'tariffs';

  const draw = () => {
    root.innerHTML = `
      <div class="driver-settings-page">
        <div class="driver-settings-head">
          <div>
            <div class="eyebrow">${tr('Рабочее место водителя', 'Жүргізуші жұмыс орны')}</div>
            <h2>${tr('Настройки', 'Параметрлер')}</h2>
            <p>${tr('Тарифы, автомобиль, фильтры заказов и навигатор. Изменения сохраняются автоматически.', 'Тарифтер, көлік, тапсырыс сүзгілері және навигатор. Өзгерістер автоматты түрде сақталады.')}</p>
          </div>
          <span class="pill yellow">${icon('settings', 'sm')} ${tr('Водитель', 'Жүргізуші')}</span>
        </div>

        <div class="settings-tabs" role="tablist">
          <button class="settings-tab ${tab === 'tariffs' ? 'active' : ''}" data-tab="tariffs">${icon('car', 'sm')} ${tr('Тарифы', 'Тарифтер')}</button>
          <button class="settings-tab ${tab === 'orders' ? 'active' : ''}" data-tab="orders">${icon('list', 'sm')} ${tr('Заказы', 'Тапсырыстар')}</button>
        </div>

        ${tab === 'tariffs' ? tariffsPanel(ctx, prefs) : ordersPanel(prefs)}
      </div>`;

    bind(root, '[data-tab]', 'click', (e) => { tab = e.currentTarget.dataset.tab; draw(); });
    if (tab === 'tariffs') {
      bind(root, '[data-tariff]', 'click', (e) => {
        const id = e.currentTarget.dataset.tariff;
        prefs = saveDriverPrefs({ tariffs: { [id]: !prefs.tariffs[id] } });
        e.currentTarget.classList.toggle('on', prefs.tariffs[id]);
        e.currentTarget.setAttribute('aria-checked', String(prefs.tariffs[id]));
        toast(tr('Класс тарифа обновлён', 'Тариф класы жаңартылды'), 'success');
      });
      bind(root, '[data-choose-car]', 'click', () => chooseCar(ctx));
    } else {
      bind(root, '[data-filter]', 'click', (e) => {
        prefs = saveDriverPrefs({ orderFilter: e.currentTarget.dataset.filter });
        root.querySelectorAll('[data-filter]').forEach((b) => b.classList.toggle('active', b.dataset.filter === prefs.orderFilter));
      });
      bind(root, '[data-pref]', 'click', (e) => {
        const key = e.currentTarget.dataset.pref;
        prefs = saveDriverPrefs({ [key]: !prefs[key] });
        e.currentTarget.classList.toggle('on', prefs[key]);
        e.currentTarget.setAttribute('aria-checked', String(prefs[key]));
        if (key === 'darkMode') applyTheme(prefs);
        toast(tr('Настройка сохранена', 'Параметр сақталды'), 'success');
      });
      bind(root, '[data-navigator]', 'change', (e) => {
        prefs = saveDriverPrefs({ navigator: e.currentTarget.value });
        toast(tr('Навигатор изменён', 'Навигатор өзгертілді'), 'success');
      });
    }
    applyI18n(root);
  };

  draw();
}

function tariffsPanel(ctx, prefs) {
  return `
    <div class="settings-panel">
      <div class="settings-panel-head">
        <div><h3>${tr('Классы тарифов', 'Тариф кластары')}</h3><p>${tr('Выберите, какие заказы показывать в ленте.', 'Лентада қандай тапсырыстарды көрсететінін таңдаңыз.')}</p></div>
        <span class="pill green">${icon('check', 'sm')} ${tr('Сохранено', 'Сақталды')}</span>
      </div>
      <div class="settings-list">
        ${DRIVER_TARIFFS.map((t) => `<div class="settings-row">
          <div class="settings-row-icon">${icon(t.id === 'no_haggle' ? 'lock' : 'car', 'sm')}</div>
          <div class="grow"><b>${tr(t.labelRu, t.labelKk)}</b><span>${tr(t.descRu, t.descKk)}</span></div>
          <button class="switch ${prefs.tariffs[t.id] ? 'on' : ''}" data-tariff="${t.id}" role="switch" aria-checked="${prefs.tariffs[t.id]}"><span></span></button>
        </div>`).join('')}
      </div>

      <div class="settings-panel-head" style="margin-top:24px">
        <div><h3>${tr('Автомобиль', 'Көлік')}</h3><p>${tr('Авто, которое видят пассажиры.', 'Жолаушылар көретін көлік.')}</p></div>
      </div>
      <div class="car-select-card">
        <div class="car-select-visual">${icon('car', 'lg')}</div>
        <div class="grow">
          <small>${tr('Текущее авто', 'Ағымдағы көлік')}</small>
          <b>${esc(ctx.me.car?.model || tr('Не указано', 'Көрсетілмеген'))}</b>
          <span>${esc(ctx.me.car?.color || '')}${ctx.me.car?.color && ctx.me.car?.plate ? ' · ' : ''}${esc(ctx.me.car?.plate || '')}</span>
        </div>
        <button class="btn btn-sm btn-soft" data-choose-car>${icon('edit', 'sm')} ${tr('Выбрать авто', 'Көлік таңдау')}</button>
      </div>
    </div>`;
}

function ordersPanel(prefs) {
  return `
    <div class="settings-panel">
      <div class="settings-panel-head">
        <div><h3>${tr('Фильтр входящих заказов', 'Кіріс тапсырыстарының сүзгісі')}</h3><p>${tr('Лента будет показывать только подходящие заказы.', 'Лента тек сәйкес тапсырыстарды көрсетеді.')}</p></div>
      </div>
      <div class="driver-filter-chips">
        ${ORDER_FILTERS.map((f) => `<button class="chip ${prefs.orderFilter === f.id ? 'active' : ''}" data-filter="${f.id}">${tr(f.labelRu, f.labelKk)}</button>`).join('')}
      </div>

      <div class="settings-list" style="margin-top:20px">
        ${prefRow('darkMode', prefs.darkMode, 'moon', tr('Тёмный режим', 'Қараңғы режим'), tr('Тёмная тема интерфейса водителя', 'Жүргізуші интерфейсінің қараңғы тақырыбы'))}
        ${prefRow('sound', prefs.sound, 'volume', tr('Звуки в ленте', 'Лентадағы дыбыстар'), tr('Звуковой сигнал при новом заказе', 'Жаңа тапсырыста дыбыс сигналы'))}
        ${prefRow('orderChain', prefs.orderChain, 'link', tr('Цепочка заказов', 'Тапсырыстар тізбегі'), tr('После поездки сразу открывать ленту заказов', 'Сапардан кейін тапсырыстар лентасын бірден ашу'))}
        ${prefRow('quickAccess', prefs.quickAccess, 'sparkles', tr('Кнопка быстрого перехода', 'Жылдам өту батырмасы'), tr('Плавающая кнопка «Заказы» на карте', 'Картадағы «Тапсырыстар» қалқымалы батырмасы'))}
      </div>

      <div class="settings-panel-head" style="margin-top:24px">
        <div><h3>${tr('Навигатор', 'Навигатор')}</h3><p>${tr('Приложение для построения маршрута к клиенту.', 'Клиентке маршрут құру қолданбасы.')}</p></div>
      </div>
      <div class="settings-select-row">
        <div class="settings-row-icon">${icon('navigation', 'sm')}</div>
        <div class="grow"><b>${tr('Открывать маршрут в', 'Маршрутты ашу')}</b><span>${tr('Кнопка навигатора есть в карточке заказа', 'Навигатор батырмасы тапсырыс картасында бар')}</span></div>
        <select class="input settings-select" data-navigator>
          ${NAVIGATORS.map((n) => `<option value="${n.id}" ${prefs.navigator === n.id ? 'selected' : ''}>${tr(n.labelRu, n.labelKk)}</option>`).join('')}
        </select>
      </div>
      <div class="hint" style="margin-top:12px">${tr('Настройки сохраняются в этом браузере и применяются сразу.', 'Параметрлер осы браузерде сақталады және бірден қолданылады.')}</div>
    </div>`;
}

function prefRow(key, on, iconName, title, desc) {
  return `<div class="settings-row">
    <div class="settings-row-icon">${icon(iconName, 'sm')}</div>
    <div class="grow"><b>${title}</b><span>${desc}</span></div>
    <button class="switch ${on ? 'on' : ''}" data-pref="${key}" role="switch" aria-checked="${on}"><span></span></button>
  </div>`;
}

function chooseCar(ctx) {
  modal({
    title: tr('Выбрать авто', 'Көлік таңдау'),
    subtitle: tr('Авто, которое видят пассажиры', 'Жолаушылар көретін көлік'),
    iconName: 'car',
    size: 'narrow',
    body: `
      <div class="car-choice selected">
        <div class="car-select-visual">${icon('car', 'lg')}</div>
        <div class="grow"><small>${tr('Текущее авто', 'Ағымдағы көлік')}</small><b>${esc(ctx.me.car?.model || tr('Не указано', 'Көрсетілмеген'))}</b><span>${esc(ctx.me.car?.color || '')}${ctx.me.car?.color && ctx.me.car?.plate ? ' · ' : ''}${esc(ctx.me.car?.plate || '')}</span></div>
        <span class="pill green">${icon('check', 'sm')} ${tr('Выбрано', 'Таңдалды')}</span>
      </div>
      <div class="notice yellow" style="margin-top:14px">${icon('info', 'sm')}<div>${tr('Чтобы добавить или изменить автомобиль, откройте профиль.', 'Көлікті қосу немесе өзгерту үшін профильді ашыңыз.')}</div></div>
      <div class="modal-foot" style="padding:20px 0 0">
        <button class="btn btn-ghost" data-modal-close>${tr('Отмена', 'Болдырмау')}</button>
        <a class="btn btn-primary" href="#/profile" data-modal-close>${icon('edit', 'sm')} ${tr('Изменить в профиле', 'Профильде өзгерту')}</a>
      </div>`,
  });
}
