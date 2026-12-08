<script>
import {isPermissionGranted, requestPermission} from '@tauri-apps/plugin-notification';
import {listen} from '@tauri-apps/api/event';

import LoginPage from '@/components/pages/LoginPage.vue';
import DefaultPage from '@/components/pages/DefaultPage.vue';
import AppNotifications from '@/components/chunks/AppNotifications.vue';
import {storage as deviceStorage} from '@/store/devices/device_store.js';
import AddDeviceModal from '@/components/AddDeviceModal.vue';
import DeviceDiscoveryModal from '@/components/chunks/DeviceDiscoveryModal.vue';
import ErrorPage from '@/components/pages/ErrorPage.vue';
import {invoke} from '@tauri-apps/api/core';
export default {
  name: 'App',
  components: {
    ErrorPage,
    DeviceDiscoveryModal,
    AddDeviceModal,
    AppNotifications,
    DefaultPage,
    LoginPage
  },
  data() {
    return {
      visible: false,
      loading: false,
      unListenDevices: null
    }
  },
  computed: {
    appError(){
      return this.$store.getters['getAppError']
    },
    authenticated() {
      return this.$store.getters['isAuthenticated']
    },
    authChecked() {
      return this.$store.getters['isAuthChecked']
    },
    activeDevice() {
      return this.$store.getters['getActiveDevice']
    },
    theme() {
      return this.$store.getters['getTheme']
    },

  },

  watch:{
    activeDevice:{
      async handler(val, oldVal){
        if (val === null) {
          this.loading = false
          return
        }
        // Title updates of the same device do not require a full reload.
        const sameDevice = val.hostname === oldVal?.hostname
        const sameIp = val.ip === oldVal?.ip
        const sameToken = (val.token || null) === (oldVal?.token || null)
        if (sameDevice && sameIp && sameToken) return

        const epoch = this.$store.state.deviceEpoch
        this.loading = true

        try {
          if (!this.$route.name || this.$route.path === '/') {
            await this.$router.replace({name: 'home_panel'})
          }

          await this.$store.dispatch('syslog/initSyslog')
          if (this.$store.state.deviceEpoch !== epoch) return

          const res = await this.getSystemInfo()
          if (this.$store.state.deviceEpoch !== epoch) return
          if (res?.success) {
            this.ensureSupportedRoute()
          }
        } catch (error) {
          // Responses from a previously selected device must not affect the UI.
          if (error?.stale || this.$store.state.deviceEpoch !== epoch) return
          if (error?.status === 401) {
            this.$store.commit('setAuthenticated', false)
          }
          // Network errors are already reported through appError.
        } finally {
          if (this.$store.state.deviceEpoch === epoch) {
            this.loading = false
          }
        }
      }
    },
  },
  async beforeCreate() {
    const [activeDevice, devices] = await Promise.all([
      deviceStorage.getActiveDevice(),
      deviceStorage.loadSavedDevices()
    ])
    this.$store.commit('setDevices', devices)
    if (activeDevice === null) {
      // проверять нечего — показываем экран токена/сканирования сразу
      this.$store.commit('setAuthenticated', false)
    }
    await this.$store.dispatch('selectActiveDevice', activeDevice)
  },
  async mounted() {
    // Слушатель mDNS живёт в App.vue, т.к. DefaultPage размонтирован на экране токена,
    // а сканировать устройства нужно и оттуда.
    this.unListenDevices = await listen('device-found', (event) => {
      const [, hostname, ips, txt] = event.payload
      const name = hostname.replace('.local.', '.local')
      const title = txt?.title?.trim()
      this.$store.commit('saveDevice', {
        name,
        hostname: name,
        ip: ips[0],
        lastSeen: Date.now(),
        online: true,
        fromScan: true,
        txt,
        ...(title ? {title} : {})
      })
    })
    this.unListenSnapshot = await listen('devices-snapshot', (event) => {
      this.$store.dispatch('applyDeviceSnapshot', event.payload)
    })
    this.onVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        invoke('restart_mdns_discovery').catch(err => console.error('mDNS restart failed:', err))
      }
    }
    document.addEventListener('visibilitychange', this.onVisibilityChange)

    let permissionGranted = await isPermissionGranted();

    if (!permissionGranted) {
      const permission = await requestPermission();
      permissionGranted = permission === 'granted';
    }

    if (permissionGranted) {
      console.log('✓ Уведомления разрешены');
    } else {
      console.warn('✗ Нет разрешения на уведомления');
    }
  },
  beforeUnmount() {
    if (this.unListenDevices) {
      this.unListenDevices()
      this.unListenDevices = null
    }
    if (this.unListenSnapshot) {
      this.unListenSnapshot()
      this.unListenSnapshot = null
    }
    document.removeEventListener('visibilitychange', this.onVisibilityChange)
    this.$store.dispatch('syslog/closeSyslog')
  },
  async created() {
    this.visible = true
    await invoke('start_mdns_discovery')
  },
  methods: {
    async getSystemInfo() {
      return this.$store.dispatch('getSystemInfo')
    },

    ensureSupportedRoute() {
      const requiredCapabilities = {
        climate_panel: ['opentherm'],
        dio_panel: ['outputs', 'inputs', 'opencollectors'],
        analog: ['ai1', 'ai2', 'ntc1', 'ntc2'],
        rf_panel: ['rf433'],
        one_wire_panel: ['onewire'],
        cron: ['cron']
      }

      const required = requiredCapabilities[this.$route.name]
      if (!required) return

      const capabilities = this.$store.getters['getCapabilities'] || []
      const supported = required.some(capability => capabilities.includes(capability))
      if (!supported) {
        this.$router.replace({name: 'home_panel'})
      }
    }
  }
}
</script>

<template>
  <VSheet
    v-if="visible"
    class="fill-height"
  >
    <ErrorPage v-if="appError !== null" />
    <VApp
      v-else
      :theme="theme"
    >
      <LoginPage v-if="authChecked && !authenticated" />
      <DefaultPage v-else-if="authenticated" />
      <VSheet
        v-else
        color="primary"
        rounded="0"
        class="fill-height d-flex align-center justify-center"
      >
        <VProgressCircular
          indeterminate
          size="48"
        />
      </VSheet>
    </VApp>

    <AppNotifications />
    <DeviceDiscoveryModal />
    <AddDeviceModal />
  </VSheet>
</template>

<style>
body {
  /* Добавляет отступ сверху, равный высоте статус-бара/челки */
  padding-top: env(safe-area-inset-top);
  /* На всякий случай для низа (где полоска жестов) */
  padding-bottom: env(safe-area-inset-bottom);
  /* Для боковых вырезов в альбомной ориентации */
  padding-left: env(safe-area-inset-left);
  padding-right: env(safe-area-inset-right);
}
</style>
