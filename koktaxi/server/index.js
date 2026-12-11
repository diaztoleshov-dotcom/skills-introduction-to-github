import express from 'express';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { loadDb, saveDb, resetDb } from './store.js';
import { loadEnv } from './config.js';
import { createSmsGateway, normalizePhone } from './sms.js';
import { createGoogleAuth, googleProfile } from './google.js';
import { createAutocallClient } from './autocall.js';

loadEnv();

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const app = express();
const PORT = process.env.PORT || 12000;
let db = loadDb();

const round2 = (n) => Math.round((Number(n) + Number.EPSILON) * 100) / 100;
const uid = (prefix) => `${prefix}_${crypto.randomBytes(5).toString('hex')}`;
const nowIso = () => new Date().toISOString();
const save = () => saveDb(db);
const PID_FILE = process.env.PID_FILE || '/tmp/koktaxi.pid';
const DEPLOY_STATUS_FILE = process.env.DEPLOY_STATUS_FILE || '/tmp/koktaxi-deploy-status.json';
const DEPLOY_LOG_FILE = process.env.DEPLOY_LOG_FILE || '/tmp/koktaxi-deploy.log';
const DEPLOY_TOKEN = process.env.DEPLOY_TOKEN || '';
try { fs.writeFileSync(PID_FILE, String(process.pid)); } catch { /* non-fatal */ }

const readDeployStatus = () => {
  try { return JSON.parse(fs.readFileSync(DEPLOY_STATUS_FILE, 'utf8')); }
  catch { return { status: 'idle', message: 'No deployments yet' }; }
};
const writeDeployStatus = (value) => {
  try { fs.writeFileSync(DEPLOY_STATUS_FILE, JSON.stringify(value)); } catch { /* non-fatal */ }
};
const sameSecret = (left, right) => {
  const a = Buffer.from(String(left || ''));
  const b = Buffer.from(String(right || ''));
  return a.length === b.length && a.length > 0 && crypto.timingSafeEqual(a, b);
};
const deployTokenFrom = (req) => (req.headers.authorization || '').replace(/^Bearer\s+/i, '') || req.headers['x-deploy-token'];
const userById = (id) => db.users.find((u) => u.id === id);
const maskPhone = (phone = '') => phone.replace(/(\+\d \d{3}) \d{3}-\d{2}-(\d{2})/, '$1 •••-••-$2');
const sum = (arr, key) => arr.reduce((acc, item) => acc + Number(item[key] || 0), 0);

function driverStatsFor(user) {
  if (!user || user.role !== 'driver') return null;
  const cityDone = db.cityRequests.filter((r) => r.driverId === user.id && r.status === 'completed');
  const interDone = db.intercityTrips.filter((t) => t.driverId === user.id && ['completed', 'arrived'].includes(t.status));
  const cityIncome = cityDone.reduce((acc, r) => acc + Number(r.agreedPrice ?? r.offeredPrice ?? 0), 0);
  const interIncome = interDone.reduce((acc, t) => {
    const seats = (t.passengers || []).filter((p) => p.status !== 'cancelled').length;
    return acc + Number(t.pricePerSeat || 0) * Math.max(1, seats);
  }, 0);
  const completedTrips = cityDone.length + interDone.length;
  const level = Math.max(1, 1 + Math.floor(completedTrips / 5));
  const progress = Math.round(((completedTrips % 5) / 5) * 100);
  const nextLevelTrips = level * 5;
  return {
    level,
    progress,
    completedTrips,
    income: round2(cityIncome + interIncome),
    bonus: round2(user.bonus ?? 500),
    remaining: Math.max(0, nextLevelTrips - completedTrips),
    nextLevelTrips,
  };
}

const ALMATY_CENTER = { lat: 43.2389, lng: 76.8897 };
const clamp = (n, min, max) => Math.min(max, Math.max(min, n));
const toPoint = (raw, fallback = ALMATY_CENTER) => {
  const lat = Number(raw?.lat);
  const lng = Number(raw?.lng);
  if (!Number.isFinite(lat) || !Number.isFinite(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180) return { ...fallback };
  return { lat, lng };
};
const haversineKm = (a, b) => {
  const R = 6371;
  const rad = (d) => d * Math.PI / 180;
  const dLat = rad(b.lat - a.lat);
  const dLng = rad(b.lng - a.lng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(h)));
};
const pointDistance = (a, b) => round2(haversineKm(toPoint(a), toPoint(b)));
const formatKm = (km) => km < 1 ? `${Math.round(km * 1000)} м` : `${km.toFixed(1).replace('.', ',')} км`;
const seatsLabel = (n) => `${n} ${Number(n) === 1 ? 'место' : Number(n) < 5 ? 'места' : 'мест'}`;
const cityRadius = (value) => clamp(Number(value) || Number(db.settings.cityRadiusKm) || 5, 0.5, 50);

const CITY_POINTS = {
  'Алматы': { lat: 43.2389, lng: 76.8897 },
  'Астана': { lat: 51.1694, lng: 71.4491 },
  'Шымкент': { lat: 42.3417, lng: 69.5901 },
  'Караганда': { lat: 49.8047, lng: 73.1094 },
  'Тараз': { lat: 42.9000, lng: 71.3667 },
  'Конаев': { lat: 43.8667, lng: 77.0667 },
};
const cityPoint = (name, fallback = ALMATY_CENTER) => CITY_POINTS[String(name || '').trim()] || fallback;
const CITY_LANDMARKS = {
  'Кок-Тобе': { lat: 43.2340, lng: 76.9765 },
  'ТРЦ Mega Alma-Ata': { lat: 43.2380, lng: 76.9270 },
  'Аэропорт Алматы': { lat: 43.3521, lng: 77.0405 },
  'Вокзал Алматы-1': { lat: 43.2740, lng: 76.9440 },
  'Площадь Республики': { lat: 43.2380, lng: 76.9450 },
  'Медеу': { lat: 43.1574, lng: 77.0590 },
};
function cityGeo(label, fallback = ALMATY_CENTER) {
  const text = String(label || '').trim();
  if (CITY_LANDMARKS[text]) return { ...CITY_LANDMARKS[text] };
  if (/аэропорт/i.test(text)) return { ...CITY_LANDMARKS['Аэропорт Алматы'] };
  if (/вокзал/i.test(text)) return { ...CITY_LANDMARKS['Вокзал Алматы-1'] };
  if (/кок-?тобе/i.test(text)) return { ...CITY_LANDMARKS['Кок-Тобе'] };
  if (/медеу/i.test(text)) return { ...CITY_LANDMARKS['Медеу'] };
  if (/мега|mega/i.test(text)) return { ...CITY_LANDMARKS['ТРЦ Mega Alma-Ata'] };
  let h = 0;
  for (const ch of text) h = (h * 31 + ch.charCodeAt(0)) % 9973;
  return { lat: fallback.lat + ((h % 41) - 20) / 1500, lng: fallback.lng + ((Math.floor(h / 41) % 41) - 20) / 900 };
}
const addHours = (time, hours) => {
  const [h, m] = String(time || '08:00').split(':').map(Number);
  const total = (h * 60 + m + hours * 60) % (24 * 60);
  return `${String(Math.floor(total / 60)).padStart(2, '0')}:${String(total % 60).padStart(2, '0')}`;
};

function publicUser(user, viewer) {
  if (!user) return null;
  const isSelf = viewer && viewer.id === user.id;
  const isAdmin = viewer && viewer.role === 'admin';
  return {
    id: user.id,
    name: user.name,
    phone: isSelf || isAdmin ? user.phone : maskPhone(user.phone),
    email: isSelf || isAdmin ? user.email || null : undefined,
    authProvider: isSelf ? user.authProvider || 'sms' : undefined,
    role: user.role,
    balance: isSelf || isAdmin ? round2(user.balance) : undefined,
    bonus: isSelf || isAdmin ? round2(user.bonus ?? (user.role === 'driver' ? 500 : 0)) : undefined,
    driverStats: isSelf || isAdmin ? driverStatsFor(user) : undefined,
    rating: round2(user.rating || 0),
    ratingCount: user.ratingCount || 0,
    verified: !!user.verified,
    car: user.car || null,
    photo: user.photo || null,
    birthDate: isSelf || isAdmin ? user.birthDate || null : undefined,
    location: isSelf || isAdmin ? user.location || null : undefined,
    verification: isSelf || isAdmin ? user.verification : undefined,
    createdAt: user.createdAt,
  };
}

function notify(userId, type, text, link = '') {
  db.notifications.unshift({ id: uid('n'), userId, type, text, link, read: false, at: nowIso() });
}

function addTx(userId, type, amount, description) {
  const tx = { id: uid('tx'), userId, type, amount: round2(amount), description, at: nowIso() };
  db.transactions.unshift(tx);
  return tx;
}

function ensureChat(a, b, ref, subject) {
  let chat = db.chats.find((c) => c.ref && c.ref.type === ref.type && c.ref.id === ref.id
    && c.participants.includes(a) && c.participants.includes(b));
  if (!chat) {
    chat = {
      id: uid('c'), participants: [a, b], ref, subject,
      createdAt: nowIso(), messages: [], lastRead: {},
    };
    db.chats.unshift(chat);
  }
  return chat;
}

function chatView(chat, me) {
  const peerId = chat.participants.find((p) => p !== me.id);
  const peer = userById(peerId);
  const lastRead = (chat.lastRead && chat.lastRead[me.id]) || 0;
  const unread = chat.messages.filter((m) => m.senderId !== me.id && new Date(m.at).getTime() > lastRead).length;
  const last = chat.messages[chat.messages.length - 1];
  return {
    id: chat.id, subject: chat.subject, ref: chat.ref,
    peer: publicUser(peer, me), unread,
    lastMessage: last ? { text: last.text, at: last.at, senderId: last.senderId } : null,
    updatedAt: last ? last.at : chat.createdAt,
  };
}

