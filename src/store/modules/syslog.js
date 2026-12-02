import {invoke} from '@tauri-apps/api/core';
import {listen} from '@tauri-apps/api/event';
import {LazyStore} from '@tauri-apps/plugin-store';
import {storage} from '@/store/devices/device_store.js';

const syslogStore = new LazyStore('syslog.json');

const DEFAULT_PORT = 514;

function normalizePort(value) {
  const port = Number(value)
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw new Error('Порт syslog должен быть целым числом от 1 до 65535')
  }
  return port
}

/** Запускает (или перезапускает) Rust-листенер с текущим портом и фильтром устройств. */
async function startListener({state, commit}) {
  const devices = await storage.loadSavedDevices()
  // В device_store hostname может быть "umni-xxxx.local", а в syslog — "umni-xxxx".
  const allowedHosts = devices
    .map(d => d.hostname?.replace(/\.local\.?$/, ''))
    .filter(Boolean)
  const allowedIps = devices.map(d => d.ip).filter(Boolean)
  const deviceTokens = {}
  for (const d of devices) {
    if (!d?.token) continue
    const host = d.hostname?.replace(/\.local\.?$/, '')
    if (host) deviceTokens[host] = d.token
    if (d.ip) deviceTokens[d.ip] = d.token
  }

  try {
    await invoke('start_syslog_listener', {
      port: state.port,
      allowedHosts,
      allowedIps,
      deviceTokens,
    })
    commit('setStarted', true)
  } catch (error) {
    // Не роняем инициализацию приложения, если syslog-порт недоступен.
    commit('setStatus', `error: ${error}`)
    commit('setStarted', false)
  }
}

/**
 * Syslog UDP-листенер.
 *
 * Слушает Tauri-события `syslog-data` / `syslog-status`.
 * Порт хранится здесь же (syslog.json) и восстанавливается при запуске.
 */
const syslogModule = {
  namespaced: true,
  state: () => ({
    port: DEFAULT_PORT,
    messages: [],
    status: 'idle',
    error: null,
    started: false,
    maxMessages: 1000,
    statusUnListen: null,
    dataUnListen: null,
  }),
  getters: {
    port: state => state.port,
    lastMessage: state => state.messages.length ? state.messages[state.messages.length - 1] : null,
    lastPayload: state => state.messages.length ? state.messages[state.messages.length - 1].data : null,
    lastMessagePayload: state => state.messages.length ? state.messages[state.messages.length - 1].data : null,
    isListening: state => state.status === 'listening',
  },
  mutations: {
    setPort(state, port) {
      state.port = port
    },
    addMessage(state, message) {
      state.messages.push({
        id: Date.now(),
        data: message,
        timestamp: new Date().toLocaleString()
      });

      if (state.messages.length > state.maxMessages) {
        state.messages.splice(0, state.messages.length - state.maxMessages);
      }
    },
    resetMessages(state) {
      state.messages = [];
    },
    setStatus(state, status) {
      state.status = status;
      state.error = typeof status === 'string' && status.startsWith('error:') ? status : null;
    },
    setStarted(state, started) {
      state.started = started;
    },
    setStatusUnListen(state, unListen) {
      state.statusUnListen = unListen;
    },
    setDataUnListen(state, unListen) {
      state.dataUnListen = unListen;
    },
  },
  actions: {
    /**
     * Восстанавливает порт из store, подписывается на Tauri-события и запускает листенер.
     */
    async initSyslog({state, commit}) {
      const storedPort = await syslogStore.get('port')
      if (storedPort !== null && storedPort !== undefined) {
        try {
          commit('setPort', normalizePort(storedPort))
        } catch {
          commit('setPort', DEFAULT_PORT)
        }
      }

      if (!state.statusUnListen) {
        commit('setStatusUnListen', await listen('syslog-status', event => {
          commit('setStatus', event.payload)
        }))
      }

      if (!state.dataUnListen) {
        commit('setDataUnListen', await listen('syslog-data', event => {
          commit('addMessage', event.payload)
        }))
      }

      await startListener({state, commit})
    },

    /**
     * Меняет порт из UI, сохраняет его между перезапусками и сразу перезапускает листенер.
     */
    async setPort({state, commit}, value) {
      const port = normalizePort(value)
      await syslogStore.set('port', port)
      await syslogStore.save()
      commit('setPort', port)

      if (state.started) {
        await startListener({state, commit})
      }
    },

    async closeSyslog({state, commit}) {
      try {
        await invoke('stop_syslog_listener')
      } catch (error) {
        console.warn('closeSyslog error:', error)
      }

      if (state.statusUnListen) {
        state.statusUnListen()
        commit('setStatusUnListen', null)
      }
      if (state.dataUnListen) {
        state.dataUnListen()
        commit('setDataUnListen', null)
      }

      commit('setStarted', false)
      commit('setStatus', 'idle')
    },
  }
}

export default syslogModule
