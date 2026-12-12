import dateToStringDateTime from '@/helpers/dateToStringDateTime.js'
import {invoke} from '@tauri-apps/api/core';
import {storage} from '@/store/devices/device_store.js';
import {API, authFields, bearerHeaders, secureApiRequest} from '@/helpers/api.js';

async function uploadFirmware(url, file, commit = null) {
  if (commit) {
    commit('setLoading', true)
  }

  try {
    // 1. Читаем файл в ArrayBuffer
    const arrayBuffer = await new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result);
      reader.onerror = () => reject(reader.error);
      reader.readAsArrayBuffer(file);
    });

    // 2. Превращаем в массив байт для Rust Vec<u8>
    const byteArray = Array.from(new Uint8Array(arrayBuffer));

    // 3. Вызываем нашу новую чистую команду
    return await invoke('upload_firmware', {
      url: url,
      fileBytes: byteArray, // В JS пишем в camelCase, Tauri сам сопоставит с file_bytes в Rust
      ...(await authFields(url))
    });
  } finally {
    if (commit) {
      commit('setLoading', false)
    }
  }
}

function deviceGuard(state) {
  const epoch = state.deviceEpoch
  return () => state.deviceEpoch === epoch
}

// um_backup принимает только Bearer-токен, admin-HMAC для /api/storage/* не работает.
function storageHeaders(state) {
  return bearerHeaders(state.activeDevice?.token)
}