function activeTripFor(me) {
  const city = db.cityRequests
    .filter((r) => (r.passengerId === me.id || r.driverId === me.id) && ['accepted', 'in_progress'].includes(r.status))
    .sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt))[0];
  if (city) {
    const peerId = city.passengerId === me.id ? city.driverId : city.passengerId;
    const chat = db.chats.find((c) => c.ref && c.ref.type === 'city' && c.ref.id === city.id);
    return {
      type: 'city', id: city.id, status: city.status, from: city.from, to: city.to,
      price: city.agreedPrice ?? city.offeredPrice, comment: city.comment, startedAt: city.startedAt,
      passengers: city.passengers || 1, luggage: city.luggage || 0, pickupLabel: city.pickupLabel || '',
      pickupPoint: toPoint(city.pickup), dropPoint: cityGeo(city.to),
      paymentMethod: city.paymentMethod || 'cash',
      role: city.passengerId === me.id ? 'passenger' : 'driver',
      peer: publicUser(userById(peerId), me), chatId: chat ? chat.id : null,
      commission: db.settings.commissionCity,
    };
  }
  const inter = db.intercityTrips
    .filter((t) => (t.driverId === me.id || t.passengers.some((p) => p.userId === me.id))
      && t.status === 'departed')
    .sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt))[0];
  if (inter) {
    const passenger = inter.passengers.find((p) => p.userId === me.id);
    const peerId = inter.driverId === me.id ? (passenger ? passenger.userId : inter.passengers[0]?.userId) : inter.driverId;
    const chat = db.chats.find((c) => c.ref && c.ref.type === 'intercity' && c.ref.id === inter.id
      && c.participants.includes(peerId || ''));
    return {
      type: 'intercity', id: inter.id, status: inter.status, from: inter.from, to: inter.to,
      date: inter.date, time: inter.time, price: inter.pricePerSeat,
      role: inter.driverId === me.id ? 'driver' : 'passenger',
      peer: publicUser(userById(peerId), me), chatId: chat ? chat.id : null,
      commission: db.settings.commissionIntercity,
    };
  }
  return null;
}

function pendingReviewFor(me) {
  if (me.role === 'admin') return null;
  const reviewed = (type, id) => db.reviews.some((r) => r.fromId === me.id
    && r.tripRef && r.tripRef.type === type && r.tripRef.id === id);
  const recent = Date.now() - 24 * 3600 * 1000;
  const isRecent = (x) => new Date(x.completedAt || x.createdAt).getTime() >= recent;
  const city = db.cityRequests
    .filter((r) => r.status === 'completed' && r.passengerId === me.id && r.driverId
      && isRecent(r) && !reviewed('city', r.id))
    .sort((a, b) => new Date(b.completedAt || b.createdAt) - new Date(a.completedAt || a.createdAt))[0];
  if (city) {
    const driver = userById(city.driverId);
    return {
      type: 'city', toId: driver.id, name: driver.name,
      tripRef: { type: 'city', id: city.id }, route: `${city.from} → ${city.to}`,
      completedAt: city.completedAt,
    };
  }
  const inter = db.intercityTrips
    .filter((t) => t.status === 'completed' && t.passengers.some((p) => p.userId === me.id)
      && isRecent(t) && !reviewed('intercity', t.id))
    .sort((a, b) => new Date(b.completedAt || b.createdAt) - new Date(a.completedAt || a.createdAt))[0];
  if (inter) {
    const driver = userById(inter.driverId);
    return {
      type: 'intercity', toId: driver.id, name: driver.name,
      tripRef: { type: 'intercity', id: inter.id }, route: `${inter.from} → ${inter.to}`,
      completedAt: inter.completedAt,
    };
  }
  return null;
}

app.use(express.json({ limit: '10mb' }));
app.use(express.static(path.join(__dirname, '..', 'public'), { index: 'index.html' }));

function auth(req, res, next) {
  const token = (req.headers.authorization || '').replace(/^Bearer\s+/i, '') || req.headers['x-token'];
  const session = token && db.sessions[token];
  if (!session) return res.status(401).json({ error: 'Требуется авторизация' });
  const user = userById(session.userId);
  if (!user) return res.status(401).json({ error: 'Сессия не найдена' });
  req.user = user;
  req.token = token;
  next();
}

function role(...roles) {
  return (req, res, next) => {
    if (!roles.includes(req.user.role)) return res.status(403).json({ error: 'Недостаточно прав' });
    next();
  };
}

function requireDriverAccess(user) {
  if (!user.verified) return { error: 'Пройдите верификацию водителя', code: 'VERIFY' };
  if (user.balance <= 0) return { error: 'Баланс 0 ₸. Доступ к заказам заблокирован — пополните кошелёк.', code: 'BALANCE' };
  return null;
}

// ---------- SMS auth ----------
const smsCodes = new Map();
const SMS_PROVIDER = String(process.env.SMS_PROVIDER || '').trim().toLowerCase();
const SMS_REAL_PROVIDER = SMS_PROVIDER === 'autocall' || Boolean(process.env.SMS_PROVIDER_URL);
const SMS_DEBUG = process.env.SMS_DEBUG !== 'false' && !SMS_REAL_PROVIDER;
const SMS_TTL_MS = 5 * 60 * 1000;
const SMS_RETRY_MS = 45 * 1000;
const smsGateway = createSmsGateway({ provider: SMS_PROVIDER, debug: SMS_DEBUG });
const smsOutbox = smsGateway.outbox;

// ---------- Autocall integration ----------
const autocall = createAutocallClient();
const AUTOCALL_BALANCE_TTL_MS = Math.max(0, Number(process.env.AUTOCALL_BALANCE_TTL_MS || 30000));
let autocallBalanceState = {
  balance: null,
  currency: null,
  low: null,
  threshold: autocall.status().lowBalanceThreshold,
  checkedAt: null,
  error: null,
};
let autocallBalanceRequest = null;

const publicAutocallState = () => ({ ...autocall.status(), ...autocallBalanceState });

async function refreshAutocallBalance({ force = false } = {}) {
  if (!autocall.configured) return publicAutocallState();

  const checked = autocallBalanceState.checkedAt ? Date.parse(autocallBalanceState.checkedAt) : 0;
  if (!force && checked && Date.now() - checked < AUTOCALL_BALANCE_TTL_MS) {
    return publicAutocallState();
  }
  if (autocallBalanceRequest) return autocallBalanceRequest;

  autocallBalanceRequest = (async () => {
    try {
      const data = await autocall.getBalance();
      autocallBalanceState = {
        balance: data.balance,
        currency: data.currency,
        low: data.low,
        threshold: data.threshold,
        checkedAt: new Date().toISOString(),
        error: null,
      };
    } catch (err) {
      autocallBalanceState = {
        ...autocallBalanceState,
        checkedAt: new Date().toISOString(),
        error: {
          code: err.code || 'AUTOCALL_ERROR',
          message: String(err.message || 'Autocall balance check failed').slice(0, 300),
          status: err.status || 502,
          retryAfter: err.retryAfter || null,
        },
      };
    } finally {
      autocallBalanceRequest = null;
    }
    return publicAutocallState();
  })();

  return autocallBalanceRequest;
}

const googleAuth = createGoogleAuth();
const googleTickets = new Map();
const GOOGLE_TICKET_TTL_MS = 10 * 60 * 1000;
const pruneGoogleTickets = () => {
  const now = Date.now();
  for (const [key, value] of googleTickets) {
    if (value.expiresAt <= now) googleTickets.delete(key);
  }
};
const smsKey = (phone, purpose) => `${purpose}:${normalizePhone(phone)}`;
const hashCode = (phone, code) => crypto.createHash('sha256').update(`${normalizePhone(phone)}:${code}`).digest('hex');

function issueSmsCode(phone, purpose) {
  const key = smsKey(phone, purpose);
  const existing = smsCodes.get(key);
  if (existing && Date.now() - existing.sentAt < SMS_RETRY_MS) {
    return { retryAfter: Math.ceil((SMS_RETRY_MS - (Date.now() - existing.sentAt)) / 1000) };
  }
  const code = String(crypto.randomInt(100000, 1000000));
  smsCodes.set(key, {
    hash: hashCode(phone, code), expiresAt: Date.now() + SMS_TTL_MS,
    sentAt: Date.now(), attempts: 0,
  });
  return { code };
}

function verifySmsCode(phone, code, purpose) {
  const key = smsKey(phone, purpose);
  const entry = smsCodes.get(key);
  if (!entry) return { ok: false, error: 'Сначала запросите код из SMS', code: 'SMS_REQUIRED' };
  if (Date.now() > entry.expiresAt) { smsCodes.delete(key); return { ok: false, error: 'Код истёк. Запросите новый', code: 'SMS_EXPIRED' }; }
  entry.attempts += 1;
  if (entry.attempts > 5) { smsCodes.delete(key); return { ok: false, error: 'Слишком много попыток. Запросите новый код', code: 'SMS_ATTEMPTS' }; }
  if (entry.hash !== hashCode(phone, String(code || ''))) return { ok: false, error: 'Неверный код из SMS', code: 'SMS_INVALID' };
  smsCodes.delete(key);
  return { ok: true };
}

app.post('/api/auth/sms/request', async (req, res) => {
  const { phone, purpose = 'login' } = req.body || {};
  const normalized = normalizePhone(phone);
  if (normalized.replace(/\D/g, '').length < 10) return res.status(400).json({ error: 'Укажите корректный номер телефона', code: 'PHONE_INVALID' });
  if (!['login', 'register'].includes(purpose)) return res.status(400).json({ error: 'Неизвестная цель кода' });
  const user = db.users.find((u) => normalizePhone(u.phone) === normalized);
  if (purpose === 'login' && !user) return res.status(404).json({ error: 'Аккаунт не найден. Зарегистрируйтесь.', code: 'NOT_FOUND' });
  if (purpose === 'register' && user) return res.status(409).json({ error: 'Этот номер уже зарегистрирован', code: 'EXISTS' });
  const issued = issueSmsCode(phone, purpose);
  if (issued.retryAfter) {
    const last = SMS_DEBUG && smsGateway.mode === 'log'
      ? smsGateway.latest(phone, purpose)?.code
      : undefined;
    return res.json({
      ok: true, retryAfter: issued.retryAfter, expiresIn: Math.floor(SMS_TTL_MS / 1000),
      delivery: 'pending', ...(last ? { debugCode: last } : {}),
    });
  }
  const text = `KokTaxi: код подтверждения ${issued.code}. Никому не сообщайте.`;
  try {
    const result = await smsGateway.send({ to: phone, text, code: issued.code, purpose });
    res.json({
      ok: true, retryAfter: Math.ceil(SMS_RETRY_MS / 1000), expiresIn: Math.floor(SMS_TTL_MS / 1000), delivery: result.delivery,
      ...(result.delivery === 'log' && SMS_DEBUG ? { debugCode: issued.code } : {}),
    });
  } catch (err) {
    smsCodes.delete(smsKey(phone, purpose));
    console.warn(`[KokTaxi SMS] delivery failed: ${err.code || err.name || 'error'}`);
    res.status(502).json({ error: 'Не удалось отправить SMS. Попробуйте позже.', code: 'SMS_DELIVERY' });
  }
});

