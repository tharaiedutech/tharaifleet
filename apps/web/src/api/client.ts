import axios, { AxiosError, type AxiosRequestConfig } from 'axios';

let accessToken: string | null = sessionStorage.getItem('tf_at');
export function setAccessToken(t: string | null) {
  accessToken = t;
  if (t) sessionStorage.setItem('tf_at', t);
  else sessionStorage.removeItem('tf_at');
}
export const getAccessToken = () => accessToken;

export const api = axios.create({ baseURL: '/api/v1', withCredentials: true });

api.interceptors.request.use((cfg) => {
  if (accessToken) cfg.headers.Authorization = `Bearer ${accessToken}`;
  return cfg;
});

let refreshing: Promise<string | null> | null = null;
async function refresh(): Promise<string | null> {
  try {
    const { data } = await axios.post('/api/v1/auth/refresh', {}, { withCredentials: true });
    setAccessToken(data.accessToken);
    return data.accessToken;
  } catch {
    setAccessToken(null);
    return null;
  }
}

api.interceptors.response.use(
  (r) => r,
  async (err: AxiosError) => {
    const cfg = err.config as AxiosRequestConfig & { _retried?: boolean };
    if (err.response?.status === 401 && !cfg._retried && !cfg.url?.includes('/auth/')) {
      cfg._retried = true;
      refreshing ??= refresh().finally(() => (refreshing = null));
      const t = await refreshing;
      if (t) return api(cfg);
      window.dispatchEvent(new Event('tf:logout'));
    }
    return Promise.reject(err);
  },
);

/** Friendly message from an API error */
export function errMsg(e: unknown): string {
  const ax = e as AxiosError<any>;
  const m = ax?.response?.data?.message;
  if (Array.isArray(m)) return m.join(', ');
  return m || ax?.message || 'Something went wrong';
}
/** Field errors { field: message } from a 400 */
export function fieldErrors(e: unknown): Record<string, string> {
  return ((e as AxiosError<any>)?.response?.data?.errors as Record<string, string>) ?? {};
}

/** Download a file from an authenticated GET endpoint */
export async function download(url: string, params: Record<string, unknown>, fallbackName: string) {
  const res = await api.get(url, { params, responseType: 'blob' });
  const cd = String(res.headers['content-disposition'] ?? '');
  const name = cd.match(/filename="?([^"]+)"?/)?.[1] ?? fallbackName;
  const href = URL.createObjectURL(res.data);
  const a = document.createElement('a');
  a.href = href;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(href), 2000);
}
