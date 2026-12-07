import { LazyStore } from '@tauri-apps/plugin-store';

const deviceStore = new LazyStore('devices.json');

// Все операции идут по одной: read-modify-write из разных событий (снимок mDNS, выбор устройства)
// иначе перезаписывают друг друга старыми копиями записей.
let queue = Promise.resolve();
const serialized = (fn) => {
  const run = queue.then(fn);
  queue = run.catch(() => {});
  return run;
};

const readAll = () => deviceStore.entries();

const loadAll = async () => {
  const entries = await readAll();
  return entries.map(([id, info]) => ({ hostname: id, ...info }));
};

const resetActive = async () => {
  const all = await readAll();
  for (const [id, data] of all) {
    if (data.active) {
      await deviceStore.set(id, { ...data, active: false });
    }
  }
};

export const storage = {
  // 1. Сохранение или обновление устройства
  saveDevice(device, active = false) {
    return serialized(async () => {
      // Если помечаем как активное, сначала сбрасываем флаг у всех остальных
      if (active) {
        await resetActive();
      }

      const existing = await deviceStore.get(device.hostname);

      await deviceStore.set(device.hostname, {
        name: device.name,
        title: device.title ?? existing?.title ?? null,
        ip: device.ip,
        hostname: device.hostname,
        lastSeen: Date.now(),
        active: active,
        online: device.online,
        token: device.token ?? existing?.token,
        ips: device.ips ?? existing?.ips ?? (device.ip ? [device.ip] : []),
        fromScan: device.fromScan ?? existing?.fromScan
      });

      await deviceStore.save();
    });
  },

  // 2. Установка активного устройства по ID
  setActive(hostname) {
    return serialized(async () => {
      const all = await readAll();

      for (const [id, data] of all) {
        const isTarget = id === hostname;
        await deviceStore.set(id, { ...data, active: isTarget });
      }

      await deviceStore.save();
      console.log(`Устройство ${hostname} теперь активное, остальные сброшены.`);
    });
  },

  // 3. Вспомогательный метод: сброс всех активных статусов
  resetActiveStatus() {
    return serialized(async () => {
      await resetActive();
      await deviceStore.save();
    });
  },

  getDeviceByName(name) {
    return serialized(async () => {
      if (!name.endsWith('.local')) {
        name = `${name}.local`
      }
      const all = await readAll();
      const activeEntry = all.find(([id, ]) => id === name);
      console.log(name, all)
      return activeEntry ? { hostname: activeEntry[0], ...activeEntry[1] } : null;
    });
  },

  // 4. Получить активное устройство
  getActiveDevice() {
    return serialized(async () => {
      const all = await readAll();
      const activeEntry = all.find(([, data]) => data.active === true);
      return activeEntry ? { hostname: activeEntry[0], ...activeEntry[1] } : null;
    });
  },

  // 5. Загрузка всех сохраненных устройств
  loadSavedDevices() {
    return serialized(loadAll);
  },

  // 6. Обновление только конкретных полей (например, только IP или lastSeen)
  updateDevice(hostname, newData) {
    return serialized(async () => {
      const existing = await deviceStore.get(hostname);
      if (existing) {
        newData.lastSeen = Date.now()
        newData.online = true
        await deviceStore.set(hostname, { ...existing, ...newData });
        await deviceStore.save();
      }
    });
  },

  // 7. Удаление
  forgetDevice(hostname) {
    return serialized(async () => {
      await deviceStore.delete(hostname);
      await deviceStore.save();
      return loadAll();
    });
  }
};