app.get('/api/auth/sms/outbox', (req, res) => {
  if (!SMS_DEBUG) return res.status(404).json({ error: 'Not found' });
  const phone = normalizePhone(req.query.phone);
  const items = smsOutbox.filter((m) => !phone || m.phone === phone).slice(0, 20);
  res.json({ messages: items.map((m) => ({ phone: m.phone, text: m.text, code: m.code, purpose: m.purpose, at: m.at })) });
});

// ---------- Google auth ----------
app.get('/api/auth/google/config', (req, res) => {
  res.json({
    enabled: googleAuth.configured,
    provider: 'google',
    config: googleAuth.configured ? googleAuth.publicConfig() : null,
    required: googleAuth.configured ? [] : ['FIREBASE_API_KEY', 'FIREBASE_AUTH_DOMAIN', 'FIREBASE_PROJECT_ID', 'FIREBASE_APP_ID'],
  });
});

app.post('/api/auth/google', async (req, res) => {
  if (!googleAuth.configured) {
    return res.status(503).json({ error: 'Google-вход не настроен', code: 'GOOGLE_NOT_CONFIGURED' });
  }
  const idToken = String(req.body?.idToken || '');
  if (!idToken) return res.status(400).json({ error: 'Не передан Google ID token', code: 'GOOGLE_TOKEN_REQUIRED' });

  let account;
  try {
    account = await googleAuth.verifyIdToken(idToken);
  } catch (err) {
    const message = err.message === 'GOOGLE_PROVIDER_REQUIRED'
      ? 'Войдите именно через Google'
      : 'Не удалось проверить Google-аккаунт';
    return res.status(401).json({ error: message, code: err.message });
  }

  const profile = googleProfile(account);
  if (!profile.email) return res.status(400).json({ error: 'В Google-аккаунте нет email', code: 'GOOGLE_EMAIL_REQUIRED' });

  const existing = db.users.find((u) => u.googleId === profile.googleId
    || (u.email && String(u.email).toLowerCase() === profile.email));
  if (existing) {
    existing.googleId = profile.googleId;
    existing.email = existing.email || profile.email;
    existing.authProvider = existing.authProvider || 'google';
    if (!existing.photo && profile.photo) existing.photo = profile.photo;
    const token = crypto.randomBytes(24).toString('hex');
    db.sessions[token] = { userId: existing.id, at: nowIso() };
    save();
    return res.json({ token, user: publicUser(existing, existing), linked: true });
  }

  pruneGoogleTickets();
  const signupToken = crypto.randomBytes(24).toString('hex');
  googleTickets.set(signupToken, { profile, expiresAt: Date.now() + GOOGLE_TICKET_TTL_MS });
  res.json({
    needsProfile: true,
    signupToken,
    profile: { name: profile.name, email: profile.email, photo: profile.photo },
  });
});

app.post('/api/auth/google/complete', (req, res) => {
  pruneGoogleTickets();
  const signupToken = String(req.body?.signupToken || '');
  const ticket = googleTickets.get(signupToken);
  if (!ticket) return res.status(401).json({ error: 'Сессия Google истекла. Войдите снова.', code: 'GOOGLE_TICKET_INVALID' });

  const phone = String(req.body?.phone || '').trim();
  if (!phone) return res.status(400).json({ error: 'Укажите номер телефона', code: 'PHONE_REQUIRED' });
  const normalized = normalizePhone(phone);
  if (db.users.some((u) => normalizePhone(u.phone) === normalized)) {
    return res.status(409).json({ error: 'Этот номер уже зарегистрирован', code: 'PHONE_EXISTS' });
  }
  if (db.users.some((u) => u.email && String(u.email).toLowerCase() === ticket.profile.email)) {
    return res.status(409).json({ error: 'Аккаунт с этим email уже существует', code: 'EMAIL_EXISTS' });
  }

  const birthDate = req.body?.birthDate ? String(req.body.birthDate) : null;
  if (birthDate && (!/^\d{4}-\d{2}-\d{2}$/.test(birthDate) || new Date(birthDate) > new Date())) {
    return res.status(400).json({ error: 'Некорректная дата рождения', code: 'BIRTHDATE_INVALID' });
  }
  const photo = req.body?.photo || ticket.profile.photo || null;
  if (photo && !String(photo).startsWith('data:image/') && !/^https?:\/\//i.test(String(photo))) {
    return res.status(400).json({ error: 'Некорректное фото профиля', code: 'PHOTO_INVALID' });
  }

  const user = {
    id: uid('u'),
    name: String(req.body?.name || ticket.profile.name).trim().slice(0, 60) || ticket.profile.name,
    phone,
    email: ticket.profile.email,
    googleId: ticket.profile.googleId,
    authProvider: 'google',
    role: 'passenger',
    birthDate,
    photo,
    balance: 0,
    rating: 0,
    ratingCount: 0,
    verified: true,
    location: { ...ALMATY_CENTER },
    verification: { status: 'none' },
    createdAt: nowIso(),
  };
  db.users.push(user);
  googleTickets.delete(signupToken);
  const token = crypto.randomBytes(24).toString('hex');
  db.sessions[token] = { userId: user.id, at: nowIso() };
  save();
  res.json({ token, user: publicUser(user, user) });
});

// ---------- auth ----------
app.post('/api/auth/login', (req, res) => {
  const { phone, code } = req.body || {};
  if (!phone) return res.status(400).json({ error: 'Укажите номер телефона' });
  const sms = verifySmsCode(phone, code, 'login');
  if (!sms.ok) return res.status(400).json({ error: sms.error, code: sms.code });
  const normalized = String(phone).replace(/[^\d+]/g, '');
  const user = db.users.find((u) => u.phone.replace(/[^\d+]/g, '') === normalized);
  if (!user) return res.status(404).json({ error: 'Аккаунт не найден. Зарегистрируйтесь.' });
  const token = crypto.randomBytes(24).toString('hex');
  db.sessions[token] = { userId: user.id, at: nowIso() };
  save();
  res.json({ token, user: publicUser(user, user) });
});

app.post('/api/auth/register', (req, res) => {
  const { name, phone, role: wantedRole, code, birthDate, photo } = req.body || {};
  if (!name || !phone) return res.status(400).json({ error: 'Заполните имя и телефон' });
  const sms = verifySmsCode(phone, code, 'register');
  if (!sms.ok) return res.status(400).json({ error: sms.error, code: sms.code });
  if (!['passenger', 'driver'].includes(wantedRole)) return res.status(400).json({ error: 'Выберите роль' });
  if (wantedRole === 'passenger') {
    if (!birthDate) return res.status(400).json({ error: 'Укажите дату рождения', code: 'BIRTHDATE_REQUIRED' });
    if (!/^\d{4}-\d{2}-\d{2}$/.test(String(birthDate)) || new Date(birthDate) > new Date()) {
      return res.status(400).json({ error: 'Некорректная дата рождения', code: 'BIRTHDATE_INVALID' });
    }
    if (!photo || !String(photo).startsWith('data:image/')) {
      return res.status(400).json({ error: 'Добавьте фото профиля', code: 'PHOTO_REQUIRED' });
    }
  }
  const normalized = String(phone).replace(/[^\d+]/g, '');
  if (db.users.some((u) => u.phone.replace(/[^\d+]/g, '') === normalized)) {
    return res.status(409).json({ error: 'Этот номер уже зарегистрирован' });
  }
  const user = {
    id: uid('u'), name: String(name).trim(), phone: String(phone).trim(), role: wantedRole,
    birthDate: birthDate || null, photo: photo || null,
    balance: 0, rating: 0, ratingCount: 0, verified: wantedRole === 'passenger',
    car: wantedRole === 'driver' ? { model: 'Не указан', color: '', plate: '' } : undefined,
    location: { ...ALMATY_CENTER },
    verification: { status: 'none' },
    createdAt: nowIso(),
  };
  db.users.push(user);
  if (wantedRole === 'driver') {
    db.users.filter((u) => u.role === 'admin').forEach((a) => notify(a.id, 'verification', `${user.name} зарегистрировался как водитель и ждёт верификации`, '#/admin/verification'));
  }
  const token = crypto.randomBytes(24).toString('hex');
  db.sessions[token] = { userId: user.id, at: nowIso() };
  save();
  res.json({ token, user: publicUser(user, user) });
});

app.post('/api/auth/logout', auth, (req, res) => {
  delete db.sessions[req.token];
  save();
  res.json({ ok: true });
});

// ---------- bootstrap / me ----------
app.get('/api/bootstrap', auth, (req, res) => {
  const me = req.user;
  res.json({
    me: publicUser(me, me),
    settings: db.settings,
    activeTrip: activeTripFor(me),
    pendingReview: pendingReviewFor(me),
    unread: db.notifications.filter((n) => n.userId === me.id && !n.read).length,
    access: me.role === 'driver'
      ? { blocked: !me.verified || me.balance <= 0, reason: !me.verified ? 'verification' : me.balance <= 0 ? 'balance' : null }
      : { blocked: false, reason: null, payment: 'direct' },
  });
});

app.patch('/api/me', auth, (req, res) => {
  const { name, car, birthDate, photo } = req.body || {};
  if (name) req.user.name = String(name).trim().slice(0, 60);
  if (birthDate && req.user.role === 'passenger') req.user.birthDate = String(birthDate);
  if (photo && String(photo).startsWith('data:image/')) req.user.photo = String(photo);
  if (car && req.user.role === 'driver') req.user.car = { ...req.user.car, ...car };
  save();
  res.json({ user: publicUser(req.user, req.user) });
});

app.get('/api/wallet', auth, (req, res) => {
  if (req.user.role === 'passenger') {
    return res.json({ balance: null, directPayment: true, transactions: [] });
  }
  const transactions = db.transactions.filter((t) => t.userId === req.user.id).slice(0, 60);
  res.json({ balance: round2(req.user.balance), transactions, directPayment: false });
});

app.post('/api/wallet/topup', auth, (req, res) => {
  if (req.user.role !== 'driver') {
    return res.status(403).json({ error: 'Пассажиры оплачивают поездку напрямую водителю — пополнение не требуется', code: 'DIRECT_PAYMENT' });
  }
  const amount = round2(req.body?.amount);
  if (!Number.isFinite(amount) || amount < db.settings.minTopup || amount > 100000) {
    return res.status(400).json({ error: `Сумма пополнения от ${db.settings.minTopup} до 100 000 ₸` });
  }
  req.user.balance = round2(req.user.balance + amount);
  const tx = addTx(req.user.id, 'topup', amount, 'Пополнение картой •• 4417');
  notify(req.user.id, 'wallet', `Кошелёк пополнен на ${amount.toLocaleString('ru-RU')} ₸`, '#/wallet');
  save();
  res.json({ balance: req.user.balance, transaction: tx });
});

