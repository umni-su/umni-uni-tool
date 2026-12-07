import { LazyStore } from '@tauri-apps/plugin-store';

// Последний адрес и логин Умного Сервера. Пароль намеренно не сохраняется.
const smartServerStore = new LazyStore('smart-server.json');

let queue = Promise.resolve();
const serialized = (fn) => {
  const run = queue.then(fn);
  queue = run.catch(() => {});
  return run;
};

const EMPTY = { url: '', login: '' };

export const smartServerStorage = {
  get() {
    return serialized(async () => {
      const saved = await smartServerStore.get('last');
      return { ...EMPTY, ...(saved || {}) };
    });
  },

  save({ url, login }) {
    return serialized(async () => {
      await smartServerStore.set('last', { url, login });
      await smartServerStore.save();
    });
  }
};
