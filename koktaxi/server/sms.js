import crypto from 'node:crypto';

export const normalizePhone = (phone) => String(phone || '').replace(/[^\d+]/g, '');

export function createSmsGateway({
  providerUrl = process.env.SMS_PROVIDER_URL,
  providerToken = process.env.SMS_PROVIDER_TOKEN,
  sender = process.env.SMS_SENDER,
  debug = process.env.SMS_DEBUG !== 'false',
  maxOutbox = 100,
  logger = console,
} = {}) {
  const outbox = [];
  const mode = providerUrl ? 'http' : 'log';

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
    };
    outbox.unshift(item);
    if (outbox.length > maxOutbox) outbox.length = maxOutbox;
    logger.log(`[KokTaxi SMS] ${item.phone}: ${text}`);

    if (!providerUrl) return { delivery: 'log', item, providerId: null };

    const response = await fetch(providerUrl, {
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
    provider: mode === 'http' ? 'http' : 'log',
    sender: sender || null,
    debug,
    outbox: outbox.length,
    lastAt: outbox[0]?.at || null,
  });

  return { send, latest, status, outbox, mode, debug };
}
