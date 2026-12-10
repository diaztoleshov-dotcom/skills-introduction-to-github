const DEFAULT_BASE_URL = 'https://autocall.kz/api/v1';
const DEFAULT_TIMEOUT_MS = 8000;
const DEFAULT_LOW_BALANCE = 200;

export class AutocallError extends Error {
  constructor(message, { code = 'AUTOCALL_ERROR', status = 502, retryAfter = null, cause } = {}) {
    super(message, cause ? { cause } : undefined);
    this.name = 'AutocallError';
    this.code = code;
    this.status = status;
    this.retryAfter = retryAfter;
  }
}

const parseRetryAfter = (value) => {
  if (!value) return null;
  const seconds = Number(value);
  if (Number.isFinite(seconds)) return Math.max(0, Math.round(seconds));
  const date = Date.parse(value);
  return Number.isFinite(date) ? Math.max(0, Math.ceil((date - Date.now()) / 1000)) : null;
};

export function createAutocallClient({
  apiKey = process.env.AUTOCALL_API_KEY,
  baseUrl = process.env.AUTOCALL_BASE_URL || DEFAULT_BASE_URL,
  timeoutMs = Number(process.env.AUTOCALL_TIMEOUT_MS || DEFAULT_TIMEOUT_MS),
  lowBalanceThreshold = Number(process.env.AUTOCALL_LOW_BALANCE || DEFAULT_LOW_BALANCE),
  fetchImpl = fetch,
} = {}) {
  const configured = Boolean(apiKey);
  const root = String(baseUrl || DEFAULT_BASE_URL).replace(/\/+$/, '');
  const timeout = Number.isFinite(timeoutMs) && timeoutMs > 0 ? timeoutMs : DEFAULT_TIMEOUT_MS;
  const threshold = Number.isFinite(lowBalanceThreshold) && lowBalanceThreshold >= 0
    ? lowBalanceThreshold
    : DEFAULT_LOW_BALANCE;

  async function request(path, { method = 'GET', body } = {}) {
    if (!configured) {
      throw new AutocallError('Autocall API key is not configured', {
        code: 'AUTOCALL_NOT_CONFIGURED',
        status: 503,
      });
    }

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeout);
    try {
      let response;
      try {
        response = await fetchImpl(`${root}${path}`, {
          method,
          headers: {
            Authorization: `Bearer ${apiKey}`,
            Accept: 'application/json',
            ...(body ? { 'Content-Type': 'application/json' } : {}),
          },
          ...(body ? { body: JSON.stringify(body) } : {}),
          signal: controller.signal,
        });
      } catch (err) {
        if (err?.name === 'AbortError') {
          throw new AutocallError('Autocall request timed out', {
            code: 'AUTOCALL_TIMEOUT',
            status: 504,
            cause: err,
          });
        }
        throw new AutocallError('Autocall is unavailable', {
          code: 'AUTOCALL_UNAVAILABLE',
          status: 502,
          cause: err,
        });
      }

      const text = await response.text().catch(() => '');
      let data = null;
      if (text) {
        try { data = JSON.parse(text); } catch { /* non-JSON error body */ }
      }

      if (!response.ok) {
        const code = response.status === 401 || response.status === 403
          ? 'AUTOCALL_AUTH'
          : response.status === 429
            ? 'AUTOCALL_RATE_LIMIT'
            : response.status >= 500
              ? 'AUTOCALL_UNAVAILABLE'
              : 'AUTOCALL_REJECTED';
        const retryAfter = parseRetryAfter(response.headers.get('retry-after'))
          ?? (Number.isFinite(Number(data?.retry_after)) ? Number(data.retry_after) : null);
        throw new AutocallError(
          String(data?.message || data?.error || `Autocall HTTP ${response.status}`).slice(0, 300),
          { code, status: response.status, retryAfter },
        );
      }

      return data;
    } finally {
      clearTimeout(timer);
    }
  }

  async function getBalance() {
    const data = await request('/balance');
    const balance = Number(data?.balance);
    if (!Number.isFinite(balance)) {
      throw new AutocallError('Autocall returned an invalid balance', {
        code: 'AUTOCALL_INVALID_RESPONSE',
        status: 502,
      });
    }
    return {
      balance,
      currency: typeof data.currency === 'string' && data.currency ? data.currency : '₸',
      low: balance < threshold,
      threshold,
    };
  }

  const status = () => ({
    provider: 'autocall',
    configured,
    baseUrl: root,
    timeoutMs: timeout,
    lowBalanceThreshold: threshold,
  });

  return { request, getBalance, status, configured };
}
