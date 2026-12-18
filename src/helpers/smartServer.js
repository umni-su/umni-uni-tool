import {invoke} from '@tauri-apps/api/core';
import {smartServerStorage} from '@/store/smart_server_store.js';

export function normalizeServerBase(value) {
  let base = String(value || '').trim().replace(/\/+$/, '');
  if (!base) return '';
  if (!/^https?:\/\//i.test(base)) base = `http://${base}`;
  try {
    const url = new URL(base);
    if (url.protocol !== 'http:' && url.protocol !== 'https:') return '';
    return `${url.protocol}//${url.host}`;
  } catch {
    return '';
  }
}

export function detailText(detail, fallback) {
  if (typeof detail === 'string' && detail.trim()) return detail;
  if (Array.isArray(detail) && detail.length) {
    return detail.map(item => item?.msg || JSON.stringify(item)).join('; ');
  }
  if (detail && typeof detail === 'object') {
    return detail.message || detail.msg || JSON.stringify(detail);
  }
  return fallback;
}

export async function saveSmartServerSecret({url, login, password}) {
  try {
    await invoke('save_smart_server_secret', {
      payload: {url, login, password}
    });
    return true;
  } catch (e) {
    console.warn('Smart server secret was not saved:', e);
    return false;
  }
}

async function clearSmartServerSecret() {
  try {
    await invoke('clear_smart_server_secret');
  } catch {
    // если защищённое хранилище недоступно, очищать нечего
  }
}

export async function forgetSmartServer() {
  await clearSmartServerSecret();
  return smartServerStorage.clearToken();
}

async function expireSession(message = 'Сессия истекла — войдите на сервер заново') {
  await smartServerStorage.clearToken();
  await clearSmartServerSecret();
  const error = new Error(message);
  error.code = 'SESSION_EXPIRED';
  throw error;
}

export async function bindSmartServer({url, login, password}) {
  const base = normalizeServerBase(url);
  if (!base) throw new Error('Укажите адрес сервера');
  if (!login || !password) throw new Error('Укажите логин и пароль');

  // Адрес сохраняем до запроса: Rust считает хост из smart-server.json доверенным.
  await smartServerStorage.save({url: base, login});

  let auth;
  try {
    auth = await invoke('secure_request', {
      payload: {
        url: `${base}/api/auth/login/json`,
        method: 'POST',
        body: {username: login, password}
      }
    });
  } catch (e) {
    throw new Error(typeof e === 'string' ? e : (e?.message || 'Сервер недоступен'));
  }
  if (!auth?.access_token) {
    throw new Error(detailText(auth?.detail, 'Не удалось войти на сервер'));
  }

  await smartServerStorage.save({url: base, login, token: auth.access_token});
  const passwordSaved = await saveSmartServerSecret({url: base, login, password});
  return {
    base,
    login,
    token: auth.access_token,
    user: auth.user,
    passwordSaved
  };
}

async function ensureBound() {
  const saved = await smartServerStorage.get();
  if (!saved.url || !saved.token) {
    const error = new Error('Сервер не привязан — войдите в него в разделе «Голос»');
    error.code = 'NOT_BOUND';
    throw error;
  }
  return saved;
}

async function reauthenticate(saved) {
  let password = null;
  try {
    password = await invoke('load_smart_server_secret', {
      url: saved.url,
      login: saved.login
    });
  } catch {
    password = null;
  }
  if (!password) {
    return await expireSession('Сессия истекла — войдите на сервер заново');
  }

  let auth;
  try {
    auth = await invoke('secure_request', {
      payload: {
        url: `${saved.url}/api/auth/login/json`,
        method: 'POST',
        body: {username: saved.login, password}
      }
    });
  } catch (e) {
    throw new Error(typeof e === 'string' ? e : (e?.message || 'Сервер недоступен'));
  }
  if (!auth?.access_token) {
    return await expireSession('Сохранённый пароль не подошёл — войдите на сервер заново');
  }

  await smartServerStorage.save({
    url: saved.url,
    login: saved.login,
    token: auth.access_token
  });
  return auth.access_token;
}

async function invokeWithSessionRetry(saved, call) {
  let token = saved.token;
  let res = await call(token);
  if (res?.status === 401) {
    token = await reauthenticate(saved);
    res = await call(token);
  }
  return res;
}

async function checkEnvelope(res, fallback) {
  if (res?.status === 401) {
    return await expireSession();
  }
  if (!res?.ok) {
    throw new Error(detailText(res?.data?.detail, `${fallback} (${res?.status ?? '?'})`));
  }
  return res.data;
}

export async function smartServerRequest(path, {method = 'GET', body = null} = {}) {
  const saved = await ensureBound();
  let res;
  try {
    res = await invokeWithSessionRetry(saved, token => invoke('smart_server_request', {
      payload: {
        url: `${saved.url}${path}`,
        method,
        body,
        token
      }
    }));
  } catch (e) {
    if (e?.code === 'SESSION_EXPIRED') throw e;
    throw new Error(typeof e === 'string' ? e : (e?.message || 'Сервер недоступен'));
  }
  return await checkEnvelope(res, 'Ошибка сервера');
}

export async function transcribeAudio({bytes, filename, contentType}) {
  const saved = await ensureBound();
  let res;
  try {
    res = await invokeWithSessionRetry(saved, token => invoke('voice_transcribe', {
      url: `${saved.url}/api/voice/transcribe`,
      token,
      audioBytes: Array.from(bytes),
      filename,
      contentType
    }));
  } catch (e) {
    if (e?.code === 'SESSION_EXPIRED') throw e;
    throw new Error(typeof e === 'string' ? e : (e?.message || 'Сервер недоступен'));
  }
  const data = await checkEnvelope(res, 'Не удалось распознать речь');
  return data?.text || '';
}

export async function synthesizeSpeech(text) {
  const saved = await ensureBound();
  let res;
  try {
    res = await invokeWithSessionRetry(saved, token => invoke('voice_synthesize', {
      url: `${saved.url}/api/voice/synthesize`,
      token,
      body: {text, format: 'wav'}
    }));
  } catch (e) {
    if (e?.code === 'SESSION_EXPIRED') throw e;
    throw new Error(typeof e === 'string' ? e : (e?.message || 'Сервер недоступен'));
  }
  if (res?.status === 401) {
    return await expireSession();
  }
  if (!res?.ok) {
    throw new Error(detailText(res?.data?.detail, `Синтез речи недоступен (${res?.status ?? '?'})`));
  }
  return res.audio || [];
}