// ---------- city mode ----------
function cityRequestView(r, me) {
  const bids = db.bids.filter((b) => b.requestId === r.id).map((b) => ({
    ...b, driver: publicUser(userById(b.driverId), me),
  }));
  const driver = r.driverId ? userById(r.driverId) : null;
  const passenger = userById(r.passengerId);
  const distanceKm = me.role === 'driver' && r.pickup
    ? pointDistance(me.location || ALMATY_CENTER, r.pickup) : null;
  return {
    ...r,
    passengers: Math.max(1, Number(r.passengers) || 1),
    luggage: Math.max(0, Number(r.luggage) || 0),
    distanceKm,
    pickupPoint: toPoint(r.pickup),
    dropPoint: r.drop ? toPoint(r.drop) : cityGeo(r.to),
    paymentMethod: r.paymentMethod || 'cash',
    passenger: publicUser(passenger, me),
    driver: publicUser(driver, me),
    bids,
    myBid: bids.find((b) => b.driverId === me.id) || null,
    chatId: (db.chats.find((c) => c.ref && c.ref.type === 'city' && c.ref.id === r.id) || {}).id || null,
  };
}

app.get('/api/city/requests', auth, (req, res) => {
  const me = req.user;
  const radiusKm = me.role === 'driver' ? cityRadius(req.query.radius) : Number(db.settings.cityRadiusKm) || 5;
  const mine = db.cityRequests.filter((r) => r.passengerId === me.id || r.driverId === me.id)
    .sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt))
    .map((r) => cityRequestView(r, me));
  const candidates = db.cityRequests
    .filter((r) => r.status === 'open' && r.passengerId !== me.id)
    .filter((r) => me.role !== 'driver' || !(r.declinedBy || []).includes(me.id));
  const open = candidates
    .map((r) => cityRequestView(r, me))
    .filter((r) => me.role !== 'driver' || r.distanceKm === null || r.distanceKm <= radiusKm)
    .sort((a, b) => me.role === 'driver'
      ? (a.distanceKm ?? 999) - (b.distanceKm ?? 999)
      : new Date(b.createdAt) - new Date(a.createdAt));
  const active = activeTripFor(me);
  const activeRequests = mine.filter((r) => r.passengerId === me.id && ['open', 'accepted', 'in_progress'].includes(r.status));
  const mapPool = me.role === 'driver'
    ? [...open, ...activeRequests]
    : activeRequests;
  const mapRequests = [...new Map(mapPool.map((r) => [r.id, r])).values()];
  const map = {
    center: ALMATY_CENTER,
    zoom: 12,
    activeId: active?.type === 'city' ? active.id : null,
    requests: mapRequests,
    drivers: db.users.filter((u) => u.role === 'driver' && u.verified && u.balance > 0).map((u) => ({
      id: u.id, name: u.name, car: u.car || null, rating: round2(u.rating || 0),
      photo: u.photo || null, location: u.location || ALMATY_CENTER,
    })),
  };
  res.json({ mine, open, active, map, settings: db.settings, radiusKm, totalOpen: candidates.length });
});

app.post('/api/city/requests', auth, role('passenger'), (req, res) => {
  const { from, to, comment, offeredPrice, pickup, pickupLabel, paymentMethod, drop, dropLabel } = req.body || {};
  if (!from || !to) return res.status(400).json({ error: 'Укажите откуда и куда' });
  const price = round2(offeredPrice);
  if (!Number.isFinite(price) || price < 100) return res.status(400).json({ error: 'Минимальная цена поездки — 100 ₸' });
  const passengers = clamp(Math.round(Number(req.body?.passengers) || 1), 1, 4);
  const luggage = clamp(Math.round(Number(req.body?.luggage) || 0), 0, 6);
  const tariffs = ['econom', 'econom_plus', 'no_haggle', 'comfort', 'minivan'];
  const request = {
    id: uid('r'), passengerId: req.user.id, from: String(from).trim(), to: String(to).trim(),
    comment: String(comment || '').trim(), offeredPrice: price, status: 'open',
    passengers, luggage, pickup: toPoint(pickup), pickupLabel: String(pickupLabel || '').trim().slice(0, 60),
    drop: drop ? toPoint(drop) : null, dropLabel: String(dropLabel || '').trim().slice(0, 60),
    paymentMethod: paymentMethod === 'transfer' ? 'transfer' : 'cash',
    tariff: tariffs.includes(req.body?.tariff) ? req.body.tariff : 'econom',
    autoAccept: Boolean(req.body?.autoAccept),
    promo: String(req.body?.promo || '').trim().slice(0, 40),
    entrance: String(req.body?.entrance || '').trim().slice(0, 120),
    extraPoint: String(req.body?.extraPoint || '').trim().slice(0, 120),
    driverId: null, acceptedBidId: null, declinedBy: [], createdAt: nowIso(),
  };
  db.cityRequests.unshift(request);
  const radius = cityRadius();
  const broadcastTo = db.users
    .filter((u) => u.role === 'driver' && u.verified && u.balance > 0)
    .map((d) => ({ d, km: pointDistance(d.location || ALMATY_CENTER, request.pickup) }))
    .filter(({ km }) => km <= radius);
  broadcastTo.forEach(({ d, km }) => notify(d.id, 'order',
    `Новый заказ в ${formatKm(km)}: ${request.from} → ${request.to} · ${price.toLocaleString('ru-RU')} ₸`, '#/city'));
  save();
  res.json({ request: cityRequestView(request, req.user), broadcastTo: broadcastTo.length, radiusKm: radius });
});

app.post('/api/city/requests/:id/price', auth, role('passenger'), (req, res) => {
  const request = db.cityRequests.find((r) => r.id === req.params.id);
  if (!request) return res.status(404).json({ error: 'Заявка не найдена' });
  if (request.passengerId !== req.user.id) return res.status(403).json({ error: 'Это не ваша заявка' });
  if (request.status !== 'open') return res.status(409).json({ error: 'Заявка уже неактуальна' });
  const price = round2(req.body?.price);
  if (!Number.isFinite(price) || price < 100) return res.status(400).json({ error: 'Минимальная цена поездки — 100 ₸' });
  request.offeredPrice = price;
  if (typeof req.body?.autoAccept === 'boolean') request.autoAccept = req.body.autoAccept;
  save();
  res.json({ request: cityRequestView(request, req.user) });
});

app.post('/api/city/requests/:id/bids', auth, role('driver'), (req, res) => {
  const request = db.cityRequests.find((r) => r.id === req.params.id);
  if (!request) return res.status(404).json({ error: 'Заявка не найдена' });
  if (request.status !== 'open') return res.status(409).json({ error: 'Заявка уже неактуальна' });
  if (request.passengerId === req.user.id) return res.status(400).json({ error: 'Нельзя ставить ставку на свою заявку' });
  if ((request.declinedBy || []).includes(req.user.id)) return res.status(409).json({ error: 'Вы отказались от этого заказа', code: 'DECLINED' });
  const blocked = requireDriverAccess(req.user);
  if (blocked) return res.status(403).json(blocked);
  if (db.bids.some((b) => b.requestId === request.id && b.driverId === req.user.id && b.status === 'pending')) {
    return res.status(409).json({ error: 'Вы уже сделали ставку по этой заявке' });
  }
  const price = round2(req.body?.price);
  if (!Number.isFinite(price) || price < 50) return res.status(400).json({ error: 'Укажите корректную цену' });
  const bid = {
    id: uid('b'), requestId: request.id, driverId: req.user.id, price,
    etaMin: Math.max(1, Math.min(60, Number(req.body?.etaMin) || 5)),
    comment: String(req.body?.comment || '').trim().slice(0, 140),
    status: 'pending', createdAt: nowIso(),
  };
  db.bids.push(bid);
  if (request.autoAccept && price <= request.offeredPrice) {
    request.status = 'accepted';
    request.agreedPrice = price;
    request.driverId = req.user.id;
    request.acceptedBidId = bid.id;
    request.acceptedVia = 'auto';
    request.acceptedAt = nowIso();
    bid.status = 'accepted';
    db.bids.filter((b) => b.requestId === request.id && b.id !== bid.id && b.status === 'pending')
      .forEach((b) => { b.status = 'rejected'; });
    ensureChat(request.passengerId, req.user.id, { type: 'city', id: request.id }, 'Городская поездка');
    notify(request.passengerId, 'trip', `Автопринятие: ${req.user.name} согласился за ${price.toLocaleString('ru-RU')} ₸. Водитель уже в пути.`, '#/city');
    notify(req.user.id, 'trip', `Вы автоматически приняли заказ: ${request.from} → ${request.to}.`, '#/city');
    save();
    return res.json({ bid: { ...bid, driver: publicUser(req.user, req.user) }, autoAccepted: true, request: cityRequestView(request, req.user) });
  }
  notify(request.passengerId, 'bid', `${req.user.name} предложил ${price.toLocaleString('ru-RU')} ₸ за поездку`, '#/city');
  save();
  res.json({ bid: { ...bid, driver: publicUser(req.user, req.user) } });
});

app.post('/api/city/requests/:id/accept', auth, role('passenger'), (req, res) => {
  const request = db.cityRequests.find((r) => r.id === req.params.id);
  if (!request) return res.status(404).json({ error: 'Заявка не найдена' });
  if (request.passengerId !== req.user.id) return res.status(403).json({ error: 'Это не ваша заявка' });
  if (request.status !== 'open') return res.status(409).json({ error: 'Заявка уже неактуальна' });
  const bid = db.bids.find((b) => b.id === req.body?.bidId && b.requestId === request.id);
  if (!bid || bid.status !== 'pending') return res.status(404).json({ error: 'Ставка не найдена' });
  const bidDriver = userById(bid.driverId);
  if (!bidDriver || !bidDriver.verified) {
    return res.status(409).json({ error: 'Водитель не прошёл верификацию', code: 'DRIVER_VERIFY' });
  }
  if (bidDriver.balance <= 0) {
    return res.status(409).json({ error: 'У водителя нулевой баланс — приём заказа заблокирован', code: 'DRIVER_BALANCE' });
  }
  if ((request.declinedBy || []).includes(bid.driverId)) {
    return res.status(409).json({ error: 'Водитель отказался от этого заказа', code: 'DRIVER_DECLINED' });
  }
  request.status = 'accepted';
  request.agreedPrice = bid.price;
  request.driverId = bid.driverId;
  request.acceptedBidId = bid.id;
  request.acceptedAt = nowIso();
  bid.status = 'accepted';
  db.bids.filter((b) => b.requestId === request.id && b.id !== bid.id && b.status === 'pending')
    .forEach((b) => { b.status = 'rejected'; });
  ensureChat(request.passengerId, bid.driverId, { type: 'city', id: request.id }, 'Городская поездка');
  notify(bid.driverId, 'trip', `Ваша ставка ${bid.price.toLocaleString('ru-RU')} ₸ принята. Заберите пассажира.`, '#/city');
  save();
  res.json({ request: cityRequestView(request, req.user), payment: 'direct' });
});

