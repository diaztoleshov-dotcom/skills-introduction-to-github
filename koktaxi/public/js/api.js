const TOKEN_KEY = 'koktaxi_token';

export function getToken() {
  return localStorage.getItem(TOKEN_KEY);
}

export function setToken(token) {
  if (token) localStorage.setItem(TOKEN_KEY, token);
  else localStorage.removeItem(TOKEN_KEY);
}

export class ApiError extends Error {
  constructor(message, status, code) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

export async function api(path, options = {}) {
  const headers = { ...(options.headers || {}) };
  const token = getToken();
  if (token) headers.Authorization = `Bearer ${token}`;
  if (options.body !== undefined) headers['Content-Type'] = 'application/json';
  let response;
  try {
    response = await fetch(`/api${path}`, {
      method: options.method || 'GET',
      headers,
      body: options.body === undefined ? undefined : JSON.stringify(options.body),
    });
  } catch {
    throw new ApiError('Нет соединения с сервером', 0);
  }
  let data = null;
  try { data = await response.json(); } catch { /* empty body */ }
  if (!response.ok) {
    if (response.status === 401 && !path.startsWith('/auth')) {
      setToken(null);
      window.dispatchEvent(new CustomEvent('koktaxi:unauthorized'));
    }
    throw new ApiError(data?.error || 'Ошибка запроса', response.status, data?.code);
  }
  return data;
}

export const auth = {
  requestSms: (phone, purpose = 'login') => api('/auth/sms/request', { method: 'POST', body: { phone, purpose } }),
  login: (phone, code) => api('/auth/login', { method: 'POST', body: { phone, code } }),
  register: (payload) => api('/auth/register', { method: 'POST', body: payload }),
  googleConfig: () => api('/auth/google/config'),
  google: (idToken) => api('/auth/google', { method: 'POST', body: { idToken } }),
  googleComplete: (payload) => api('/auth/google/complete', { method: 'POST', body: payload }),
  logout: () => api('/auth/logout', { method: 'POST' }),
};
