import crypto from 'node:crypto';

const AUTOCALL_BASE_URL = 'https://autocall.kz/api/v1';

export const normalizePhone = (phone) => String(phone || '').replace(/[^\d+]/g, '');

export const toE164 = (phone) => {
  const digits = String(phone || '').replace(/\D/g, '');
  if (!digits) return '';
  if (digits.length === 11 && digits.startsWith('8')) return `+7${digits.slice(1)}`;
  if (digits.length === 11) return `+${digits}`;
  if (digits.length === 10) return `+7${digits}`;
  return `+${digits}`;
};

const clamp = (value, min, max, fallback) => {
  const number = Number(value);
  return Number.isFinite(number) ? Math.min(max, Math.max(min, number)) : fallback;
};

export function createSmsGateway({
  provider = process.env.SMS_PROVIDER,
  providerUrl = process.env.SMS_PROVIDER_URL,
  providerToken = process.env.SMS_PROVIDER_TOKEN,
  sender = process.env.SMS_SENDER,
  debug = process.env.SMS_DEBUG !== 'false',
  autocallApiKey = process.env.AUTOCALL_API_KEY,
  autocallBaseUrl = process.env.AUTOCALL_BASE_URL || AUTOCALL_BASE_URL,
  autocallBrand = process.env.AUTOCALL_SMS_BRAND || sender || 'KokTaxi',
  autocallLanguage = process.env.AUTOCALL_SMS_LANGUAGE || 'ru',
  autocallTtl = process.env.AUTOCALL_OTP_TTL || 300,
  autocallTimeoutMs = process.env.AUTOCALL_TIMEOUT_MS || 8000,
  autocallCallbackUrl = process.env.AUTOCALL_OTP_CALLBACK_URL,
  maxOutbox = 100,
  fetchImpl = fetch,
  logger = console,
} = {}) {
  const outbox = [];
  const requested = String(provider || '').trim().toLowerCase();
  const mode = requested === 'autocall' ? 'autocall' : providerUrl ? 'http' : 'log';
  const root = String(autocallBaseUrl || AUTOCALL_BASE_URL).replace(/\/+$/, '');
  const ttl = clamp(autocallTtl, 30, 300, 300);
  const timeoutMs = clamp(autocallTimeoutMs, 1000, 30000, 8000);
  const language = ['ru', 'kk', 'en'].includes(autocallLanguage) ? autocallLanguage : 'ru';

  async function sendAutocall({ item, code, purpose }) {
    if (!autocallApiKey) throw new Error('AutoCall API key is not configured');

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const payload = {
        number: toE164(item.phone),
        ...(code ? { code: String(code) } : {}),
        ...(autocallBrand ? { brand: String(autocallBrand).slice(0, 30) } : {}),
        language,
        ttl,
        ...(purpose ? { custom_id: String(purpose).slice(0, 64) } : {}),
        ...(autocallCallbackUrl ? { callback_url: autocallCallbackUrl } : {}),
      };
      const response = await fetchImpl(`${root}/otp/sms`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${autocallApiKey}`,
          Accept: 'application/json',
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(payload),
        signal: controller.signal,
      });
      const raw = await response.text().catch(() => '');
      let data = null;
      if (raw) {
        try { data = JSON.parse(raw); } catch { /* non-JSON provider response */ }
      }
      if (!response.ok) {
        const detail = String(data?.message || data?.error || raw || '').slice(0, 200);
        const error = new Error(`AutoCall OTP ${response.status}${detail ? `: ${detail}` : ''}`);
        error.status = response.status;
        error.code = response.status === 401 || response.status === 403
          ? 'AUTOCALL_AUTH'
          : response.status === 402
            ? 'AUTOCALL_BALANCE'
            : response.status === 429
              ? 'AUTOCALL_RATE_LIMIT'
              : 'AUTOCALL_REJECTED';
        throw error;
      }
      item.providerId = data?.id ?? null;
      item.providerStatus = data?.status ?? null;
      item.providerCost = data?.cost ?? null;
      logger.log(`[KokTaxi SMS] ${item.phone}: AutoCall OTP ${item.providerStatus || 'sent'}`);
      return { delivery: 'autocall', item, providerId: item.providerId };
    } catch (err) {
      if (err?.name === 'AbortError') throw new Error('AutoCall OTP timeout');
      throw err;
    } finally {
      clearTimeout(timer);
    }
  }

  async function send({ to, text, code, purpose }) {
    const item = {
      id: `sms_${crypto.randomBytes(6).toString('hex')}`,
      phone: normalizePhone(to),
      text,
      code,
      purpose,
      at: new Date().toISOString(),
      provider: mode,
      providerId: null,
      providerStatus: null,
      providerCost: null,
    };
    outbox.unshift(item);
    if (outbox.length > maxOutbox) outbox.length = maxOutbox;

    if (mode === 'log') {
      logger.log(`[KokTaxi SMS] ${item.phone}: ${text}`);
      return { delivery: 'log', item, providerId: null };
    }

    if (mode === 'autocall') return sendAutocall({ item, code, purpose });

    logger.log(`[KokTaxi SMS] ${item.phone}: HTTP provider`);
    const response = await fetchImpl(providerUrl, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(providerToken ? { Authorization: `Bearer ${providerToken}` } : {}),
      },
      body: JSON.stringify({ to: item.phone, text, ...(sender ? { from: sender } : {}) }),
    });
    if (!response.ok) {
      const body = await response.text().catch(() => '');
      throw new Error(`SMS provider ${response.status}${body ? `: ${body.slice(0, 200)}` : ''}`);
    }
    let data = null;
    try { data = await response.json(); } catch { /* provider may return empty body */ }
    item.providerId = data?.id ?? data?.messageId ?? null;
    return { delivery: 'sms', item, providerId: item.providerId };
  }

  const latest = (phone, purpose) => outbox.find((m) => m.phone === normalizePhone(phone) && m.purpose === purpose);

  const status = () => ({
    mode,
    provider: mode,
    configured: mode !== 'autocall' || Boolean(autocallApiKey),
    sender: sender || null,
    brand: mode === 'autocall' ? autocallBrand : null,
    language: mode === 'autocall' ? language : null,
    baseUrl: mode === 'autocall' ? root : null,
    debug,
    outbox: outbox.length,
    lastAt: outbox[0]?.at || null,
  });

  return { send, latest, status, outbox, mode, debug };
}
