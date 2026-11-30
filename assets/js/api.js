// Thin client for printgo-backend. All money values are paise.
const cfg = window.PRINTGO_CONFIG || {};
export const API_URL = String(cfg.apiUrl || '').replace(/\/$/, '');
export const WS_URL = String(cfg.wsUrl || '').replace(/\/$/, '');
export const CONFIG = cfg;

const TOKEN_KEY = 'printgo_owner_token';

export const auth = {
  get token() {
    try {
      return localStorage.getItem(TOKEN_KEY);
    } catch {
      return null;
    }
  },
  set token(value) {
    try {
      if (value) localStorage.setItem(TOKEN_KEY, value);
      else localStorage.removeItem(TOKEN_KEY);
    } catch {
      /* private mode */
    }
  },
};

export class ApiError extends Error {
  constructor(status, code, message, extra) {
    super(message || code);
    this.status = status;
    this.code = code;
    this.extra = extra;
  }
}

export async function api(path, { method = 'GET', body, owner = false, query } = {}) {
  const url = new URL(API_URL + path);
  if (query) Object.entries(query).forEach(([k, v]) => v !== undefined && v !== null && v !== '' && url.searchParams.set(k, v));
  const headers = {};
  if (body !== undefined) headers['content-type'] = 'application/json';
  if (owner && auth.token) headers.authorization = `Bearer ${auth.token}`;

  let res;
  try {
    res = await fetch(url, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
  } catch {
    throw new ApiError(0, 'network', 'No internet connection. Check your network and try again.');
  }
  const text = await res.text();
  let data = {};
  try {
    data = text ? JSON.parse(text) : {};
  } catch {
    /* non-JSON */
  }
  if (!res.ok) {
    if (res.status === 401 && owner) {
      auth.token = null;
      window.dispatchEvent(new CustomEvent('printgo:logout'));
    }
    throw new ApiError(res.status, data.error || 'error', data.message || 'Something went wrong. Try again.', data);
  }
  return data;
}

/** PUT a file to a presigned S3 URL with upload progress. */
export function uploadFile(url, file, contentType, onProgress) {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open('PUT', url);
    xhr.setRequestHeader('content-type', contentType);
    xhr.upload.onprogress = (e) => e.lengthComputable && onProgress?.(e.loaded / e.total);
    xhr.onload = () => (xhr.status >= 200 && xhr.status < 300 ? resolve() : reject(new ApiError(xhr.status, 'upload_failed', 'Upload failed. Try again.')));
    xhr.onerror = () => reject(new ApiError(0, 'upload_failed', 'Upload failed. Check your connection and try again.'));
    xhr.send(file);
  });
}

/**
 * Live events over WebSocket with auto-reconnect and keep-alive ping.
 * Returns { close() }.
 */
export function connectLive(token, onEvent, onStatus) {
  if (!WS_URL || !token) return { close() {} };
  let ws;
  let closed = false;
  let retry = 1000;
  let ping;

  const open = () => {
    ws = new WebSocket(`${WS_URL}?token=${encodeURIComponent(token)}`);
    ws.onopen = () => {
      retry = 1000;
      onStatus?.(true);
      clearInterval(ping);
      ping = setInterval(() => ws.readyState === 1 && ws.send('{"action":"ping"}'), 4 * 60 * 1000);
    };
    ws.onmessage = (e) => {
      try {
        const msg = JSON.parse(e.data);
        if (msg.type && msg.type !== 'pong') onEvent(msg);
      } catch {
        /* ignore */
      }
    };
    ws.onclose = () => {
      clearInterval(ping);
      onStatus?.(false);
      if (!closed) setTimeout(open, (retry = Math.min(retry * 2, 30000)));
    };
  };
  open();
  return {
    close() {
      closed = true;
      clearInterval(ping);
      ws?.close();
    },
  };
}
