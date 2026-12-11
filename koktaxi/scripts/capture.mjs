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
const freshDriver = await login('+7 900 333-44-55');

const request = await api('/city/requests', {
  method: 'POST', token: passenger.token,
  body: {
    from: 'ул. Абая, 10', to: 'Кок-Тобе', offeredPrice: 1800, passengers: 1, luggage: 1,
    pickup: { lat: 43.2389, lng: 76.8897 }, pickupLabel: 'ул. Абая, 10',
    drop: { lat: 43.1326, lng: 76.9786 }, dropLabel: 'Кок-Тобе',
    paymentMethod: 'transfer', comment: 'Буду у подъезда',
  },
});
const bid = await api(`/city/requests/${request.data.request.id}/bids`, {
  method: 'POST', token: driver.token, body: { price: 1800, etaMin: 4 },
});
await api(`/city/requests/${request.data.request.id}/accept`, {
  method: 'POST', token: passenger.token, body: { bidId: bid.data.bid.id },
});
const chats = await api('/chats', { token: passenger.token });
const chatId = chats.data.chats.find((c) => c.ref?.type === 'city' && c.ref?.id === request.data.request.id)?.id;
if (chatId) {
  await api(`/chats/${chatId}/messages`, { method: 'POST', token: passenger.token, body: { text: 'Здравствуйте! Я у подъезда, жду вас.' } });
  await api(`/chats/${chatId}/messages`, { method: 'POST', token: driver.token, body: { text: 'Добрый день! Уже подъезжаю, буду через 4 минуты.' } });
}

const browser = await puppeteer.launch({
  executablePath: '/usr/bin/chromium',
  headless: 'new',
  args: [
    '--no-sandbox', '--disable-setuid-sandbox', '--disable-dev-shm-usage',
    '--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream',
    '--hide-scrollbars', '--force-color-profile=srgb', '--lang=ru-RU',
  ],
  defaultViewport: { width: 390, height: 844, deviceScaleFactor: 2 },
});
const context = browser.defaultBrowserContext();
await context.overridePermissions(BASE, ['camera']);
const page = await browser.newPage();
const errors = [];
page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
page.on('console', (m) => { if (m.type() === 'error') errors.push(`console: ${m.text()}`); });

const shots = [];
async function shot(name, caption, { fullPage = false } = {}) {
  await sleep(500);
  const file = `${name}.png`;
  await page.screenshot({ path: path.join(OUT, file), fullPage });
  shots.push({ file, caption });
}

async function waitView() {
  await page.waitForFunction(() => {
    const v = document.querySelector('#view');
    return v && v.children.length > 0 && !v.querySelector('.spinner');
  }, { timeout: 20000 });
  await sleep(1200);
}

async function openAs(user, hash) {
  await page.goto(`${BASE}/css/styles.css`, { waitUntil: 'domcontentloaded' });
  await page.evaluate((token) => {
    localStorage.setItem('koktaxi_token', token);
    localStorage.setItem('koktaxi_lang', 'ru');
    sessionStorage.clear();
  }, user.token);
  await page.goto(`${BASE}/?t=${Date.now()}${hash}`, { waitUntil: 'networkidle0' });
  await waitView();
}

// 1. Auth screens
await page.goto(`${BASE}/?t=${Date.now()}`, { waitUntil: 'networkidle0' });
await page.evaluate(() => { localStorage.clear(); sessionStorage.clear(); });
await page.reload({ waitUntil: 'networkidle0' });
await sleep(600);
await shot('01-auth-login', 'Вход по номеру телефона · SMS-код, без пароля');

await page.type('#login-phone', '+7 900 555-66-77');
await page.click('#login-btn');
await page.waitForSelector('#login-code', { visible: true, timeout: 8000 });
await sleep(700);
await shot('02-auth-code', 'Подтверждение номера одноразовым SMS-кодом');

await page.click('[data-tab="register"]');
await sleep(600);
await shot('03-auth-register', 'Регистрация пассажира: ФИО, телефон, дата рождения и фото');

// 2. Passenger city
await openAs(passenger, '#/city');
await shot('04-city-passenger', 'Главный экран: карта Алматы и активная поездка');
await page.evaluate(() => { const el = document.querySelector('.sheet-body'); if (el) el.scrollTop = 0; });
await sleep(500);
await shot('05-city-passenger-sheet', 'Активная поездка: водитель, маршрут, чат, звонок и SOS');
await page.click('[data-sos]');
await sleep(700);
await shot('06-sos', 'Тревожная кнопка SOS с подтверждением');
await page.keyboard.press('Escape');
await sleep(400);

// 3. Driver city
await openAs(driver, '#/city');
await shot('07-city-driver', 'Режим водителя: карта с радаром, статистика уровня и заказы рядом');
await openAs(driver, '#/orders');
await shot('08-city-driver-orders', 'Водитель: лента заказов с ценой в ₸, багажом и кнопками «Принять» / «Предложить свою цену»');

