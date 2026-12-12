import {storage, storage as deviceStorage} from '@/store/devices/device_store.js';
import {createChartsState, createConfState, createSensorDataState} from '@/store/device_state.js';

function clearDeviceScopedState(state) {
  state.state.info = null
  state.state.conf = createConfState()
  state.state.sensorData = createSensorDataState()
  state.charts = createChartsState()

  state.automations = []
  state.activeAutomation = null
  state.pairs = []
  state.deviceConfiguration = null
  state.pairCode = null

  state.deviceRequestError = false
  state.appError = null
  state.loading = false
  state.reboot = false
  state.flash = false
  state.scanMode = false
  state.scanModeRf433 = false
  state.addDevice = false
  state.bottomNav = false
}

export default {
  info(state, text) {
    const notification = {
      style: 'info',
      timeout: 2000,
      active: true,
      text
    }
    state.appNotifications.push(notification)
  },
  success(state, text) {
    const notification = {
      style: 'success',
      timeout: 2000,
      active: true,
      text
    }
    state.appNotifications.push(notification)
  },
  error(state, text) {
    const notification = {
      style: 'error',
      timeout: 2000,
      active: true,
      text
    }
    state.appNotifications.push(notification)
  },
  warning(state, text) {
    const notification = {
      style: 'warning',
      timeout: 2000,
      active: true,
      text
    }
    state.appNotifications.push(notification)
  },
  setAppError(state, error) {
    state.appError = error
  },
  resetAppError(state) {
    state.appError = null
  },
  removeAppNotification(state) {
    state.appNotifications = state.appNotifications.filter(n => n.active === true)
  },
  // UI mutations
  setTheme(state, theme) {
    localStorage.setItem('theme', theme)
    state.theme = theme
  },
  setLoading(state, loading) {
    state.loading = loading
  },
  setAuthenticated(state, v) {
    state.authenticated = v
    state.authChecked = true
  },
  setDebug(state, debug) {
    state.debug = debug
  },
  requestRefresh(state) {
    state.refreshTick += 1
  },

  setRefreshInterval(state, interval) {
    state.refreshInterval = interval
  },
  setVersion(state, version) {
    state.version = version
  },
  setReboot(state, reboot) {
    state.reboot = reboot
  },
  setFlash(state, reboot) {
    state.flash = reboot
  },
  setAddDevice(state, addDevice) {
    state.addDevice = addDevice
  },
  setDeviceRequestError(state, err){
    state.deviceRequestError = err
  },
  deviceRequestErrorOn(state){
    state.deviceRequestError = true
  },
  deviceRequestErrorOff(state){
    state.deviceRequestError = false
  },

  setDevices(state, devices){
    state.devices = devices
  },

  setSidebarRail(state, sidebarRail) {
    state.sidebarRail = sidebarRail
  },
  setSidebarOpen(state, sidebarOpen) {
    state.sidebarOpen = sidebarOpen
  },
  setScanMode(state, scanMode) {
    state.scanMode = scanMode
  },
  setBottomNav(state, v) {
    state.bottomNav = v
  },

  async saveDevice(state, device){
    const index = state.devices.findIndex(d => d.hostname === device.hostname)
    if(index === -1){
      state.devices.push(device)
      await deviceStorage.saveDevice(device, false)
    } else {
      state.devices[index] = {...state.devices[index], ...device}
      await deviceStorage.updateDevice(device.hostname, device)
    }
    if (state.activeDevice?.hostname === device.hostname) {
      state.activeDevice = {
        ...state.activeDevice,
        ip: device.ip ?? state.activeDevice.ip,
        ...(device.title ? {title: device.title} : {})
      }
    }
  },

  /** Обновляет только состояние в памяти (online, lastSeen), без записи в хранилище. */
  updateDeviceState(state, {hostname, ...patch}){
    const index = state.devices.findIndex(d => d.hostname === hostname)
    if (index !== -1) {
      state.devices[index] = {...state.devices[index], ...patch}
    }
    if (state.activeDevice?.hostname === hostname) {
      state.activeDevice = {...state.activeDevice, online: patch.online}
    }
  },

  removeDevice(state, device){
    state.devices = state.devices.filter(d => d.hostname !== device.hostname)
  },

  /**
   * Marks the beginning of an active device switch. Must be called before any
   * async work so that responses started for the previous device are ignored.
   */
  beginDeviceSwitch(state) {
    state.deviceEpoch += 1
    clearDeviceScopedState(state)
  },

  /**
   * Applies an already persisted device. Use the selectActiveDevice action for
   * switching devices; this mutation intentionally does no async work.
   */
  setActiveDevice(state, activeDevice) {
    state.activeDevice = activeDevice
    // Reset pair code on changing active device
    state.pairCode = null
  },

  // /api/systeminfo
  async setSystemInfo(state, info) {
    state.state.info = info
    await storage.updateDevice(`${info.hostname}.local`, {title: info.title})
  },

  // /api/conf
  setAdcConf(state, adc) {
    state.state.conf.adc = adc
  },
  setNtcConf(state, ntc) {
    state.state.conf.ntc = ntc
  },
  setDioConf(state, dio) {
    state.state.conf.dio = dio
  },
  setOneWireConf(state, onewire) {
    state.state.conf.onewire = onewire
  },
  setRf433Conf(state, rf433) {
    state.state.conf.rf433 = rf433
  },
  updateRf433Value(state, {serial,value}) {
    const existing = state.state.conf.rf433.findIndex(d => d.serial === serial)
    if (existing) {
      state.state.conf.rf433[existing].value = value
    }
  },
  addRf433Sensor(state, sensor) {
    if (state.state.conf.rf433) {
      const existing = state.state.conf.rf433.findIndex(d => d.serial === sensor.serial)
      if (existing === -1) {
        state.state.conf.rf433.push(
          {
            ...sensor,
            ...{
              type: 20,
              new: true,
              label: null,
              alarm:false
            }
          })
      } else {
        state.state.conf.rf433[existing] = {
          ...state.state.conf.rf433[existing],
          ...sensor
        }
      }
    }
  },

  updateRf433Sensor(state, sensor) {
    if(state.state.conf.rf433){
      const existing = state.state.conf.rf433.findIndex(d=>d.serial === sensor.serial)
      if(existing > -1){
        state.state.conf.rf433[existing] = {
          ...state.state.conf.rf433[existing],
          ...sensor
        }
      }
    }
  },


  setOutputs(state, outputs) {
    state.state.conf.outputs = outputs
  },
  setInputs(state, inputs) {
    state.state.conf.inputs = inputs
  },
  setOpenCollectors(state, oc) {
    state.state.conf.opencollectors = oc
  },

  // /api/state
  setOpenThermData(state, data) {
    state.state.sensorData.opentherm = data
  },

  setState(state, {key, value, history}) {
    state.state.sensorData[key] = {value, history}
  },

  setDeviceConfiguration(state, deviceConfiguration) {
    state.deviceConfiguration = deviceConfiguration
  },

  // Charts
  pushAdcData(state, { datetime, adc1, adc2 }) {
    state.charts.time.push(datetime)
    state.charts.adc1.push(adc1)
    state.charts.adc2.push(adc2)

    if (state.charts.time.length > 50) {
      state.charts.time.shift()
      state.charts.adc1.shift()
      state.charts.adc2.shift()
    }
  },

  pushNtcData(state, { ntc1, ntc2 }) {
    state.charts.ntc1.push(ntc1)
    state.charts.ntc2.push(ntc2)

    if (state.charts.ntc1.length > 50) {
      state.charts.ntc1.shift()
      state.charts.ntc2.shift()
    }
  },

  pushOpenThermData(state, { datetime, modulation, temperature }) {
    if (typeof modulation === 'number') {
      state.charts.opentherm.modulation.push([datetime, modulation])
      if (state.charts.opentherm.modulation.length > 50) {
        state.charts.opentherm.modulation.shift()
      }
    }

    if (typeof temperature === 'number') {
      state.charts.opentherm.temperature.push([datetime, temperature])
      if (state.charts.opentherm.temperature.length > 50) {
        state.charts.opentherm.temperature.shift()
      }
    }
  },

  updateOneWireChart(state, { datetime, sensors }) {
    if (state.charts.timeOw.length === 0) {
      state.charts.ow = sensors.map(sensor => ({
        type: 'line',
        name: sensor.label !== null ? sensor.label : sensor.sn,
        sn: sensor.sn,
        smooth: true,
        emphasis: { focus: 'series' },
        symbolSize: 10,
        markPoint: {
          symbolSize: 70,
          data: [
            { type: 'max', name: 'Max' },
            { type: 'min', name: 'Min' }
          ]
        },
        data: []
      }))
    }

    for (const sensor of sensors) {
      const index = state.charts.ow.findIndex(s => s.sn === sensor.sn)
      if (index > -1 && sensor.temp) {
        state.charts.ow[index].data.push(sensor.temp.toFixed(2))
        if (state.charts.ow[index].data.length > 50) {
          state.charts.ow[index].data.shift()
        }
      }
    }

    state.charts.timeOw.push(datetime)
    if (state.charts.timeOw.length > 50) {
      state.charts.timeOw.shift()
    }
  },

  updateRelayState(state, { index, state: relayState }) {
    if (state.state.conf?.outputs) {
      const relayIndex = state.state.conf?.outputs.findIndex(
        r => r.index === index
      )
      if (relayIndex > -1 && state.state.conf?.outputs[relayIndex]) {
        state.state.conf.outputs[relayIndex].state = relayState
      }
    }
  },

  updateRelay(state, { index, data }) {
    if (state.state.conf?.outputs) {
      const relayIndex = state.state.conf?.outputs.findIndex(
        r => r.index === index
      )
      if (relayIndex > -1 && state.state.conf?.outputs[relayIndex]) {
        state.state.conf.outputs[relayIndex] = {
          ...state.state.conf.outputs[relayIndex],
          ...data
        }
      }
    }
  },

  updateInputState(state, { index, state: relayState }) {
    if (state.state.conf?.inputs) {
      const inputIndex = state.state.conf?.inputs.findIndex(
        r => r.index === index
      )

      if (inputIndex > -1 && state.state.conf?.inputs[inputIndex]) {
        state.state.conf.inputs[inputIndex].state = relayState
      }
    }
  },
  updateOcState(state, { index, state: ocState }) {
    if (state.state.conf?.opencollectors) {
      const ocIndex = state.state.conf?.opencollectors.findIndex(
        r => r.index === index
      )

      if (ocIndex > -1 && state.state.conf?.opencollectors[ocIndex]) {
        state.state.conf.opencollectors[ocIndex].state = ocState
      }
    }
  },
  updateOc(state, { index, data }) {
    if (state.state.conf?.opencollectors) {
      const ocIndex = state.state.conf?.opencollectors.findIndex(
        r => r.index === index
      )
      if (ocIndex > -1 && state.state.conf?.opencollectors[ocIndex]) {
        state.state.conf.opencollectors[ocIndex] = {
          ...state.state.conf.opencollectors[ocIndex],
          ...data
        }
      }
    }
  },

  setScanModeRf433(state, mode){
    state.scanModeRf433 = mode
  },

  setAutomations(state, automations){
    state.automations = automations
  },
  setActiveAutomation(state, activeAutomation){
    state.activeAutomation = activeAutomation
  },

  setPairCode(state, pairCode){
    state.pairCode = pairCode
  },
  resetPairCode(state){
    state.pairCode = null
  },
  // Pairs management
  setPairs(state, pairs){
    state.pairs = pairs
  },
  addPair(state, pair){
    const index = state.pairs.findIndex(p => p.id === pair.id)
    if(index === -1){
      state.pairs.push(pair)
    } else {
      state.pairs[index] = pair
    }
  },
  deletePair(state, id){
    const index = state.pairs.findIndex(p => p.id === id)
    if(index > -1){
      state.pairs.splice(index, 1)
    }
  }
}
