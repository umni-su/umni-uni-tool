import { LazyStore } from '@tauri-apps/plugin-store';

// Последний адрес, логин и токен Умного Сервера.
// Пароль здесь не хранится: Rust сохраняет его в системном хранилище учётных данных.
const smartServerStore = new LazyStore('smart-server.json');

let queue = Promise.resolve();
const serialized = (fn) => {
  const run = queue.then(fn);
  queue = run.catch(() => {});
  return run;
};

const EMPTY = { url: '', login: '', token: '' };

export const smartServerStorage = {
  get() {
    return serialized(async () => {
      const saved = await smartServerStore.get('last');
      return { ...EMPTY, ...(saved || {}) };
    });
  },

  save({ url, login, token }) {
    return serialized(async () => {
      const saved = (await smartServerStore.get('last')) || {};
      const sameAccount = saved.url === url && saved.login === login;
      const next = {
        url,
        login,
        token: token !== undefined ? token : (sameAccount ? (saved.token || '') : '')
      };
      await smartServerStore.set('last', next);
      await smartServerStore.save();
      return next;
    });
  },

  clearToken() {
    return serialized(async () => {
      const saved = (await smartServerStore.get('last')) || {};
      const next = { ...EMPTY, ...saved, token: '' };
      await smartServerStore.set('last', next);
      await smartServerStore.save();
      return next;
    });
  }
};
