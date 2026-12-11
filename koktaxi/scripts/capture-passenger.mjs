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

let admin = await login('+7 900 000-00-01');
await api('/admin/reset', { method: 'POST', token: admin.token });
admin = await login('+7 900 000-00-01');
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
  await sleep(500);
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
    localStorage.removeItem('koktaxi_recent_addresses');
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

async function gotoCheckout() {
  await page.click('[data-open-route]');
  await sleep(700);
  await page.click('[data-suggest="0"]');
  await sleep(500);
  await page.click('[data-route-done]');
  await sleep(800);
}

// 1. Home map screen
await openAs(passenger, '#/city');
await shot('pf-01-home', 'Главный экран пассажира: карта, место посадки, тарифы, «Куда и за сколько?» и недавние адреса');
console.log('home widths', await overflow());

// 2. Route screen
await page.click('[data-open-route]');
await sleep(700);
await shot('pf-02-route', 'Экран «Ваш маршрут»: Откуда/Куда, выбор точки на карте, Рекомендуемые/Сохранённые');
console.log('route widths', await overflow());

// 3. Checkout screen
await page.click('[data-suggest="0"]');
await sleep(500);
await page.click('[data-route-done]');
await sleep(800);
await page.click('[data-add-point]');
await sleep(300);
await page.type('#pf-extra', 'Медеу, каток');
await page.type('#pf-entrance', '2 подъезд');
await page.type('#pf-promo', 'KOK2026');
await page.click('[data-pay="transfer"]');
await page.click('.pf-luggage');
await sleep(400);
await page.evaluate(() => { const el = document.querySelector('.pf-scroll'); if (el) el.scrollTop = 0; });
await sleep(300);
await shot('pf-03-checkout', 'Оформление: маршрут A→B, доп. точка и подъезд, промокод, багаж, тариф и цена в ₸');
await page.evaluate(() => { const el = document.querySelector('.pf-scroll'); if (el) el.scrollTop = el.scrollHeight; });
await sleep(300);
await shot('pf-03b-checkout-bottom', 'Оформление (низ): автопринятие предложения, наличные / перевод на Kaspi и кнопка «Найти водителя»');
console.log('checkout widths', await overflow());

// 4. Searching screen with a driver bid and a 0:53 timer
await page.click('[data-find]');
await page.waitForSelector('.pf-search', { timeout: 15000 });
await sleep(900);
const mine = await api('/city/requests', { token: passenger.token });
const request = mine.data.mine.find((r) => r.status === 'open');
if (!request) throw new Error('Open request not found after submit');
await api(`/city/requests/${request.id}/bids`, {
  method: 'POST', token: driver.token,
  body: { price: request.offeredPrice, etaMin: 4, comment: 'Буду через 4 минуты' },
});
await page.evaluate(() => {
  const key = 'koktaxi_passenger_flow';
  const flow = JSON.parse(sessionStorage.getItem(key) || '{}');
  flow.searchStartedAt = Date.now() - 53000;
  sessionStorage.setItem(key, JSON.stringify(flow));
});
await page.reload({ waitUntil: 'networkidle0' });
await waitView();
await page.waitForSelector('.pf-search', { timeout: 15000 });
await sleep(6500);
await page.evaluate(() => {
  const key = 'koktaxi_passenger_flow';
  const flow = JSON.parse(sessionStorage.getItem(key) || '{}');
  flow.searchStartedAt = Date.now() - 53000;
  sessionStorage.setItem(key, JSON.stringify(flow));
  const el = document.getElementById('pf-timer');
  if (el) el.textContent = '0:53';
});
await sleep(120);
await shot('pf-04-searching', 'Поиск водителя: карта, «Ищем водителей…», таймер 0:53, ±50 ₸, «Поднять цену», автопринятие и отмена');
console.log('searching widths', await overflow());

// 5. Kazakh home and checkout
await api(`/city/requests/${request.id}/cancel`, { method: 'POST', token: passenger.token });
await openAs(passenger, '#/city', 'kk');
await shot('pf-05-home-kk', 'Басты экран қазақша: карта, отырғызу орны, тарифтер және соңғы мекенжайлар');
await gotoCheckout();
await shot('pf-06-checkout-kk', 'Сапарды рәсімдеу қазақша: маршрут, тариф, баға және Kaspi-ге аударым');
console.log('kk widths', await overflow());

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
<title>KokTaxi · пассажирский поток</title>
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
  <h1>KokTaxi: пассажирский поток</h1>
  <p>Карта с местом посадки и тарифами, экран маршрута, оформление с ценой в KZT и экран поиска водителя. Мобильный интерфейс 390 px, русский и қазақша.</p>
</header>
<main class="grid">
${cards}
</main>
</body></html>`;
fs.writeFileSync(path.join(OUT, 'passenger.html'), gallery);
console.log('Gallery written to public/screenshots/passenger.html');