app.post('/api/city/requests/:id/take', auth, role('driver'), (req, res) => {
  const request = db.cityRequests.find((r) => r.id === req.params.id);
  if (!request) return res.status(404).json({ error: 'Заявка не найдена' });
  if (request.status !== 'open') return res.status(409).json({ error: 'Заявка уже неактуальна', code: 'NOT_OPEN' });
  if (request.passengerId === req.user.id) return res.status(400).json({ error: 'Нельзя принять свою заявку' });
  if ((request.declinedBy || []).includes(req.user.id)) {
    return res.status(409).json({ error: 'Вы отказались от этого заказа', code: 'DECLINED' });
  }
  const blocked = requireDriverAccess(req.user);
  if (blocked) return res.status(403).json(blocked);
  const passenger = userById(request.passengerId);
  if (!passenger) return res.status(404).json({ error: 'Пассажир не найден' });
  request.status = 'accepted';
  request.agreedPrice = request.offeredPrice;
  request.driverId = req.user.id;
  request.acceptedBidId = null;
  request.acceptedVia = 'direct';
  request.acceptedAt = nowIso();
  db.bids.filter((b) => b.requestId === request.id && b.status === 'pending')
    .forEach((b) => { b.status = 'rejected'; });
  ensureChat(request.passengerId, req.user.id, { type: 'city', id: request.id }, 'Городская поездка');
  notify(request.passengerId, 'trip', `${req.user.name} принял заказ за ${request.offeredPrice.toLocaleString('ru-RU')} ₸. Водитель уже в пути.`, '#/city');
  notify(req.user.id, 'trip', `Вы приняли заказ: ${request.from} → ${request.to}.`, '#/city');
  save();
  res.json({ request: cityRequestView(request, req.user), payment: 'direct' });
});

app.post('/api/city/requests/:id/decline', auth, role('driver'), (req, res) => {
  const request = db.cityRequests.find((r) => r.id === req.params.id);
  if (!request) return res.status(404).json({ error: 'Заявка не найдена' });
  if (request.status !== 'open') return res.status(409).json({ error: 'Заявка уже неактуальна', code: 'NOT_OPEN' });
  request.declinedBy = Array.from(new Set([...(request.declinedBy || []), req.user.id]));
  db.bids.filter((b) => b.requestId === request.id && b.driverId === req.user.id && b.status === 'pending')
    .forEach((b) => { b.status = 'withdrawn'; });
  save();
  res.json({ ok: true, declined: true });
});

app.post('/api/city/requests/:id/start', auth, role('driver'), (req, res) => {
  const request = db.cityRequests.find((r) => r.id === req.params.id);
  if (!request || request.driverId !== req.user.id) return res.status(404).json({ error: 'Поездка не найдена' });
  if (request.status !== 'accepted') return res.status(409).json({ error: 'Поездку нельзя начать в этом статусе' });
  request.status = 'in_progress';
  request.startedAt = nowIso();
  notify(request.passengerId, 'trip', 'Поездка началась. Хорошей дороги!', '#/city');
  save();
  res.json({ request: cityRequestView(request, req.user) });
});

app.post('/api/city/requests/:id/complete', auth, role('driver'), (req, res) => {
  const request = db.cityRequests.find((r) => r.id === req.params.id);
  if (!request || request.driverId !== req.user.id) return res.status(404).json({ error: 'Поездка не найдена' });
  if (request.status !== 'in_progress') return res.status(409).json({ error: 'Поездка не начата' });
  const price = request.agreedPrice ?? request.offeredPrice;
  const commission = round2(price * db.settings.commissionCity / 100);
  req.user.balance = round2(req.user.balance - commission);
  addTx(req.user.id, 'commission', -commission, `Комиссия сервиса ${db.settings.commissionCity}% (город): ${request.from} → ${request.to}`);
  request.status = 'completed';
  request.completedAt = nowIso();
  notify(request.passengerId, 'review', `Поездка завершена. Оплатите водителю напрямую и оцените поездку.`, '#/city');
  if (req.user.balance <= 0) notify(req.user.id, 'balance', `Баланс комиссии ${req.user.balance.toLocaleString('ru-RU')} ₸. Заказы заблокированы — пополните баланс.`, '#/wallet');
  save();
  res.json({ request: cityRequestView(request, req.user), commission, balance: req.user.balance, payment: 'direct' });
});

app.post('/api/city/requests/:id/cancel', auth, (req, res) => {
  const request = db.cityRequests.find((r) => r.id === req.params.id);
  if (!request) return res.status(404).json({ error: 'Заявка не найдена' });
  const involved = request.passengerId === req.user.id || request.driverId === req.user.id;
  if (!involved) return res.status(403).json({ error: 'Нет доступа' });
  if (!['open', 'accepted', 'in_progress'].includes(request.status)) return res.status(409).json({ error: 'Заявку нельзя отменить' });
  if (request.status !== 'open' && request.driverId) {
    notify(request.passengerId, 'trip', 'Поездка отменена. Оплата напрямую не потребовалась.', '#/city');
    notify(request.driverId, 'trip', `Поездка ${request.from} → ${request.to} отменена.`, '#/city');
  }
  request.status = 'cancelled';
  request.cancelledAt = nowIso();
  db.bids.filter((b) => b.requestId === request.id && b.status === 'pending').forEach((b) => { b.status = 'rejected'; });
  save();
  res.json({ request: cityRequestView(request, req.user) });
});

// ---------- intercity mode ----------
function intercityView(t, me) {
  const driver = userById(t.driverId);
  const offers = (t.offers || []).filter((o) => me.role === 'admin' || t.driverId === me.id || o.userId === me.id);
  const pendingSeats = (t.offers || []).filter((o) => o.status === 'pending').reduce((a, o) => a + o.seats, 0);
  const fromPoint = t.fromPoint || cityPoint(t.from);
  const toPoint = t.toPoint || cityPoint(t.to);
  return {
    ...t,
    offers: offers.map((o) => ({ ...o, user: publicUser(userById(o.userId), me) })),
    driver: publicUser(driver, me),
    passengers: t.passengers.map((p) => ({ ...p, user: publicUser(userById(p.userId), me) })),
    seatsLeft: Math.max(0, t.seatsTotal - t.seatsTaken - pendingSeats),
    pendingSeats,
    reservedSeats: [...new Set((t.offers || []).filter((o) => o.status === 'pending').flatMap((o) => o.seatNumbers))],
    fromPoint,
    toPoint,
    driverPoint: driver?.location || fromPoint,
    isMine: t.driverId === me.id,
    myBooking: t.passengers.find((p) => p.userId === me.id) || null,
    myOffer: (t.offers || []).find((o) => o.userId === me.id && o.status === 'pending') || null,
    chatIds: Object.fromEntries(t.passengers.map((p) => {
      const chat = db.chats.find((c) => c.ref && c.ref.type === 'intercity' && c.ref.id === t.id && c.participants.includes(p.userId));
      return [p.userId, chat ? chat.id : null];
    })),
  };
}

app.get('/api/intercity/trips', auth, (req, res) => {
  const { from = '', to = '', date = '' } = req.query;
  const match = (t) => (!from || t.from.toLowerCase().includes(String(from).toLowerCase()))
    && (!to || t.to.toLowerCase().includes(String(to).toLowerCase()))
    && (!date || t.date === date);
  const scheduled = db.intercityTrips.filter((t) => t.status === 'scheduled');
  const trips = scheduled
    .filter(match)
    .sort((a, b) => (a.date + a.time).localeCompare(b.date + b.time))
    .map((t) => intercityView(t, req.user));
  const mine = db.intercityTrips
    .filter((t) => t.driverId === req.user.id || t.passengers.some((p) => p.userId === req.user.id)
      || (t.offers || []).some((o) => o.userId === req.user.id))
    .sort((a, b) => (b.date + b.time).localeCompare(a.date + a.time))
    .map((t) => intercityView(t, req.user));
  const byDest = new Map();
  scheduled.forEach((t) => {
    const d = byDest.get(t.to) || { to: t.to, count: 0, minPrice: Infinity, froms: new Set() };
    d.count += 1;
    d.minPrice = Math.min(d.minPrice, t.pricePerSeat);
    d.froms.add(t.from);
    byDest.set(t.to, d);
  });
  const destinations = [...byDest.values()].map((d) => ({
    ...d, froms: [...d.froms], toPoint: cityPoint(d.to),
  })).sort((a, b) => a.to.localeCompare(b.to));
  res.json({ trips, mine, destinations, active: activeTripFor(req.user), settings: db.settings });
});

app.post('/api/intercity/trips', auth, role('driver'), (req, res) => {
  const blocked = requireDriverAccess(req.user);
  if (blocked) return res.status(403).json(blocked);
  const { from, to, date, time, pricePerSeat, seatsTotal, luggageIncluded, luggagePrice, comment } = req.body || {};
  if (!from || !to || !date || !time) return res.status(400).json({ error: 'Заполните маршрут, дату и время' });
  if (date < new Date().toISOString().slice(0, 10)) return res.status(400).json({ error: 'Дата не может быть в прошлом' });
  const seats = Number(seatsTotal);
  const price = round2(pricePerSeat);
  const minFare = round2(db.settings.intercityMinPricePerSeat || 100);
  if (!Number.isInteger(seats) || seats < 2 || seats > 6) return res.status(400).json({ error: 'Количество мест — от 2 до 6' });
  if (!Number.isFinite(price) || price < minFare) {
    return res.status(400).json({ error: `Цена места ниже тарифа админа — минимум ${minFare} ₸`, code: 'MIN_TARIFF' });
  }
  const trip = {
    id: uid('t'), driverId: req.user.id, from: String(from).trim(), to: String(to).trim(),
    fromPoint: cityPoint(from), toPoint: cityPoint(to),
    date, time, pricePerSeat: price, seatsTotal: seats, seatsTaken: 0,
    luggageIncluded: !!luggageIncluded, luggagePrice: luggageIncluded ? 0 : round2(luggagePrice || 0),
    comment: String(comment || '').trim().slice(0, 180), status: 'scheduled', passengers: [], offers: [], createdAt: nowIso(),
  };
  db.intercityTrips.unshift(trip);
  save();
  res.json({ trip: intercityView(trip, req.user) });
});