// 4. Intercity
await openAs(passenger, '#/intercity');
await shot('09-intercity', 'Межгород: фиксированные цены, дата, места и багаж', { fullPage: true });

// 5. Chat
await openAs(passenger, `#/chats/${chatId}`);
await shot('10-chat', 'Встроенный чат пассажира и водителя');

// 6. Wallet
await openAs(driver, '#/wallet');
await shot('11-wallet', 'Баланс водителя: комиссия, пополнение и история');

// 7. Verification camera
await openAs(freshDriver, '#/verification');
await shot('12-verification', 'Обязательная верификация водителя через камеру');
await page.click('[data-verify-start]');
await sleep(1600);
await shot('13-camera', 'Камера: паспорт, права, авто и селфи');
await page.keyboard.press('Escape');

// 8. Admin
await openAs(admin, '#/admin');
await shot('14-admin', 'Админ-панель: комиссия по режимам и очереди');

// 9. Menu and Kazakh
await openAs(passenger, '#/city');
await page.click('.map-top [data-menu-toggle]');
await sleep(500);
await shot('15-menu', 'Боковое меню вместо нижней навигации');
await page.click('[data-lang="kk"]');
await sleep(1200);
await page.click('.menu-close');
await sleep(700);
await shot('16-city-kk', 'Қазақша интерфейс: карта, маршрут и боковое меню');
await page.evaluate(() => localStorage.setItem('koktaxi_lang', 'ru'));

console.log(`Captured ${shots.length} screenshots`);
console.log('Browser errors:', errors.length ? errors.slice(0, 8) : 'none');
await browser.close();

const cards = shots.map((s) => `    <figure class="shot">
      <a href="./${s.file}" target="_blank" rel="noopener"><img src="./${s.file}" alt="${s.caption}" loading="lazy" /></a>
      <figcaption>${s.caption}</figcaption>
    </figure>`).join('\n');

const gallery = `<!doctype html>
<html lang="ru">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<title>KokTaxi · галерея интерфейса</title>
<style>
  :root { color-scheme: dark; --bg:#0b0d11; --panel:#151a22; --line:rgba(255,255,255,.1); --text:#f3f5f8; --muted:#98a1b2; --yellow:#ffd60a; }
  * { box-sizing: border-box; }
  body { margin:0; background: radial-gradient(900px 500px at 80% 0%, rgba(255,214,10,.12), transparent 60%), var(--bg); color:var(--text); font: 15px/1.5 -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; padding: 34px 18px 60px; }
  header { max-width: 1120px; margin: 0 auto 28px; }
  .brand { display:flex; align-items:center; gap:12px; margin-bottom:18px; }
  .mark { width:48px; height:48px; border-radius:15px; background:var(--yellow); color:#111; display:grid; place-items:center; font-weight:900; font-size:25px; }
  .brand b { font-size:20px; letter-spacing:-.3px; }
  .brand b span { color:var(--yellow); }
  .brand small { display:block; color:var(--muted); font-size:11px; letter-spacing:1.4px; }
  h1 { font-size: clamp(28px, 5vw, 44px); line-height:1.05; letter-spacing:-1.4px; margin: 0 0 10px; max-width: 760px; }
  header p { color:var(--muted); max-width: 720px; margin: 0; }
  .grid { max-width: 1120px; margin: 0 auto; display:grid; grid-template-columns: repeat(auto-fill, minmax(250px, 1fr)); gap: 22px; align-items:start; }
  .shot { margin:0; background:var(--panel); border:1px solid var(--line); border-radius:18px; padding:10px; }
  .shot img { display:block; width:100%; height:auto; border-radius:12px; background:#0b0d11; }
  .shot figcaption { color:var(--muted); font-size:12px; line-height:1.4; padding:10px 4px 3px; }
  .shot a { display:block; }
  .note { max-width:1120px; margin: 26px auto 0; color:var(--muted); font-size:12px; }
  .note b { color:var(--text); }
</style>
</head>
<body>
<header>
  <div class="brand"><div class="mark">K</div><div><b>KOK<span>TAXI</span></b><small>ҚАЗАХСТАН · KZT</small></div></div>
  <h1>KokTaxi: город с торгами и межгород с фиксированной ценой</h1>
  <p>Мобильный интерфейс 390 px, тёмная тема с жёлтым акцентом, карта Алматы, SMS-вход, прямой расчёт с водителем и комиссия с баланса водителя. Языки: русский и қазақша.</p>
</header>
<main class="grid">
${cards}
</main>
<p class="note"><b>Демо-доступ:</b> пассажир +7 900 111-22-33, водитель +7 900 222-33-44, админ +7 900 000-00-01. Код приходит в SMS-отладку; в интерфейсе действует 5 минут.</p>
</body>
</html>`;
fs.writeFileSync(path.join(OUT, 'index.html'), gallery);
console.log('Gallery written to public/screenshots/index.html');
