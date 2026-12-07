<script>
import { invoke } from '@tauri-apps/api/core';
import { storage as deviceStorage } from '@/store/devices/device_store.js';
import { smartServerStorage } from '@/store/smart_server_store.js';
import { createErrorNotification } from '@/helpers/notificationHelper.js';

export default {
  name: 'SmartServerCard',
  data() {
    return {
      url: '',
      login: '',
      password: '',
      loading: false
    };
  },
  async created() {
    const saved = await smartServerStorage.get();
    this.url = saved.url;
    this.login = saved.login;
  },
  methods: {
    // Приводим ввод к виду http://host[:port]
    normalizeBase(value) {
      let s = String(value || '').trim().replace(/\/+$/, '');
      if (!s) return '';
      if (!/^https?:\/\//i.test(s)) s = `http://${s}`;
      try {
        const u = new URL(s);
        if (u.protocol !== 'http:' && u.protocol !== 'https:') return '';
        return `${u.protocol}//${u.host}`;
      } catch {
        return '';
      }
    },
    async deviceInfo() {
      const device = await deviceStorage.getActiveDevice();
      if (!device) throw new Error(this.$t('No active device selected'));
      const ips = (device.ips && device.ips.length ? device.ips : [device.ip]).filter(Boolean);
      const ip = device.ip || ips[0];
      if (!ip) throw new Error(this.$t('No active device selected'));
      if (!device.token) throw new Error(this.$t('The device has no access token. Set it in Main settings first.'));

      const info = await invoke('secure_request', {
        payload: {
          url: `http://${ip}/api/systeminfo`,
          method: 'GET',
          hmacKey: device.token,
          hmacId: 'admin'
        }
      });
      if (!info || info.success !== true || !info.data) {
        throw new Error(this.$t('Invalid token or unsynchronized clock'));
      }
      const hostname = info.data.hostname;
      if (!hostname || hostname === 'unknown') {
        throw new Error(this.$t('Device hostname is not set'));
      }
      return { hostname, ip, ips, token: device.token };
    },
    async register() {
      if (this.loading) return;
      this.loading = true;
      try {
        const base = this.normalizeBase(this.url);
        if (!base) throw new Error(this.$t('Server address is required'));
        if (!this.login || !this.password) throw new Error(this.$t('Login and password are required'));

        // Адрес сохраняем до запросов: Rust-слой считает его доверенным хостом
        await smartServerStorage.save({ url: base, login: this.login });

        // 1. Данные активного устройства (hostname нужен как external_id)
        const device = await this.deviceInfo();

        // 2. Логин в Умном Сервере
        const auth = await invoke('secure_request', {
          payload: {
            url: `${base}/api/auth/login/json`,
            method: 'POST',
            body: { username: this.login, password: this.password }
          }
        });
        if (!auth || !auth.access_token) {
          throw new Error(auth?.detail || this.$t('Invalid login or password'));
        }

        // 3. Привязка токена устройства (сервер сам зарегистрирует устройство, если его нет)
        const res = await invoke('secure_request', {
          payload: {
            url: `${base}/api/devices/${encodeURIComponent(device.hostname)}/token`,
            method: 'PUT',
            body: { token: device.token, ip: device.ip, ips: device.ips },
            headers: { Authorization: `Bearer ${auth.access_token}` }
          }
        });
        if (!res || res.auth !== 'ok') {
          throw new Error(res?.detail || this.$t('Registration failed'));
        }

        this.password = '';
        this.$store.commit('success', this.$t(
          res.created ? 'Device registered in Smart Server' : 'Device token updated in Smart Server'
        ));
      } catch (e) {
        this.$store.commit('addNotification', createErrorNotification(typeof e === 'string' ? e : e?.message || String(e)));
      } finally {
        this.loading = false;
      }
    }
  }
};
</script>

<template>
  <div class="text-title-large mb-4 font-weight-bold">
    {{ $t('Smart Server') }}
  </div>
  <VTextField
    v-model="url"
    class="mb-4"
    :label="$t('Server address')"
    placeholder="192.168.1.10:8000"
  />
  <VTextField
    v-model="login"
    class="mb-4"
    autocomplete="username"
    :label="$t('Login')"
  />
  <VTextField
    v-model="password"
    class="mb-4"
    type="password"
    autocomplete="current-password"
    :label="$t('Password')"
  />
  <VBtn
    prepend-icon="mdi-cloud-upload"
    :text="$t('Register device')"
    :loading="loading"
    @click="register"
  />
</template>