app.post('/api/intercity/trips/:id/book', auth, role('passenger'), (req, res) => {
  const trip = db.intercityTrips.find((t) => t.id === req.params.id);
  if (!trip) return res.status(404).json({ error: 'Рейс не найден' });
  if (trip.status !== 'scheduled') return res.status(409).json({ error: 'Бронирование закрыто' });
  if (trip.driverId === req.user.id) return res.status(400).json({ error: 'Нельзя бронировать свой рейс' });
  if (trip.passengers.some((p) => p.userId === req.user.id)) return res.status(409).json({ error: 'Вы уже забронировали этот рейс' });
  if ((trip.offers || []).some((o) => o.userId === req.user.id && o.status === 'pending')) {
    return res.status(409).json({ error: 'У вас уже есть предложение по этому рейсу' });
  }
  const seats = Math.max(1, Math.min(4, Number(req.body?.seats) || 1));
  const seatNumbers = Array.isArray(req.body?.seatNumbers) ? [...new Set(req.body.seatNumbers.map(Number))] : [];
  const occupied = new Set([
    ...trip.passengers.flatMap((p) => p.seatNumbers),
    ...(trip.offers || []).filter((o) => o.status === 'pending').flatMap((o) => o.seatNumbers),
  ]);
  if (seatNumbers.length !== seats || seatNumbers.some((n) => n < 1 || n > trip.seatsTotal || occupied.has(n))) {
    return res.status(400).json({ error: 'Выберите свободные места' });
  }
  if (trip.seatsTotal - trip.seatsTaken - (trip.offers || []).filter((o) => o.status === 'pending').reduce((a, o) => a + o.seats, 0) < seats) {
    return res.status(409).json({ error: 'Недостаточно свободных мест' });
  }
  const luggage = Math.max(0, Math.min(4, Number(req.body?.luggage) || 0));
  const minFare = round2(db.settings.intercityMinPricePerSeat || 100);
  const requested = req.body?.pricePerSeat === undefined ? trip.pricePerSeat : round2(req.body.pricePerSeat);
  if (!Number.isFinite(requested) || requested < minFare) {
    return res.status(400).json({ error: `Ваша цена ниже тарифа админа — минимум ${minFare} ₸ за место`, code: 'MIN_TARIFF' });
  }
  const paymentMethod = req.body?.paymentMethod === 'transfer' ? 'transfer' : 'cash';

  // Passenger offers a lower price: create a pending offer, the driver confirms it.
  if (requested < trip.pricePerSeat) {
    const total = round2(requested * seats + trip.luggagePrice * luggage);
    const offer = {
      id: uid('o'), tripId: trip.id, userId: req.user.id, pricePerSeat: requested,
      seats, seatNumbers, luggage, total, paymentMethod, status: 'pending', createdAt: nowIso(),
    };
    trip.offers = trip.offers || [];
    trip.offers.push(offer);
    notify(trip.driverId, 'offer',
      `${req.user.name} (${(req.user.rating || 0).toFixed(1)}★) предлагает ${requested.toLocaleString('ru-RU')} ₸/место · ${seatsLabel(seats)} · багаж ${luggage}. ${trip.from} → ${trip.to}`,
      '#/intercity');
    notify(req.user.id, 'offer', `Предложение ${requested.toLocaleString('ru-RU')} ₸/место отправлено водителю ${userById(trip.driverId).name}.`, '#/intercity');
    save();
    return res.json({ pending: true, offer, trip: intercityView(trip, req.user), payment: 'direct' });
  }

  const total = round2(trip.pricePerSeat * seats + trip.luggagePrice * luggage);
  trip.passengers.push({ userId: req.user.id, seats, seatNumbers, luggage, pricePerSeat: trip.pricePerSeat, paid: total, paymentMethod, bookedAt: nowIso() });
  trip.seatsTaken += seats;
  ensureChat(trip.driverId, req.user.id, { type: 'intercity', id: trip.id }, `${trip.from} → ${trip.to}`);
  notify(trip.driverId, 'booking',
    `${req.user.name} (${(req.user.rating || 0).toFixed(1)}★): ${seatsLabel(seats)}, багаж ${luggage}, ${total.toLocaleString('ru-RU')} ₸. ${trip.from} → ${trip.to}, ${trip.date} в ${trip.time}`,
    '#/intercity');
  save();
  res.json({ pending: false, trip: intercityView(trip, req.user), payment: 'direct' });
});

app.post('/api/intercity/trips/:id/offers/:offerId/accept', auth, role('driver'), (req, res) => {
  const trip = db.intercityTrips.find((t) => t.id === req.params.id);
  if (!trip || trip.driverId !== req.user.id) return res.status(404).json({ error: 'Рейс не найден' });
  if (trip.status !== 'scheduled') return res.status(409).json({ error: 'Рейс уже отправлен' });
  const offer = (trip.offers || []).find((o) => o.id === req.params.offerId && o.status === 'pending');
  if (!offer) return res.status(404).json({ error: 'Предложение не найдено' });
  const passenger = userById(offer.userId);
  if (!passenger) return res.status(404).json({ error: 'Пассажир не найден' });
  const occupied = new Set([
    ...trip.passengers.flatMap((p) => p.seatNumbers),
    ...(trip.offers || []).filter((o) => o.id !== offer.id && o.status === 'pending').flatMap((o) => o.seatNumbers),
  ]);
  if (offer.seatNumbers.some((n) => occupied.has(n))) {
    return res.status(409).json({ error: 'Места уже заняты другим пассажиром', code: 'SEATS_TAKEN' });
  }
  trip.passengers.push({
    userId: passenger.id, seats: offer.seats, seatNumbers: offer.seatNumbers, luggage: offer.luggage,
    pricePerSeat: offer.pricePerSeat, paid: offer.total, paymentMethod: offer.paymentMethod || 'cash', bookedAt: nowIso(),
  });
  trip.seatsTaken += offer.seats;
  offer.status = 'accepted';
  offer.acceptedAt = nowIso();
  (trip.offers || []).filter((o) => o.id !== offer.id && o.status === 'pending'
    && o.seatNumbers.some((n) => offer.seatNumbers.includes(n))).forEach((o) => {
    o.status = 'rejected';
    notify(o.userId, 'offer', `Ваше предложение отклонено: места на ${trip.from} → ${trip.to} уже заняты.`, '#/intercity');
  });
  ensureChat(trip.driverId, passenger.id, { type: 'intercity', id: trip.id }, `${trip.from} → ${trip.to}`);
  notify(passenger.id, 'booking', `Водитель принял вашу цену ${offer.pricePerSeat.toLocaleString('ru-RU')} ₸/место. Оплата напрямую: ${offer.total.toLocaleString('ru-RU')} ₸.`, '#/intercity');
  notify(req.user.id, 'booking', `Вы приняли предложение ${passenger.name}: ${seatsLabel(offer.seats)}, ${offer.total.toLocaleString('ru-RU')} ₸.`, '#/intercity');
  save();
  res.json({ trip: intercityView(trip, req.user), offer });
});

app.post('/api/intercity/trips/:id/offers/:offerId/decline', auth, role('driver'), (req, res) => {
  const trip = db.intercityTrips.find((t) => t.id === req.params.id);
  if (!trip || trip.driverId !== req.user.id) return res.status(404).json({ error: 'Рейс не найден' });
  const offer = (trip.offers || []).find((o) => o.id === req.params.offerId && o.status === 'pending');
  if (!offer) return res.status(404).json({ error: 'Предложение не найдено' });
  offer.status = 'declined';
  offer.declinedAt = nowIso();
  notify(offer.userId, 'offer', `Водитель отклонил вашу цену по маршруту ${trip.from} → ${trip.to}.`, '#/intercity');
  save();
  res.json({ trip: intercityView(trip, req.user), offer });
});

app.post('/api/intercity/trips/:id/depart', auth, role('driver'), (req, res) => {
  const trip = db.intercityTrips.find((t) => t.id === req.params.id);
  if (!trip || trip.driverId !== req.user.id) return res.status(404).json({ error: 'Рейс не найден' });
  if (trip.status !== 'scheduled') return res.status(409).json({ error: 'Рейс уже отправлен' });
  const gross = round2(sum(trip.passengers, 'paid'));
  const commission = round2(gross * db.settings.commissionIntercity / 100);
  trip.status = 'departed';
  trip.departedAt = nowIso();
  (trip.offers || []).filter((o) => o.status === 'pending').forEach((o) => {
    o.status = 'rejected';
    notify(o.userId, 'offer', `Рейс ${trip.from} → ${trip.to} отправился. Ваше предложение больше не активно.`, '#/intercity');
  });
  trip.passengers.forEach((p) => notify(p.userId, 'trip', `Рейс ${trip.from} → ${trip.to} отправился. Хорошей дороги!`, '#/intercity'));
  save();
  res.json({
    trip: intercityView(trip, req.user), gross, commission,
    message: 'Оплата пассажиров напрямую. Комиссия спишется с баланса после прибытия.',
  });
});

app.post('/api/intercity/trips/:id/complete', auth, role('driver'), (req, res) => {
  const trip = db.intercityTrips.find((t) => t.id === req.params.id);
  if (!trip || trip.driverId !== req.user.id) return res.status(404).json({ error: 'Рейс не найден' });
  if (trip.status !== 'departed') return res.status(409).json({ error: 'Рейс ещё не отправлен' });
  const gross = round2(sum(trip.passengers, 'paid'));
  const commission = round2(gross * db.settings.commissionIntercity / 100);
  req.user.balance = round2(req.user.balance - commission);
  if (commission > 0) {
    addTx(req.user.id, 'commission', -commission, `Комиссия сервиса ${db.settings.commissionIntercity}% (межгород): ${trip.from} → ${trip.to}`);
  }
  trip.status = 'completed';
  trip.completedAt = nowIso();
  trip.arrivedAt = trip.completedAt;
  trip.passengers.forEach((p) => notify(p.userId, 'review', `Рейс ${trip.from} → ${trip.to} завершён. Оплатите водителю напрямую и оцените поездку.`, '#/intercity'));
  if (req.user.balance <= 0) notify(req.user.id, 'balance', `Баланс комиссии ${req.user.balance.toLocaleString('ru-RU')} ₸. Заказы заблокированы — пополните баланс.`, '#/wallet');

  const today = new Date().toISOString().slice(0, 10);
  const [h, m] = String(trip.time || '08:00').split(':').map(Number);
  const late = h + 3 > 23;
  const retDate = late
    ? new Date(new Date(`${trip.date}T00:00:00`).getTime() + 86400000).toISOString().slice(0, 10)
    : (trip.date < today ? today : trip.date);
  const returnSuggestion = {
    from: trip.to, to: trip.from,
    date: retDate, time: late ? '09:00' : addHours(trip.time, 3),
    pricePerSeat: trip.pricePerSeat, seatsTotal: trip.seatsTotal,
    luggageIncluded: trip.luggageIncluded, luggagePrice: trip.luggagePrice,
    comment: `Обратный рейс · ${trip.from} → ${trip.to}`,
    sourceTripId: trip.id,
  };
  save();
  res.json({
    trip: intercityView(trip, req.user), gross, commission,
    balance: req.user.balance, returnSuggestion,
  });
});