export default {
  /**
   * Switches the active device and clears all device-scoped state.
   * All UI entry points must use this action instead of committing setActiveDevice.
   */
  async selectActiveDevice({ state, commit }, activeDevice) {
    const previousHostname = state.activeDevice?.hostname || null
    const nextHostname = activeDevice?.hostname || null
    const previousIp = state.activeDevice?.ip || null
    const nextIp = activeDevice?.ip || null
    const changed = previousHostname !== nextHostname || previousIp !== nextIp

    if (changed) {
      // Increment the epoch before any await so stale responses are ignored.
      commit('beginDeviceSwitch')
      commit('logs/resetLogs', null, { root: true })
      commit('syslog/resetMessages', null, { root: true })
      commit('cron/resetCron', null, { root: true })
      commit('consts/resetConsts', null, { root: true })
      commit('dashboard/resetDashboard', null, { root: true })
    }

    if (activeDevice !== null) {
      await storage.saveDevice(activeDevice, true)
    }

    commit('setActiveDevice', activeDevice)
    commit('setDevices', await storage.loadSavedDevices())
    return activeDevice
  },

  /**
   * Снимок mDNS-кэша из Rust (раз в минуту): online, ip, title, lastSeen.
   * На диск пишем только при изменении ip/title/статуса, lastSeen меняется в памяти.
   */
  async applyDeviceSnapshot({ state, commit }, snapshot) {
    const seen = new Map(snapshot.map(item => [item.hostname, item]))

    for (const device of state.devices) {
      const found = seen.get(device.hostname)

      if (!found) {
        if (device.online) {
          commit('updateDeviceState', { hostname: device.hostname, online: false })
        }
        continue
      }

      const ip = found.ips?.[0] ?? device.ip
      const title = found.txt?.title?.trim() || device.title || null
      const lastSeen = Date.now()

      if (!device.online || !device.fromScan || ip !== device.ip || title !== (device.title ?? null)) {
        commit('saveDevice', { ...device, ip, ips: found.ips, title, online: true, fromScan: true, lastSeen, txt: found.txt })
      } else {
        commit('updateDeviceState', { hostname: device.hostname, online: true, lastSeen })
      }
    }
  },

  /** GET /api/systeminfo **/
  async getSystemInfo({ commit, state }) {
    if (!state.activeDevice?.ip) return null

    const guard = deviceGuard(state)
    try {
      const data = await secureApiRequest(
        'GET',
        `http://${state.activeDevice.ip}${API}systeminfo`,
        null,
        commit,
        undefined,
        false,
        guard)

      if (!guard()) return null
      if (data.success) {
        commit('setSystemInfo', data.data)
      }
      return data
    } catch (error) {
      if (guard()) {
        commit('setLoading', false)
      }
      console.error('getSystemInfo error:', error)
      throw error
    }
  },

  /**
   * Логин по токену устройства.
   * Сохраняет токен и проверяет его пробным запросом до переключения интерфейса,
   * чтобы экран с вводом токена не мигал при неверном значении.
   */
  async loginWithToken({ state, dispatch }, token) {
    const device = state.activeDevice || await storage.getActiveDevice()
    if (!device) {
      const err = new Error('No active device')
      err.status = 422
      throw err
    }

    const updated = { ...device, token: token.trim() }
    // токен нужен в хранилище: tokenFor() берёт его оттуда при каждом запросе
    await storage.updateDevice(updated.hostname, { token: updated.token })

    const res = await secureApiRequest('GET', `http://${updated.ip}${API}systeminfo`, null, null)
    if (!res?.success) {
      const err = new Error('Unauthorized')
      err.status = 401
      throw err
    }

    // сменился объект активного устройства -> App.vue поднимет syslog и загрузит данные
    await dispatch('selectActiveDevice', updated)
    return updated
  },

  async checkDevice({ commit }, ip) {
    commit('setLoading', true)

    try {
      const data = await secureApiRequest('GET',`http://${ip}${API}systeminfo`, null, commit)
      return data.data
    } catch (error) {
      commit('setLoading', false)
      throw error
    }
  },

  async flashDevice({ commit, state }, file) {
    if (state.loading) return false
    commit('setLoading', true)

    try {
      const data = await uploadFirmware(`http://${state.activeDevice.ip}${API}ota/update`, file, commit)
      return data.data
    } catch (error) {
      commit('setLoading', false)
      throw error
    }
  },

  /** GET /api/conf?section=adc **/
  async getAdcConf({ commit, state }) {
    if (!state.activeDevice?.ip) return null

    const guard = deviceGuard(state)
    try {
      const data = await secureApiRequest(
        'GET',
        `http://${state.activeDevice.ip}${API}conf`,
        { section: 'adc' },
        commit,
        undefined,
        false,
        guard
      )

      if (!guard()) return null
      if (data?.success) {
        commit('setAdcConf', data.data)

        // Получаем значения каналов для графиков
        const datetime = dateToStringDateTime()
        const channels = data.data.channels || []
        const adc1 = channels.find(c => c.id === 0)?.value
        const adc2 = channels.find(c => c.id === 1)?.value
        commit('pushAdcData', { datetime, adc1, adc2 })
      }
      return data
    } catch (error) {
      if (guard()) {
        commit('setLoading', false)
      }
      console.error('getAdcConf error:', error)
      throw error
    }
  },

  /** GET /api/conf?section=ntc **/
  async getNtcConf({ commit, state }) {
    if (!state.activeDevice?.ip) return null

    const guard = deviceGuard(state)
    try {
      const data = await secureApiRequest(
        'GET',
        `http://${state.activeDevice.ip}${API}conf`,
        { section: 'ntc' },
        commit,
        undefined,
        false,
        guard
      )

      if (!guard()) return null
      if (data?.success) {
        commit('setNtcConf', data.data)

        const channels = data.data.channels || []
        const ntc1 = channels.find(c => c.id === 0)?.value?.toFixed(2)
        const ntc2 = channels.find(c => c.id === 1)?.value?.toFixed(2)
        commit('pushNtcData', { ntc1, ntc2 })
      }
      return data
    } catch (error) {
      if (guard()) {
        commit('setLoading', false)
      }
      console.error('getNtcConf error:', error)
      throw error
    }
  },

  /** GET /api/conf?section=dio **/
  async getDioConf({ commit, state }) {
    if (!state.activeDevice?.ip) return null

    const guard = deviceGuard(state)
    try {
      const data = await secureApiRequest(
        'GET',
        `http://${state.activeDevice.ip}${API}conf`,
        { section: 'dio' },
        commit,
        undefined,
        false,
        guard
      )

      if (!guard()) return null
      if (data?.success) {
        commit('setDioConf', data.data)
      }
      return data
    } catch (error) {
      if (guard()) {
        commit('setLoading', false)
      }
      console.error('getDioConf error:', error)
      throw error
    }
  },

  /** GET /api/conf?section=onewire **/
  async getOneWireConf({ commit, state }) {
    if (!state.activeDevice?.ip) return null

    const guard = deviceGuard(state)
    try {
      const data = await secureApiRequest(
        'GET',
        `http://${state.activeDevice.ip}${API}conf`,
        { section: 'onewire' },
        commit,
        undefined,
        false,
        guard
      )

      if (!guard()) return null
      if (data?.success) {
        const datetime = dateToStringDateTime()
        const sensors = data.data.sensors || []

        commit('updateOneWireChart', { datetime, sensors })
        commit('setOneWireConf', data.data)
      }
      return data
    } catch (error) {
      if (guard()) {
        commit('setLoading', false)
      }
      console.error('getOneWireConf error:', error)
      throw error
    }
  },

  /** GET /api/conf?section=rf433 **/
  async getRf433Conf({ commit, state }) {
    if (!state.activeDevice?.ip) return null

    const guard = deviceGuard(state)
    try {
      const data = await secureApiRequest(
        'GET',
        `http://${state.activeDevice.ip}${API}conf`,
        { section: 'rf433' },
        commit,
        undefined,
        false,
        guard
      )

      if (!guard()) return null
      if (data?.success) {
        commit('setRf433Conf', data.data?.devices)
      }
      return data
    } catch (error) {
      if (guard()) {
        commit('setLoading', false)
      }
      console.error('getRf433Conf error:', error)
      throw error
    }
  },

  async getState({ commit, state }, capability) {
    if (!state.activeDevice?.ip) return null

    const guard = deviceGuard(state)
    try {
      const data = await secureApiRequest(
        'POST',
        `http://${state.activeDevice.ip}${API}state`,
        { capability },
        commit,
        undefined,
        false,
        guard
      )

      if (!guard()) return null
      if (data?.success && data?.data) {
        commit('setState', {
          key: capability,
          value: data.data?.state?.value,
          history: data?.data?.history,
        })
      }
      return data
    } catch (error) {
      if (guard()) {
        commit('setLoading', false)
      }
      console.error('getState error:', error)
      throw error
    }
  },

  /** POST /api/state { capability: "opentherm" } **/
  async getOpenThermState({ commit, state }) {
    if (!state.activeDevice?.ip) return null

    const guard = deviceGuard(state)
    try {
      const data = await secureApiRequest(
        'POST',
        `http://${state.activeDevice.ip}${API}state`,
        { capability: 'opentherm' },
        commit,
        undefined,
        false,
        guard
      )

      if (!guard()) return null
      if (data?.success) {
        const datetime = dateToStringDateTime()
        const modulation = data.data.modulation
        const temperature = data.data.boiler_temperature

        commit('pushOpenThermData', { datetime, modulation, temperature })
        commit('setOpenThermData', data.data)
      }
      return data
    } catch (error) {
      if (guard()) {
        commit('setLoading', false)
      }
      console.error('getOpenThermState error:', error)
      throw error
    }
  },

  /** POST /api/opentherm/reset **/
  async resetBoilerErrors({ commit, state }) {
    if (!state.activeDevice?.ip) return null

    const guard = deviceGuard(state)
    try {
      const data = await secureApiRequest(
        'POST',
        `http://${state.activeDevice.ip}${API}opentherm/reset`,
        {},
        commit,
        undefined,
        false,
        guard
      )

      return guard() ? data : null
    } catch (error) {
      if (guard()) {
        commit('setLoading', false)
      }
      console.error('resetBoilerErrors error:', error)
      return null
    }
  },

  async getConf({ commit, state }, section) {
    if (!state.activeDevice?.ip) return null

    const guard = deviceGuard(state)
    try {
      const data = await secureApiRequest(
        'GET',
        `http://${state.activeDevice.ip}${API}conf`,
        { section },
        commit,
        undefined,
        false,
        guard
      )

      if (!guard()) return null
      if (data?.success) {
        if (!state.state.conf) {
          state.state.conf = {}
        }
        state.state.conf[section] = data.data[section]
        return data.data
      } else {
        throw new Error('No conf found for section ' + section)
      }
    } catch (error) {
      if (guard()) {
        commit('setLoading', false)
      }
      console.error('getConf error:', error)
      throw error
    }
  },

  /** POST /api/settings **/
  async saveSetting({ commit, state }, { setting, values }) {
    if (!state.activeDevice?.ip) return null

    const guard = deviceGuard(state)
    try {
      const data = await secureApiRequest(
        'POST',
        `http://${state.activeDevice.ip}${API}settings`,
        { setting, values },
        commit,
        undefined,
        false,
        guard
      )

      return guard() && data?.success ? data : null
    } catch (error) {
      if (guard()) {
        commit('setLoading', false)
      }
      console.error('saveSetting error:', error)
      return null
    }
  },

  /** POST /api/webhooks/test **/
  async testWebhook({ commit, state }) {
    if (!state.activeDevice?.ip) return null

    const guard = deviceGuard(state)
    try {
      const data = await secureApiRequest(
        'POST',
        `http://${state.activeDevice.ip}${API}webhooks/test`,
        {},
        commit,
        undefined,
        false,
        guard
      )

      return guard() && data?.success ? data : null
    } catch (error) {
      if (guard()) {
        commit('setLoading', false)
      }
      console.error('testWebhook error:', error)
      return null
    }
  },

  /** POST /api/switch **/
  async switchRelay({ commit, state }, { mode, index, level }) {
    if (!state.activeDevice?.ip) return null

    const guard = deviceGuard(state)
    try {
      const data = await secureApiRequest(
        'POST',
        `http://${state.activeDevice.ip}${API}switch`,
        { mode, index, level },
        commit,
        undefined,
        false,
        guard
      )

      if (guard() && data?.success) {
        commit('updateRelayState', { index, state: level })
        return data
      }
      return null
    } catch (error) {
      if (guard()) {
        commit('setLoading', false)
      }
      console.error('switchRelay error:', error)
      return null
    }
  },

  /** POST /api/beep **/
  async beep({ commit }, { ip, count, on_ms, off_ms }) {
    commit('setLoading', true)

    try {
      const data = await secureApiRequest(
        'POST',
        `http://${ip}${API}beep`,
        { count, on_ms, off_ms },
        commit,
        undefined,
        true
      )

      if (data?.success) {
        return data
      }
      return null
    } catch (error) {
      commit('setLoading', false)
      console.error('beep error:', error)
      return null
    }
  },

  async beepCurrent({ commit, state }, { count, on_ms, off_ms }) {
    if (!state.activeDevice?.ip) return null

    const guard = deviceGuard(state)
    try {
      const data = await secureApiRequest(
        'POST',
        `http://${state.activeDevice.ip}${API}beep`,
        { count, on_ms, off_ms },
        commit,
        undefined,
        false,
        guard
      )

      return guard() && data?.success ? data : null
    } catch (error) {
      if (guard()) {
        commit('setLoading', false)
      }
      console.error('beep error:', error)
      return null
    }
  },

  async getDeviceConfiguration({state, commit}){
    if (!state.activeDevice?.ip) return null

    const guard = deviceGuard(state)
    const data = await secureApiRequest(
      'GET',
      `http://${state.activeDevice.ip}${API}configuration`,
      null,
      commit,
      undefined,
      false,
      guard
    )
    if (guard() && data?.success) {
      commit('setDeviceConfiguration', data.data)
      return data
    }
    return null
  },

  async saveDeviceConfiguration({state, commit}, configuration){
    if (!state.activeDevice?.ip) return null

    const guard = deviceGuard(state)
    const data = await secureApiRequest(
      'POST',
      `http://${state.activeDevice.ip}${API}configuration`,
      configuration,
      commit,
      undefined,
      false,
      guard
    )
    if (guard() && data?.success) {
      commit('setDeviceConfiguration', configuration)
      return data
    }
    return null
  },

  async rebootDevice({state, commit}){
    if (!state.activeDevice?.ip) return null

    const guard = deviceGuard(state)
    const data = await secureApiRequest(
      'GET',
      `http://${state.activeDevice.ip}${API}reboot`,
      null,
      commit,
      undefined,
      false,
      guard
    )
    if (guard()) {
      commit('setLoading', false)
      commit('setReboot', true)
    }
    if (guard() && data?.success) {
      return data
    }
    return null
  },

  async setScanModeRf433({state, commit}, mode){
    if (!state.activeDevice?.ip) return null

    const guard = deviceGuard(state)
    const data = await secureApiRequest(
      'POST',
      `http://${state.activeDevice.ip}${API}rf/scan`,
      {mode},
      commit,
      undefined,
      false,
      guard
    )
    if (guard() && data?.success) {
      commit('setScanModeRf433', mode)
      return data
    }
    return null
  },

  /** AUTOMATIONS **/
  async getAutomations({state, commit}){
    if (!state.activeDevice?.ip) return null

    const guard = deviceGuard(state)
    const data = await secureApiRequest(
      'GET',
      `http://${state.activeDevice.ip}${API}automations`,
      null,
      commit,
      undefined,
      false,
      guard
    )
    if (!guard()) return null
    commit('setLoading', false)
    if (data?.success) {
      commit('setAutomations', data.data)
      return data
    }
    return null
  },
  async addAutomation({state, dispatch, commit}, data){
    if (!state.activeDevice?.ip) return {success: false, error: 'No active device'}

    const guard = deviceGuard(state)
    try {
      const res = await secureApiRequest(
        'POST',
        `http://${state.activeDevice.ip}${API}automations`,
        data,
        commit,
        undefined,
        false,
        guard
      )
      if (guard() && res?.success) {
        await dispatch('getAutomations')
      }
      return res
    } catch (error) {
      if (error?.status === 401) throw error
      return {success: false, error: error?.message || 'Operation failed'}
    }
  },
  async updateAutomation({state, dispatch, commit}, data){
    if (!state.activeDevice?.ip) return {success: false, error: 'No active device'}

    const guard = deviceGuard(state)
    try {
      const res = await secureApiRequest(
        'PUT',
        `http://${state.activeDevice.ip}${API}automations/${data.id}`,
        data,
        commit,
        undefined,
        false,
        guard
      )
      if (guard() && res?.success) {
        await dispatch('getAutomations')
      }
      return res
    } catch (error) {
      if (error?.status === 401) throw error
      return {success: false, error: error?.message || 'Operation failed'}
    }
  },
  async deleteAutomation({state, dispatch, commit}, id){
    if (!state.activeDevice?.ip) return {success: false, error: 'No active device'}

    const guard = deviceGuard(state)
    try {
      const res = await secureApiRequest(
        'DELETE',
        `http://${state.activeDevice.ip}${API}automations/${id}`,
        null,
        commit,
        undefined,
        false,
        guard
      )
      if (guard() && res?.success) {
        await dispatch('getAutomations')
      }
      return res
    } catch (error) {
      if (error?.status === 401) throw error
      return {success: false, error: error?.message || 'Operation failed'}
    }
  },
  async trustPairGenerate({state,commit}){
    if (!state.activeDevice?.ip) return null

    const guard = deviceGuard(state)
    const res = await secureApiRequest(
      'POST',
      `http://${state.activeDevice.ip}${API}trust/pair/generate`,
      {},
      commit,
      undefined,
      false,
      guard
    )
    if (guard() && res?.success) {
      commit('setPairCode', res.data.pair)
      // TODO store code res.data.expires_in
      return res
    }
    return null
  },
  /**
   * Принять код сопряжения на выбранном устройстве.
   * device — устройство, на котором consume вызывается;
   * code — код, сгенерированный на активном устройстве.
   * ip активного устройства передаём явно: mDNS может ещё не знать свежий peer.
   */
  async trustPairConsume({state, commit, dispatch}, {device, code}){
    if (!device?.ip || !code) return null

    const guard = deviceGuard(state)
    const res = await secureApiRequest(
      'POST',
      `http://${device.ip}${API}trust/pair/consume`,
      {
        pair: code,
        ip: state.activeDevice?.ip || undefined
      },
      commit,
      undefined,
      false,
      guard
    )
    if (guard() && res?.success) {
      await dispatch('trustPairsGet')
      return res
    }
    return null
  },
  async trustPairsGet({commit,state}){
    if (!state.activeDevice?.ip) return null

    const guard = deviceGuard(state)
    const res = await secureApiRequest(
      'GET',
      `http://${state.activeDevice.ip}${API}trust/pairs`,
      null,
      commit,
      undefined,
      true,
      guard
    )
    if(guard() && res?.success) {
      commit('setPairs', res.data)
      return res
    }
    return null
  },

  /**
   * get trusted device's pairs by ip
   * @param _
   * @param ip
   * @returns {Promise<*|null>}
   */
  async trustPairsGetByIp(_ , ip) {
    const res = await secureApiRequest(
      'GET',
      `http://${ip}${API}trust/pairs`,
      null,
      null,          // ← не трогаем authenticated активного устройства
      undefined,
      true
    )
    return res?.success ? res.data : null
  },

  /**
   * Get peer from device local store
   * @param _
   * @param peerId
   * @returns {Promise<*|null>}
   */
  async trustPairsGetByPeerId(_, peerId) {
    const devices = await storage.loadSavedDevices()
    const target = devices.find(d =>
      d.hostname === peerId ||
      d.hostname === `${peerId}.local` ||
      d.id === peerId
    )
    if (!target) return null

    return await this.dispatch('trustPairsGetByIp', target.ip)
  },

  /**
   * Set permissions on target device
   * @param commit
   * @param state
   * @param id
   * @param device
   * @param permissions
   * @returns {Promise<*>}
   */
  async setPairPermissions({commit,state}, {device, permissions}){
    if (!state.activeDevice?.ip) return null

    const guard = deviceGuard(state)
    const res = await secureApiRequest(
      'PUT',
      `http://${state.activeDevice.ip}${API}trust/peer`,
      {
        id: device.name,
        name: device.name,
        permissions
      },
      commit,
      undefined,
      false,
      guard
    )
    if(guard() && res?.success) {
      commit('addPair',res.data)
      return res
    }
    return null
  },

  /**
   * DELETE /api/trust/peer?id=<id> — удалить доверенное устройство.
   * Удаление одностороннее: на стороне peer-а запись остаётся, поэтому
   * пользователю нужно напомнить удалить это устройство и там.
   */
  async trustPairDelete({commit, state}, device){
    if (!state.activeDevice?.ip || !device?.id) return null

    const guard = deviceGuard(state)
    const res = await secureApiRequest(
      'DELETE',
      `http://${state.activeDevice.ip}${API}trust/peer?id=${encodeURIComponent(device.id)}`,
      null,
      commit,
      undefined,
      false,
      guard
    )
    if(guard() && res?.success) {
      commit('deletePair', device.id)
      return res
    }
    return null
  },

  /** GET /api/storage/list (Bearer, um_backup) **/
  async storageList({state, commit}) {
    if (!state.activeDevice?.ip) return null

    const guard = deviceGuard(state)
    const data = await secureApiRequest(
      'GET',
      `http://${state.activeDevice.ip}${API}storage/list`,
      null,
      commit,
      storageHeaders(state),
      true,
      guard
    )
    return guard() ? data : null
  },

  /** GET /api/storage/file?name=... -> Vec<u8> **/
  async storageFetchFile({state}, name) {
    if (!state.activeDevice?.ip) throw new Error('No active device')
    const url = `http://${state.activeDevice.ip}${API}storage/file?name=${encodeURIComponent(name)}`
    return invoke('fetch_storage_file', {
      url,
      headers: storageHeaders(state)
    })
  },

  /** PUT /api/storage/file?name=... **/
  async storageUploadFile({state}, {name, bytes}) {
    if (!state.activeDevice?.ip) throw new Error('No active device')
    const url = `http://${state.activeDevice.ip}${API}storage/file?name=${encodeURIComponent(name)}`
    return invoke('upload_storage_file', {
      url,
      bytes,
      headers: storageHeaders(state)
    })
  },

  /** POST /api/storage/format **/
  async storageFormat({state}) {
    if (!state.activeDevice?.ip) throw new Error('No active device')
    const url = `http://${state.activeDevice.ip}${API}storage/format`
    return invoke('format_storage', {
      url,
      headers: storageHeaders(state)
    })
  },

  /** Запись скачанных байтов на диск **/
  async saveLocalFile(_, {path, bytes}) {
    return invoke('save_local_file', {path, bytes})
  },

}
