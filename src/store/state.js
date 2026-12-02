import {createChartsState, createConfState, createSensorDataState} from './device_state.js'

export default {
  authenticated:false,
  // true, когда попытка авторизации завершилась (успех или провал).
  // Нужен, чтобы не показывать экран токена, пока идёт первая проверка устройства.
  authChecked:false,
  appNotifications: [],
  appError: null,
  automations: [],
  activeAutomation: null,
  theme: localStorage.getItem('theme') !== null ? localStorage.getItem('theme') : 'light',
  loading: false,
  debug: false,
  devices:[],
  pairs:[],
  sidebarOpen:localStorage.getItem('sidebarOpen') !== null ? localStorage.getItem('sidebarOpen') : false,
  sidebarRail:localStorage.getItem('sidebarRail') !== null ? localStorage.getItem('sidebarRail') : true,
  scanMode: false,
  activeDevice: null,
  // Increments on every active device change. Async responses started for a
  // previous device must not commit their data into the new device state.
  deviceEpoch: 0,
  addDevice: null,
  deviceRequestError: false,
  deviceConfiguration: null,
  reboot: false,
  flash: false,
  scanRf433: false,
  pairCode: null,
  bottomNav: false,

  state: {
    info: null,           // /api/systeminfo
    conf: createConfState(),        // конфигурации /api/conf
    sensorData: createSensorDataState() // данные POST /api/state
  },

  charts: createChartsState(),

  version: null,
  refreshInterval: 10000,
  refreshTick: 0
}
