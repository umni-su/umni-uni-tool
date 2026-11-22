import {invoke} from "@tauri-apps/api/core";
import {listen} from "@tauri-apps/api/event";
import {storage} from "@/store/devices/device_store.js";

/**
 * Syslog UDP-листенер.
 *
 * Работает параллельно с SSE: слушает отдельные Tauri-события `syslog-data` /
 * `syslog-status`, поэтому не дублирует сообщения в `sse.js`.
 * Когда SSE будет отключён, достаточно переключить компоненты на этот модуль.
 */
const syslogModule = {
  namespaced: true,
  state: () => ({
    messages: [],
    status: 'idle',
    error: null,
    started: false,
    maxMessages: 1000,
    statusUnListen: null,
    dataUnListen: null,
  }),
  getters: {
    lastMessage: state => state.messages.length ? state.messages[state.messages.length - 1] : null,
    lastPayload: state => state.messages.length ? state.messages[state.messages.length - 1].data : null,
    isListening: state => state.status === 'listening',
  },
  mutations: {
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
     * Запускает (или обновляет фильтр уже запущенного) листенера.
     * Фильтр строится по сохранённым устройствам: hostname и IP из device_store.
     */
    async initSyslog({state, commit}) {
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

      const devices = await storage.loadSavedDevices()
      // В device_store hostname может быть "umni-xxxx.local", а в syslog — "umni-xxxx".
      const allowedHosts = devices
        .map(d => d.hostname?.replace(/\.local\.?$/, ''))
        .filter(Boolean)
      const allowedIps = devices.map(d => d.ip).filter(Boolean)

      try {
        await invoke('start_syslog_listener', {allowedHosts, allowedIps})
        commit('setStarted', true)
      } catch (error) {
        // Не роняем инициализацию приложения: SSE продолжает работать как раньше.
        commit('setStatus', `error: ${error}`)
        commit('setStarted', false)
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
