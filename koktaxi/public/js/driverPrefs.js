import { tr } from './i18n.js';

const KEY = 'koktaxi_driver_prefs';

export const DRIVER_TARIFFS = [
  { id: 'econom', labelRu: 'Эконом', labelKk: 'Эконом', descRu: 'Городские заказы с торгом', descKk: 'Саудаласатын қалалық тапсырыстар' },
  { id: 'econom_plus', labelRu: 'Эконом+', labelKk: 'Эконом+', descRu: 'Повышенный спрос и чаевые', descKk: 'Жоғары сұраныс және чай' },
  { id: 'no_haggle', labelRu: 'Без торга', labelKk: 'Саудасыз', descRu: 'Фиксированная цена без ставок', descKk: 'Ставкасыз белгіленген баға' },
  { id: 'comfort', labelRu: 'Комфорт', labelKk: 'Комфорт', descRu: 'Авто бизнес-класса', descKk: 'Бизнес-класс көлігі' },
  { id: 'minivan', labelRu: 'Минивэн', labelKk: 'Минивэн', descRu: 'До 6 пассажиров и багаж', descKk: '6 жолаушыға дейін және жүк' },
];

export const NAVIGATORS = [
  { id: 'yandex', labelRu: 'Яндекс Карты', labelKk: 'Яндекс Карталар' },
  { id: '2gis', labelRu: '2ГИС', labelKk: '2ГИС' },
  { id: 'google', labelRu: 'Google Maps', labelKk: 'Google Maps' },
];

export const ORDER_FILTERS = [
  { id: 'all', labelRu: 'Все', labelKk: 'Барлығы' },
  { id: 'near', labelRu: 'Рядом', labelKk: 'Жақын' },
  { id: 'luggage', labelRu: 'С багажом', labelKk: 'Жүкпен' },
  { id: 'high', labelRu: 'Выгодные', labelKk: 'Тиімді' },
];

const DEFAULT_TARIFFS = Object.fromEntries(DRIVER_TARIFFS.map((t) => [t.id, true]));

export const DEFAULT_PREFS = {
  orderFilter: 'all',
  darkMode: true,
  sound: true,
  orderChain: false,
  quickAccess: true,
  navigator: 'yandex',
  tariffs: { ...DEFAULT_TARIFFS },
};

export function loadDriverPrefs() {
  try {
    const saved = JSON.parse(localStorage.getItem(KEY) || '{}');
    return {
      ...DEFAULT_PREFS,
      ...saved,
      tariffs: { ...DEFAULT_TARIFFS, ...(saved.tariffs || {}) },
    };
  } catch {
    return { ...DEFAULT_PREFS, tariffs: { ...DEFAULT_TARIFFS } };
  }
}

export function saveDriverPrefs(patch = {}) {
  const next = {
    ...loadDriverPrefs(),
    ...patch,
    tariffs: { ...loadDriverPrefs().tariffs, ...(patch.tariffs || {}) },
  };
  localStorage.setItem(KEY, JSON.stringify(next));
  applyTheme(next);
  return next;
}

export function applyTheme(prefs = loadDriverPrefs()) {
  document.body.classList.toggle('light-mode', !prefs.darkMode);
}

export function driverLevelTitle(level) {
  if (level >= 5) return tr('Легенда', 'Аңыз');
  if (level >= 4) return tr('Мастер', 'Шебер');
  if (level >= 3) return tr('Профи', 'Кәсіби');
  if (level >= 2) return tr('Опытный', 'Тәжірибелі');
  return tr('Новичок', 'Жаңадан бастаушы');
}

export function navigatorLabel(id) {
  const item = NAVIGATORS.find((n) => n.id === id) || NAVIGATORS[0];
  return tr(item.labelRu, item.labelKk);
}

export function openNavigator(order, navigatorId = loadDriverPrefs().navigator) {
  const destination = order?.to || order?.toLabel || '';
  const origin = order?.from || order?.fromLabel || '';
  const dest = encodeURIComponent(destination);
  const from = encodeURIComponent(origin);
  const url = navigatorId === '2gis'
    ? `https://2gis.kz/almaty/search/${dest}`
    : navigatorId === 'google'
      ? `https://www.google.com/maps/dir/?api=1&origin=${from}&destination=${dest}&travelmode=driving`
      : `https://yandex.kz/maps/?rtext=${from}~${dest}&rtt=auto`;
  window.open(url, '_blank', 'noopener');
}