app.post('/api/intercity/trips/:id/cancel', auth, role('driver'), (req, res) => {
  const trip = db.intercityTrips.find((t) => t.id === req.params.id);
  if (!trip || trip.driverId !== req.user.id) return res.status(404).json({ error: 'Рейс не найден' });
  if (trip.status !== 'scheduled') return res.status(409).json({ error: 'Нельзя отменить отправленный рейс' });
  trip.passengers.forEach((p) => {
    notify(p.userId, 'trip', `Рейс ${trip.from} → ${trip.to} отменён. Оплата напрямую не потребовалась.`, '#/intercity');
  });
  trip.status = 'cancelled';
  trip.cancelledAt = nowIso();
  save();
  res.json({ trip: intercityView(trip, req.user) });
});

// ---------- verification ----------
const VERIFICATION_STEPS = ['passport', 'license', 'car', 'selfie'];

app.get('/api/verification', auth, role('driver'), (req, res) => {
  res.json({ verification: req.user.verification, verified: req.user.verified, car: req.user.car, steps: VERIFICATION_STEPS });
});

app.post('/api/verification', auth, role('driver'), (req, res) => {
  const photos = req.body?.photos || (req.body?.photo ? { selfie: req.body.photo } : null);
  if (!photos || typeof photos !== 'object') return res.status(400).json({ error: 'Приложите фото документов, автомобиля и селфи' });
  const missing = VERIFICATION_STEPS.filter((k) => !photos[k] || !String(photos[k]).startsWith('data:image/'));
  if (missing.length) {
    const labels = { passport: 'паспорт', license: 'водительское удостоверение', car: 'автомобиль', selfie: 'селфи' };
    return res.status(400).json({ error: `Не хватает фото: ${missing.map((k) => labels[k]).join(', ')}` , code: 'MISSING_PHOTOS', missing });
  }
  const total = VERIFICATION_STEPS.reduce((a, k) => a + String(photos[k]).length, 0);
  if (total > 16_000_000) return res.status(413).json({ error: 'Фото слишком большие' });
  const normalized = Object.fromEntries(VERIFICATION_STEPS.map((k) => [k, String(photos[k])]));
  req.user.verification = {
    status: 'pending', photos: normalized, photo: normalized.selfie, submittedAt: nowIso(),
  };
  req.user.photo = normalized.selfie;
  req.user.verified = false;
  db.users.filter((u) => u.role === 'admin').forEach((a) => notify(a.id, 'verification', `${req.user.name} отправил документы и фото авто на верификацию`, '#/admin/verification'));
  save();
  res.json({ verification: req.user.verification });
});

// ---------- chats ----------
app.get('/api/chats', auth, (req, res) => {
  const chats = db.chats.filter((c) => c.participants.includes(req.user.id))
    .map((c) => chatView(c, req.user))
    .sort((a, b) => new Date(b.updatedAt) - new Date(a.updatedAt));
  res.json({ chats });
});

app.get('/api/chats/:id', auth, (req, res) => {
  const chat = db.chats.find((c) => c.id === req.params.id && c.participants.includes(req.user.id));
  if (!chat) return res.status(404).json({ error: 'Чат не найден' });
  chat.lastRead = chat.lastRead || {};
  chat.lastRead[req.user.id] = Date.now();
  db.notifications.filter((n) => n.userId === req.user.id && n.link && n.link.includes(chat.id)).forEach((n) => { n.read = true; });
  save();
  res.json({
    chat: chatView(chat, req.user),
    messages: chat.messages.map((m) => ({ ...m, mine: m.senderId === req.user.id })),
  });
});

app.post('/api/chats/:id/messages', auth, (req, res) => {
  const chat = db.chats.find((c) => c.id === req.params.id && c.participants.includes(req.user.id));
  if (!chat) return res.status(404).json({ error: 'Чат не найден' });
  const text = String(req.body?.text || '').trim().slice(0, 1000);
  if (!text) return res.status(400).json({ error: 'Сообщение пустое' });
  const message = { id: uid('m'), senderId: req.user.id, text, at: nowIso() };
  chat.messages.push(message);
  chat.lastRead = chat.lastRead || {};
  chat.lastRead[req.user.id] = Date.now();
  chat.participants.filter((p) => p !== req.user.id)
    .forEach((p) => notify(p, 'chat', `${req.user.name}: «${text.slice(0, 80)}»`, `#/chats/${chat.id}`));
  save();
  res.json({ message: { ...message, mine: true } });
});

// ---------- calls ----------
app.post('/api/calls', auth, (req, res) => {
  const peer = userById(req.body?.peerId);
  if (!peer) return res.status(404).json({ error: 'Абонент не найден' });
  const suffix = String(10 + (db.calls.length % 80)).padStart(2, '0');
  const call = {
    id: uid('call'), fromId: req.user.id, toId: peer.id,
    maskedMine: `+7 800 555-01-${suffix}`, maskedPeer: `+7 800 555-02-${suffix}`,
    ref: req.body?.ref || null, status: 'active', startedAt: nowIso(), duration: 0,
  };
  db.calls.unshift(call);
  save();
  res.json({ call, peer: publicUser(peer, req.user) });
});

app.post('/api/calls/:id/end', auth, (req, res) => {
  const call = db.calls.find((c) => c.id === req.params.id && (c.fromId === req.user.id || c.toId === req.user.id));
  if (!call) return res.status(404).json({ error: 'Звонок не найден' });
  call.status = 'ended';
  call.endedAt = nowIso();
  call.duration = Math.max(0, Math.round(Number(req.body?.duration) || 0));
  save();
  res.json({ call });
});

// ---------- SOS ----------
app.post('/api/sos', auth, (req, res) => {
  const alert = {
    id: uid('sos'), userId: req.user.id, role: req.user.role,
    location: String(req.body?.location || 'Местоположение не указано').slice(0, 200),
    tripRef: req.body?.tripRef || null, status: 'new', createdAt: nowIso(),
  };
  db.sos.unshift(alert);
  db.users.filter((u) => u.role === 'admin').forEach((a) => notify(a.id, 'sos', `SOS от ${req.user.name}: ${alert.location}`, '#/admin/sos'));
  save();
  res.json({ alert });
});

// ---------- reviews ----------
app.post('/api/reviews', auth, (req, res) => {
  const { toId, tripRef, rating, text } = req.body || {};
  const target = userById(toId);
  if (!target) return res.status(404).json({ error: 'Пользователь не найден' });
  const score = Math.max(1, Math.min(5, Number(rating) || 0));
  if (!score) return res.status(400).json({ error: 'Поставьте оценку' });
  if (tripRef && db.reviews.some((r) => r.fromId === req.user.id && r.toId === toId
    && r.tripRef?.type === tripRef.type && r.tripRef?.id === tripRef.id)) {
    return res.status(409).json({ error: 'Вы уже оценили эту поездку' });
  }
  const review = {
    id: uid('rv'), fromId: req.user.id, toId, tripRef: tripRef || null,
    rating: score, text: String(text || '').trim().slice(0, 500), createdAt: nowIso(),
  };
  db.reviews.unshift(review);
  const count = target.ratingCount || 0;
  target.rating = round2(((target.rating || 0) * count + score) / (count + 1));
  target.ratingCount = count + 1;
  notify(toId, 'review', `${req.user.name} поставил оценку ${score}★`, '#/profile');
  save();
  res.json({ review, user: publicUser(target, req.user) });
});

app.get('/api/users/:id/reviews', auth, (req, res) => {
  const reviews = db.reviews.filter((r) => r.toId === req.params.id).slice(0, 30)
    .map((r) => ({ ...r, from: publicUser(userById(r.fromId), req.user) }));
  res.json({ reviews });
});
app.get('/api/users/:id/profile', auth, (req, res) => {
  const target = userById(req.params.id);
  if (!target) return res.status(404).json({ error: 'Пользователь не найден' });
  if (target.id !== req.user.id && target.role !== 'driver') {
    return res.status(403).json({ error: 'Публичный профиль доступен только для водителей' });
  }
  const city = db.cityRequests.filter((r) => r.status === 'completed'
    && (r.driverId === target.id || r.passengerId === target.id));
  const intercity = db.intercityTrips.filter((t) => t.status === 'completed'
    && (t.driverId === target.id || t.passengers.some((p) => p.userId === target.id)));
  const history = [
    ...city.map((r) => {
      const isDriver = r.driverId === target.id;
      const peerId = isDriver ? r.passengerId : r.driverId;
      return {
        type: 'city', id: r.id, role: isDriver ? 'driver' : 'passenger',
        from: r.from, to: r.to, at: r.completedAt || r.createdAt,
        price: r.agreedPrice ?? r.offeredPrice, passengers: r.passengers || 1,
        peer: publicUser(userById(peerId), req.user),
      };
    }),
    ...intercity.map((t) => {
      const isDriver = t.driverId === target.id;
      const booking = t.passengers.find((p) => p.userId === target.id);
      const peerId = isDriver ? t.passengers[0]?.userId : t.driverId;
      return {
        type: 'intercity', id: t.id, role: isDriver ? 'driver' : 'passenger',
        from: t.from, to: t.to, at: t.completedAt || `${t.date}T${t.time}`,
        price: t.pricePerSeat, paid: isDriver ? round2(sum(t.passengers, 'paid')) : booking?.paid,
        passengers: t.passengers.length, peer: publicUser(userById(peerId), req.user),
      };
    }),
  ].sort((a, b) => new Date(b.at) - new Date(a.at)).slice(0, 20);
  const reviews = db.reviews.filter((r) => r.toId === target.id).slice(0, 12)
    .map((r) => ({ ...r, from: publicUser(userById(r.fromId), req.user) }));
  res.json({
    user: publicUser(target, req.user),
    stats: {
      completedTrips: history.length,
      cityTrips: city.length,
      intercityTrips: intercity.length,
      rating: round2(target.rating || 0),
      ratingCount: target.ratingCount || 0,
      memberSince: target.createdAt,
    },
    reviews,
    history,
  });
});


