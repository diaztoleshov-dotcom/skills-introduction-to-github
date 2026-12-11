import fs from 'node:fs';
import path from 'node:path';
import puppeteer from 'puppeteer-core';

const BASE = process.env.BASE_URL || 'http://localhost:12000';
const OUT = path.resolve('public/screenshots');
fs.mkdirSync(OUT, { recursive: true });

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const normalize = (phone) => phone.replace(/[^\d+]/g, '');

async function api(pathname, { method = 'GET', body, token } = {}) {
  const res = await fetch(`${BASE}/api${pathname}`, {
    method,
    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = await res.json().catch(() => ({}));
  return { status: res.status, data };
}

async function smsCode(phone, purpose = 'login') {
  let req = await api('/auth/sms/request', { method: 'POST', body: { phone, purpose } });
  if (req.status === 429) {
    await sleep((req.data.retryAfter || 45) * 1000 + 500);
    req = await api('/auth/sms/request', { method: 'POST', body: { phone, purpose } });
  }
  if (req.status !== 200) throw new Error(`SMS request failed: ${req.status}`);
  const out = await api(`/auth/sms/outbox?phone=${encodeURIComponent(normalize(phone))}`);
  return out.data.messages.find((m) => m.phone === normalize(phone) && m.purpose === purpose).code;
}

async function login(phone) {
  const code = await smsCode(phone, 'login');
  const { data } = await api('/auth/login', { method: 'POST', body: { phone, code } });
  return data;
}

const admin = await login('+7 900 000-00-01');
await api('/admin/reset', { method: 'POST', token: admin.token });
const passenger = await login('+7 900 111-22-33');
const driver = await login('+7 900 222-33-44');
await api('/city/requests/r_active/cancel', { method: 'POST', token: passenger.token });

const browser = await puppeteer.launch({
  executablePath: '/usr/bin/chromium',
  headless: 'new',
  args: ['--no-sandbox', '--disable-setuid-sandbox', '--disable-dev-shm-usage', '--hide-scrollbars', '--force-color-profile=srgb', '--lang=ru-RU'],
  defaultViewport: { width: 390, height: 844, deviceScaleFactor: 2 },
});
const context = browser.defaultBrowserContext();
await context.overridePermissions(BASE, ['camera', 'geolocation']);
const page = await browser.newPage();
await page.setGeolocation({ latitude: 43.2389, longitude: 76.8897 });
const errors = [];
page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
page.on('console', (m) => { if (m.type() === 'error') errors.push(`console: ${m.text()}`); });

const shots = [];
async function shot(name, caption) {
  await sleep(600);
  await page.screenshot({ path: path.join(OUT, `${name}.png`) });
  shots.push({ file: `${name}.png`, caption });
}

async function waitView() {
  await page.waitForFunction(() => {
    const v = document.querySelector('#view');
    return v && v.children.length > 0 && !v.querySelector('.spinner');
  }, { timeout: 20000 });
  await sleep(1000);
}

async function openAs(user, hash, lang = 'ru') {
  await page.goto(`${BASE}/css/styles.css`, { waitUntil: 'domcontentloaded' });
  await page.evaluate(({ token, lang }) => {
    localStorage.setItem('koktaxi_token', token);
    localStorage.setItem('koktaxi_lang', lang);
    localStorage.removeItem('koktaxi_driver_prefs');
    sessionStorage.clear();
  }, { token: user.token, lang });
  await page.goto(`${BASE}/?t=${Date.now()}${hash}`, { waitUntil: 'networkidle0' });
  await waitView();
}

async function overflow() {
  return page.evaluate(() => ({
    body: document.body.scrollWidth,
    doc: document.documentElement.scrollWidth,
    inner: window.innerWidth,
  }));
}

// 1. Driver home: map, radar, stats
await openAs(driver, '#/city');
await page.waitForSelector('.driver-stats-card', { timeout: 15000 });
await shot('drv-01-home', 'Главный экран водителя: карта, пульсирующий радар и блок статистики — уровень, доход, бонусы, баланс');
console.log('home widths', await overflow());

// 2. Order feed
await openAs(driver, '#/orders');
await page.waitForSelector('.driver-order-card', { timeout: 15000 });
await shot('drv-02-orders', 'Лента заказов: расстояние, маршрут, стоимость в ₸, багаж и крупные кнопки «Принять» / «Предложить свою цену»');
await page.evaluate(() => window.scrollTo(0, 700));
await sleep(500);
await shot('drv-02b-orders-actions', 'Карточка заказа: крупные кнопки «Принять» и «Предложить свою цену», багаж и навигатор');
await page.evaluate(() => window.scrollTo(0, 0));
console.log('orders widths', await overflow());

// 3. Counter-offer modal
await page.click('[data-counter]');
await page.waitForSelector('.modal', { timeout: 10000 });
await shot('drv-03-bid', 'Предложение своей цены: сумма, время подачи, комментарий и комиссия с баланса');
await page.keyboard.press('Escape');
await sleep(500);

// 4. Wallet
await openAs(driver, '#/wallet');
await page.waitForSelector('.wallet-hero', { timeout: 15000 });
await shot('drv-04-wallet', 'Кошелёк: баланс в тенге, «Пополнить», бонусы, предупреждение о ценовом сговоре и способы оплаты');
await page.evaluate(() => window.scrollTo(0, 700));
await sleep(500);
await shot('drv-04b-wallet-bonus', 'Кошелёк (низ): бонусы, запрет ценового сговора и способы оплаты — наличные и перевод на карту');
await page.evaluate(() => window.scrollTo(0, 0));
console.log('wallet widths', await overflow());

// 5. Settings — tariffs
await openAs(driver, '#/settings');
await page.waitForSelector('.settings-tabs', { timeout: 15000 });
await shot('drv-05-settings-tariffs', 'Настройки · Тарифы: классы «Эконом», «Без торга» и другие, выбор автомобиля');
await page.evaluate(() => window.scrollTo(0, 760));
await sleep(500);
await shot('drv-05b-settings-car', 'Настройки · Тарифы (низ): выбор автомобиля, который видят пассажиры');
await page.evaluate(() => window.scrollTo(0, 0));
console.log('settings widths', await overflow());

// 6. Settings — orders
await page.click('[data-tab="orders"]');
await page.waitForSelector('[data-pref="darkMode"]', { timeout: 10000 });
await shot('drv-06-settings-orders', 'Настройки · Заказы: фильтр входящих, тёмный режим, звуки, цепочка заказов, быстрый переход и навигатор');
await page.evaluate(() => window.scrollTo(0, 620));
await sleep(500);
await shot('drv-06b-settings-navigator', 'Настройки · Заказы (низ): выбор навигатора — Яндекс Карты, 2ГИС или Google Maps');
await page.evaluate(() => window.scrollTo(0, 0));

// 7. Light theme
await page.click('[data-pref="darkMode"]');
await page.evaluate(() => window.scrollTo(0, 0));
await sleep(700);
await shot('drv-07-light', 'Светлая тема водительского приложения');
await page.click('[data-pref="darkMode"]');
await sleep(500);

// 8. Kazakh home
await openAs(driver, '#/city', 'kk');
await page.waitForSelector('.driver-stats-card', { timeout: 15000 });
await shot('drv-08-home-kk', 'Басты экран қазақша: карта, радар және жүргізуші статистикасы');
console.log('kk widths', await overflow());

// 9. Side menu
await page.evaluate(() => document.querySelector('.map-top [data-menu-toggle]').click());
await sleep(700);
await shot('drv-09-menu', 'Боковое меню: главная, заказы, кошелёк, настройки и остальные разделы');

// 10. Left sidebar on tablet / small laptop
const tablet = await browser.newPage();
await tablet.setViewport({ width: 800, height: 900, deviceScaleFactor: 1 });
await tablet.goto(`${BASE}/css/styles.css`, { waitUntil: 'domcontentloaded' });
await tablet.evaluate(({ token }) => {
  localStorage.setItem('koktaxi_token', token);
  localStorage.setItem('koktaxi_lang', 'ru');
  localStorage.removeItem('koktaxi_driver_prefs');
  sessionStorage.clear();
}, { token: driver.token });
await tablet.goto(`${BASE}/?t=${Date.now()}#/city`, { waitUntil: 'networkidle0' });
await tablet.waitForSelector('.map-top [data-menu-toggle]', { timeout: 15000 });
await tablet.click('.map-top [data-menu-toggle]');
await sleep(700);
await tablet.screenshot({ path: path.join(OUT, 'drv-10-menu-tablet.png') });
shots.push({ file: 'drv-10-menu-tablet.png', caption: 'Левое боковое меню на планшете: тот же список и порядок, что и на мобильном' });
await tablet.close();

console.log(`Captured ${shots.length} screenshots`);
console.log('Browser errors:', errors.length ? errors.slice(0, 10) : 'none');
await browser.close();

const cards = shots.map((s) => `    <figure class="shot">
      <a href="./${s.file}" target="_blank" rel="noopener"><img src="./${s.file}" alt="${s.caption}" loading="lazy" /></a>
      <figcaption>${s.caption}</figcaption>
    </figure>`).join('\n');

const gallery = `<!doctype html>
<html lang="ru"><head><meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<title>KokTaxi · водительское приложение</title>
<style>
  :root { color-scheme: dark; --bg:#0b0d11; --panel:#151a22; --line:rgba(255,255,255,.1); --text:#f3f5f8; --muted:#98a1b2; --yellow:#ffd60a; }
  * { box-sizing: border-box; }
  body { margin:0; background: radial-gradient(900px 500px at 80% 0%, rgba(255,214,10,.12), transparent 60%), var(--bg); color:var(--text); font:15px/1.5 -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; padding:34px 18px 60px; }
  header { max-width:1120px; margin:0 auto 28px; }
  h1 { font-size:clamp(28px,5vw,44px); line-height:1.05; letter-spacing:-1.4px; margin:0 0 10px; max-width:780px; }
  header p { color:var(--muted); max-width:760px; margin:0; }
  .grid { max-width:1120px; margin:0 auto; display:grid; grid-template-columns:repeat(auto-fill,minmax(250px,1fr)); gap:22px; align-items:start; }
  .shot { margin:0; background:var(--panel); border:1px solid var(--line); border-radius:18px; padding:10px; }
  .shot img { display:block; width:100%; height:auto; border-radius:12px; background:#0b0d11; }
  .shot figcaption { color:var(--muted); font-size:12px; line-height:1.4; padding:10px 4px 3px; }
  .shot a { display:block; }
</style></head>
<body>
<header>
  <h1>KokTaxi: водительское приложение</h1>
  <p>Карта с радаром поиска клиентов, статистика уровня и доходов, лента заказов с ценой в тенге, кошелёк с бонусами и настройки тарифов и заказов. Мобильный интерфейс 390 px, русский и қазақша.</p>
</header>
<main class="grid">
${cards}
</main>
</body></html>`;
fs.writeFileSync(path.join(OUT, 'driver.html'), gallery);
console.log('Gallery written to public/screenshots/driver.html');