// ---------- notifications ----------
app.get('/api/notifications', auth, (req, res) => {
  const items = db.notifications.filter((n) => n.userId === req.user.id).slice(0, 40);
  res.json({ notifications: items });
});

app.post('/api/notifications/read', auth, (req, res) => {
  db.notifications.filter((n) => n.userId === req.user.id).forEach((n) => { n.read = true; });
  save();
  res.json({ ok: true });
});

// ---------- admin ----------
app.get('/api/admin/overview', auth, role('admin'), (req, res) => {
  const completedCity = db.cityRequests.filter((r) => r.status === 'completed');
  const departed = db.intercityTrips.filter((t) => ['departed', 'completed'].includes(t.status));
  const commissionEarned = round2(
    completedCity.reduce((a, r) => a + (r.agreedPrice ?? r.offeredPrice) * db.settings.commissionCity / 100, 0)
    + departed.reduce((a, t) => a + sum(t.passengers, 'paid') * db.settings.commissionIntercity / 100, 0),
  );
  res.json({
    stats: {
      users: db.users.length,
      drivers: db.users.filter((u) => u.role === 'driver').length,
      verifiedDrivers: db.users.filter((u) => u.role === 'driver' && u.verified).length,
      activeTrips: db.cityRequests.filter((r) => ['accepted', 'in_progress'].includes(r.status)).length
        + db.intercityTrips.filter((t) => t.status === 'departed').length,
      completedTrips: completedCity.length + db.intercityTrips.filter((t) => t.status === 'completed').length,
      grossRevenue: round2(completedCity.reduce((a, r) => a + (r.agreedPrice ?? r.offeredPrice), 0) + departed.reduce((a, t) => a + sum(t.passengers, 'paid'), 0)),
      commissionEarned,
      pendingVerifications: db.users.filter((u) => u.verification?.status === 'pending').length,
      openSos: db.sos.filter((s) => s.status === 'new').length,
    },
    settings: db.settings,
    verificationQueue: db.users.filter((u) => u.verification?.status === 'pending')
      .map((u) => ({ user: publicUser(u, req.user), photo: u.verification.photo, photos: u.verification.photos || { selfie: u.verification.photo }, submittedAt: u.verification.submittedAt })),
    sos: db.sos.slice(0, 20).map((s) => ({ ...s, user: publicUser(userById(s.userId), req.user) })),
    recentTransactions: db.transactions.slice(0, 12).map((t) => ({ ...t, user: publicUser(userById(t.userId), req.user) })),
    users: db.users.map((u) => publicUser(u, req.user)),
    cityRequests: db.cityRequests.slice(0, 8),
    intercityTrips: db.intercityTrips.slice(0, 8),
  });
});

app.patch('/api/admin/settings', auth, role('admin'), (req, res) => {
  const city = Number(req.body?.commissionCity);
  const inter = Number(req.body?.commissionIntercity);
  if (!Number.isFinite(city) || city < 0 || city > 40) return res.status(400).json({ error: 'Комиссия города: 0–40%' });
  if (!Number.isFinite(inter) || inter < 0 || inter > 40) return res.status(400).json({ error: 'Комиссия межгорода: 0–40%' });
  if (req.body?.cityRadiusKm !== undefined) {
    const radius = Number(req.body.cityRadiusKm);
    if (!Number.isFinite(radius) || radius < 1 || radius > 20) return res.status(400).json({ error: 'Радиус города: 1–20 км' });
    db.settings.cityRadiusKm = round2(radius);
  }
  if (req.body?.intercityMinPricePerSeat !== undefined) {
    const minFare = Number(req.body.intercityMinPricePerSeat);
    if (!Number.isFinite(minFare) || minFare < 100 || minFare > 3000) {
      return res.status(400).json({ error: 'Минимальный тариф межгорода: 100–3000 ₸' });
    }
    db.settings.intercityMinPricePerSeat = round2(minFare);
  }
  db.settings.commissionCity = round2(city);
  db.settings.commissionIntercity = round2(inter);
  save();
  res.json({ settings: db.settings });
});

app.post('/api/admin/verification/:userId', auth, role('admin'), (req, res) => {
  const user = userById(req.params.userId);
  if (!user || user.role !== 'driver') return res.status(404).json({ error: 'Водитель не найден' });
  const action = req.body?.action;
  if (!['approve', 'reject'].includes(action)) return res.status(400).json({ error: 'Неизвестное действие' });
  user.verification = { ...user.verification, status: action === 'approve' ? 'approved' : 'rejected', reviewedAt: nowIso(), reviewerId: req.user.id };
  user.verified = action === 'approve';
  notify(user.id, 'verification', action === 'approve'
    ? 'Верификация пройдена. Доступ к заказам открыт.'
    : 'Верификация отклонена. Отправьте новое фото.', '#/verification');
  save();
  res.json({ user: publicUser(user, req.user) });
});

app.post('/api/admin/users/:id/balance', auth, role('admin'), (req, res) => {
  const user = userById(req.params.id);
  if (!user) return res.status(404).json({ error: 'Пользователь не найден' });
  const amount = round2(req.body?.amount);
  if (!Number.isFinite(amount) || amount === 0) return res.status(400).json({ error: 'Укажите сумму' });
  user.balance = round2(Math.max(0, user.balance + amount));
  addTx(user.id, 'adjustment', amount, String(req.body?.reason || 'Корректировка администратором'));
  notify(user.id, 'wallet', `Баланс изменён администратором на ${amount > 0 ? '+' : ''}${amount} ₸`, '#/wallet');
  save();
  res.json({ user: publicUser(user, req.user) });
});

app.post('/api/admin/sos/:id/resolve', auth, role('admin'), (req, res) => {
  const alert = db.sos.find((s) => s.id === req.params.id);
  if (!alert) return res.status(404).json({ error: 'Сигнал не найден' });
  alert.status = 'resolved';
  alert.resolvedAt = nowIso();
  alert.resolvedBy = req.user.id;
  notify(alert.userId, 'sos', 'Служба безопасности обработала ваш сигнал SOS. С вами свяжутся.', '#/profile');
  save();
  res.json({ alert });
});

app.post('/api/admin/reset', auth, role('admin'), (req, res) => {
  db = resetDb();
  res.json({ ok: true });
});

app.get('/api/admin/integrations/sms', auth, role('admin'), (req, res) => {
  res.json({ sms: smsGateway.status() });
});

app.get('/api/admin/integrations/autocall', auth, role('admin'), (req, res) => {
  res.json({ autocall: publicAutocallState() });
});

app.get('/api/admin/integrations/autocall/balance', auth, role('admin'), async (req, res) => {
  if (!autocall.configured) {
    return res.status(503).json({
      error: 'AutoCall не настроен',
      code: 'AUTOCALL_NOT_CONFIGURED',
      required: ['AUTOCALL_API_KEY'],
      autocall: publicAutocallState(),
    });
  }
  const state = await refreshAutocallBalance({ force: req.query.refresh === '1' });
  if (state.error) {
    return res.status(502).json({
      error: 'Не удалось получить баланс AutoCall',
      code: state.error.code,
      retryAfter: state.error.retryAfter,
      autocall: state,
    });
  }
  res.json({ autocall: state });
});

app.get('/api/admin/integrations/google', auth, role('admin'), (req, res) => {
  const config = googleAuth.configured ? googleAuth.publicConfig() : null;
  res.json({
    google: {
      enabled: googleAuth.configured,
      provider: 'firebase',
      authDomain: config?.authDomain || null,
      projectId: config?.projectId || null,
      required: googleAuth.configured ? [] : ['FIREBASE_API_KEY', 'FIREBASE_AUTH_DOMAIN', 'FIREBASE_PROJECT_ID', 'FIREBASE_APP_ID'],
    },
  });
});

app.get('/api/deploy/status', (req, res) => {
  if (!DEPLOY_TOKEN) return res.status(503).json({ error: 'Deploy is not configured' });
  if (!sameSecret(deployTokenFrom(req), DEPLOY_TOKEN)) return res.status(401).json({ error: 'Invalid deploy token' });
  res.json(readDeployStatus());
});

app.post('/api/deploy', (req, res) => {
  if (!DEPLOY_TOKEN) return res.status(503).json({ error: 'Deploy is not configured' });
  if (!sameSecret(deployTokenFrom(req), DEPLOY_TOKEN)) return res.status(401).json({ error: 'Invalid deploy token' });
  const current = readDeployStatus();
  if (current.status === 'running') return res.status(409).json({ error: 'Deploy already running', ...current });

  const sha = String(req.body?.sha || '').slice(0, 40);
  const started = { status: 'running', sha, startedAt: nowIso(), finishedAt: null, message: 'Deploy started' };
  writeDeployStatus(started);

  const logFd = fs.openSync(DEPLOY_LOG_FILE, 'a');
  const child = spawn('bash', [path.join(__dirname, '..', 'scripts', 'deploy-server.sh')], {
    cwd: path.join(__dirname, '..', '..'),
    detached: true,
    stdio: ['ignore', logFd, logFd],
    env: { ...process.env, KOKTAXI_DEPLOY_SHA: sha },
  });
  child.unref();
  res.status(202).json({ ok: true, ...started });
});

app.get('/api/health', (req, res) => res.json({ ok: true, app: 'KokTaxi', time: nowIso(), sha: process.env.KOKTAXI_DEPLOY_SHA || null }));

app.use((req, res, next) => {
  if (req.method === 'GET' && !req.path.startsWith('/api/')) {
    return res.sendFile(path.join(__dirname, '..', 'public', 'index.html'));
  }
  next();
});

app.use((err, req, res, next) => {
  console.error(err);
  res.status(500).json({ error: 'Внутренняя ошибка сервера' });
});

if (autocall.configured) {
  refreshAutocallBalance({ force: true }).then((state) => {
    if (state.error) console.warn(`[KokTaxi] Autocall balance check failed: ${state.error.code}`);
    else console.log(`[KokTaxi] Autocall balance: ${state.balance} ${state.currency}`);
  });
  const intervalMs = Number(process.env.AUTOCALL_BALANCE_CHECK_MS || 0);
  if (Number.isFinite(intervalMs) && intervalMs > 0) {
    const timer = setInterval(() => { refreshAutocallBalance({ force: true }).catch(() => {}); }, intervalMs);
    timer.unref();
  }
}

app.listen(PORT, '0.0.0.0', () => console.log(`KokTaxi running on http://0.0.0.0:${PORT}`));
