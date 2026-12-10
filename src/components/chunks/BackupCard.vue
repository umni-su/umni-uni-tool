<script>
import formatBytes from '@/helpers/formatBytes.js';
import ConfirmationDialog from '@/components/chunks/ConfirmationDialog.vue';
import RebootConfirmation from '@/components/RebootConfirmation.vue';
import { save, open } from '@tauri-apps/plugin-dialog';
import { join } from '@tauri-apps/api/path';
import { revealItemInDir } from '@tauri-apps/plugin-opener';

const EMPTY_STORAGE = {
  mount: '',
  count: 0,
  files: [],
  upload_max: 32768,
  total: 0,
  used: 0
};

export default {
  name: 'BackupCard',
  components: { ConfirmationDialog, RebootConfirmation },
  data() {
    return {
      loading: false,
      supported: true,
      error: null,
      storage: { ...EMPTY_STORAGE },
      uploadFile: null,
      uploadName: '',
      uploading: false,
      restoreFiles: [],
      restoring: false,
      backingUp: false,
      backupProgress: { current: 0, total: 0 },
      formatting: false,
      formatConfirm: '',
      needReboot: false
    };
  },
  computed: {
    activeDevice() {
      return this.$store.getters['getActiveDevice'];
    },
    hasToken() {
      return !!this.activeDevice?.token;
    },
    files() {
      return [...(this.storage.files || [])].sort((a, b) => a.name.localeCompare(b.name));
    },
    usedPercent() {
      if (!this.storage.total) return 0;
      return Math.min(100, Math.round((this.storage.used / this.storage.total) * 100));
    },
    freeBytes() {
      return Math.max(0, (this.storage.total || 0) - (this.storage.used || 0));
    },
    uploadMax() {
      return this.storage.upload_max || 32768;
    },
    uploadNameValid() {
      return this.isValidName(this.uploadName);
    },
    uploadSizeValid() {
      return !!this.uploadFile && this.uploadFile.size <= this.uploadMax;
    },
    canUpload() {
      return !!this.uploadFile && this.uploadNameValid && this.uploadSizeValid && !this.uploading;
    },
    canRestore() {
      return Array.isArray(this.restoreFiles) && this.restoreFiles.length > 0 && !this.restoring;
    }
  },
  watch: {
    uploadFile(file) {
      if (file) {
        this.uploadName = file.name;
      }
    },
    'activeDevice.ip'() {
      this.resetDeviceState();
      this.refresh();
    },
    'activeDevice.token'() {
      this.refresh();
    }
  },
  created() {
    this.refresh();
  },
  methods: {
    sizeText(bytes) {
      const size = formatBytes(bytes);
      return typeof size === 'string' ? size : `${size.val} ${size.sizes}`;
    },
    isValidName(name) {
      const value = name || '';
      return /^[A-Za-z0-9._-]{1,31}$/.test(value)
        && !value.startsWith('.')
        && !value.endsWith('.tmp');
    },
    errorText(e) {
      const raw = typeof e === 'string' ? e : e?.message || String(e);
      try {
        const parsed = JSON.parse(raw);
        if (parsed?.error) return parsed.error;
      } catch {
        // not JSON
      }
      return raw;
    },
    timestamp() {
      const d = new Date();
      const pad = (n) => String(n).padStart(2, '0');
      return `${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}-`
        + `${pad(d.getHours())}${pad(d.getMinutes())}${pad(d.getSeconds())}`;
    },
    resetDeviceState() {
      this.needReboot = false;
      this.uploadFile = null;
      this.uploadName = '';
      this.restoreFiles = [];
      this.formatConfirm = '';
      this.storage = { ...EMPTY_STORAGE };
      this.error = null;
      this.supported = true;
    },
    async refresh() {
      if (!this.activeDevice?.ip || !this.hasToken) return;

      this.loading = true;
      this.error = null;
      try {
        const res = await this.$store.dispatch('storageList');
        if (!res) return;
        if (res.success && res.data) {
          this.storage = {
            ...this.storage,
            ...res.data,
            files: Array.isArray(res.data.files) ? res.data.files : []
          };
          this.supported = true;
        } else {
          this.error = res.error || this.$t('Failed to load storage');
        }
      } catch (e) {
        const message = this.errorText(e);
        if (/decoding|invalid type|expected value/i.test(message)) {
          this.supported = false;
          this.error = this.$t('Device firmware does not support backup API');
        } else {
          this.error = message;
        }
      } finally {
        this.loading = false;
      }
    },
    async fileToBytes(file) {
      const buffer = await file.arrayBuffer();
      return Array.from(new Uint8Array(buffer));
    },
    fileExists(name) {
      return (this.storage.files || []).some((file) => file.name === name);
    },
    deviceStillActive(ip) {
      return this.activeDevice?.ip === ip;
    },
    async confirmOverwrite(names) {
      try {
        return await this.$refs.confirm.show({
          title: this.$t('Replace file'),
          message: this.$t('File {name} already exists. Replace it?', { name: names }),
          okText: this.$t('Replace'),
          okIcon: 'mdi-file-replace',
          okColor: 'warning'
        });
      } catch {
        return false;
      }
    },
    async download(file) {
      const deviceIp = this.activeDevice?.ip;
      try {
        const path = await save({ defaultPath: file.name });
        if (!path) return;
        if (!this.deviceStillActive(deviceIp)) return;
        const bytes = await this.$store.dispatch('storageFetchFile', file.name);
        if (!this.deviceStillActive(deviceIp)) return;
        if (file.size > 0 && (!bytes || bytes.length === 0)) {
          throw new Error(this.$t('Download failed'));
        }
        await this.$store.dispatch('saveLocalFile', { path, bytes });
        this.$store.commit('success', this.$t('Saved'));
      } catch (e) {
        this.$store.commit('error', this.errorText(e));
      }
    },
    async backupAll() {
      if (this.backingUp || !this.files.length) return;

      try {
        const selected = await open({ directory: true, multiple: false });
        const dir = Array.isArray(selected) ? selected[0] : selected;
        if (!dir) return;

        const hostname = this.activeDevice?.hostname?.replace(/\.local\.?$/, '') || 'device';
        const folder = `umni-backup-${hostname}-${this.timestamp()}`;
        const targetDir = await join(dir, folder);

        const deviceIp = this.activeDevice?.ip;
        this.backingUp = true;
        this.backupProgress = { current: 0, total: this.files.length };
        const failures = [];

        for (const file of this.files) {
          if (!this.deviceStillActive(deviceIp)) {
            failures.push(this.$t('Device changed'));
            break;
          }
          try {
            const bytes = await this.$store.dispatch('storageFetchFile', file.name);
            if (file.size > 0 && (!bytes || bytes.length === 0)) {
              throw new Error(this.$t('Download failed'));
            }
            const path = await join(targetDir, file.name);
            await this.$store.dispatch('saveLocalFile', { path, bytes });
          } catch (e) {
            failures.push(`${file.name}: ${this.errorText(e)}`);
          } finally {
            this.backupProgress.current += 1;
          }
        }

        if (failures.length) {
          this.$store.commit('error', this.$t('Some files failed: {list}', { list: failures.join('; ') }));
        } else {
          this.$store.commit('success', this.$t('Backup created'));
          try {
            await revealItemInDir(targetDir);
          } catch {
            // not critical
          }
        }
      } catch (e) {
        this.$store.commit('error', this.errorText(e));
      } finally {
        this.backingUp = false;
      }
    },
    async upload() {
      if (!this.canUpload) return;
      const deviceIp = this.activeDevice?.ip;

      try {
        if (this.fileExists(this.uploadName)) {
          const ok = await this.confirmOverwrite(this.uploadName);
          if (!ok) return;
        }
        if (!this.deviceStillActive(deviceIp)) return;

        this.uploading = true;
        const bytes = await this.fileToBytes(this.uploadFile);
        const res = await this.$store.dispatch('storageUploadFile', {
          name: this.uploadName,
          bytes
        });

        if (!this.deviceStillActive(deviceIp)) return;

        if (res?.success) {
          this.$store.commit('success', this.$t('File uploaded'));
          this.needReboot = this.needReboot || !!res.data?.need_reboot;
          this.uploadFile = null;
          this.uploadName = '';
          await this.refresh();
        } else {
          this.$store.commit('error', res?.error || this.$t('Upload failed'));
        }
      } catch (e) {
        this.$store.commit('error', this.errorText(e));
      } finally {
        this.uploading = false;
      }
    },
    async restore() {
      if (!this.canRestore) return;

      const selected = this.restoreFiles || [];
      const valid = [];
      const failures = [];

      for (const file of selected) {
        if (!this.isValidName(file.name)) {
          failures.push(`${file.name}: ${this.$t('Invalid file name')}`);
          continue;
        }
        if (file.size > this.uploadMax) {
          failures.push(`${file.name}: ${this.$t('File is too large')}`);
          continue;
        }
        valid.push(file);
      }

      if (!valid.length) {
        this.$store.commit('error', this.$t('Some files failed: {list}', { list: failures.join('; ') }));
        return;
      }

      const deviceIp = this.activeDevice?.ip;
      const overwrite = valid.filter((file) => this.fileExists(file.name));
      if (overwrite.length) {
        const ok = await this.confirmOverwrite(overwrite.map((file) => file.name).join(', '));
        if (!ok) return;
      }
      if (!this.deviceStillActive(deviceIp)) return;

      this.restoring = true;
      this.backupProgress = { current: 0, total: valid.length };

      try {
        for (const file of valid) {
          if (!this.deviceStillActive(deviceIp)) {
            failures.push(this.$t('Device changed'));
            break;
          }
          try {
            const bytes = await this.fileToBytes(file);
            const res = await this.$store.dispatch('storageUploadFile', {
              name: file.name,
              bytes
            });
            if (res?.success) {
              this.needReboot = this.needReboot || !!res.data?.need_reboot;
            } else {
              failures.push(`${file.name}: ${res?.error || this.$t('Upload failed')}`);
            }
          } catch (e) {
            failures.push(`${file.name}: ${this.errorText(e)}`);
          } finally {
            this.backupProgress.current += 1;
          }
        }

        if (failures.length) {
          this.$store.commit('error', this.$t('Some files failed: {list}', { list: failures.join('; ') }));
        } else {
          this.$store.commit('success', this.$t('Restore completed'));
        }

        this.restoreFiles = [];
        await this.refresh();
      } finally {
        this.restoring = false;
      }
    },
    async formatStorage() {
      this.formatConfirm = '';
      const deviceIp = this.activeDevice?.ip;
      let ok;
      try {
        ok = await this.$refs.formatConfirm.show({
          title: this.$t('Format storage'),
          message: this.$t('Format storage warning'),
          okText: this.$t('Format'),
          okIcon: 'mdi-delete-forever',
          okColor: 'error'
        });
      } catch {
        ok = false;
      }
      if (!ok) return;
      if (!this.deviceStillActive(deviceIp)) return;

      this.formatting = true;
      try {
        const res = await this.$store.dispatch('storageFormat');
        if (!this.deviceStillActive(deviceIp)) return;
        if (res?.success) {
          this.$store.commit('success', this.$t('Storage formatted'));
          this.needReboot = true;
          await this.refresh();
        } else {
          this.$store.commit('error', res?.error || this.$t('Format failed'));
        }
      } catch (e) {
        this.$store.commit('error', this.errorText(e));
      } finally {
        this.formatting = false;
      }
    },
    async rebootDevice() {
      try {
        await this.$refs.reboot.reboot();
      } catch {
        // user cancelled
      }
    }
  }
};
</script>

<template>
  <VSheet>
    <VAlert
      v-if="!hasToken"
      variant="tonal"
      color="warning"
      icon="mdi-key-alert"
      class="mb-4"
    >
      {{ $t('The device has no access token. Set it in Main settings first.') }}
    </VAlert>

    <VAlert
      v-else-if="!supported"
      variant="tonal"
      color="warning"
      icon="mdi-alert"
      class="mb-4"
    >
      {{ $t('Device firmware does not support backup API') }}
    </VAlert>

    <template v-else>
      <VAlert
        v-if="error"
        variant="tonal"
        color="error"
        icon="mdi-alert-circle"
        class="mb-4"
      >
        {{ error }}
      </VAlert>

      <VAlert
        variant="tonal"
        color="primary"
        icon="mdi-information"
        class="mb-4"
      >
        {{ $t('Backup description') }}
      </VAlert>

      <VAlert
        variant="tonal"
        color="warning"
        icon="mdi-shield-alert"
        class="mb-4"
      >
        {{ $t('trust.json contains secrets. Download and upload only over a trusted network.') }}
      </VAlert>

      <VCard
        variant="outlined"
        class="mb-4"
      >
        <VCardTitle class="d-flex align-center">
          {{ $t('Storage') }}
          <VSpacer />
          <VBtn
            icon="mdi-refresh"
            variant="text"
            :loading="loading"
            @click="refresh"
          />
        </VCardTitle>
        <VCardText>
          <div class="d-flex justify-space-between mb-1">
            <span>{{ $t('Used') }}: {{ sizeText(storage.used) }}</span>
            <span>{{ $t('Free') }}: {{ sizeText(freeBytes) }}</span>
          </div>
          <VProgressLinear
            :model-value="usedPercent"
            :color="usedPercent > 85 ? 'warning' : 'primary'"
            height="8"
            rounded
          />
          <div class="text-caption mt-1">
            {{ storage.mount }} · {{ $t('Files') }}: {{ storage.count }} · {{ $t('Max upload') }}: {{ sizeText(uploadMax) }}
          </div>
        </VCardText>
      </VCard>

      <VCard
        variant="outlined"
        class="mb-4"
      >
        <VCardTitle class="d-flex align-center">
          {{ $t('Files') }}
          <VSpacer />
          <VBtn
            prepend-icon="mdi-folder-download"
            :text="$t('Download all')"
            variant="tonal"
            :loading="backingUp"
            :disabled="backingUp || !files.length"
            @click="backupAll"
          />
        </VCardTitle>
        <VCardText>
          <VProgressLinear
            v-if="backingUp"
            :model-value="backupProgress.current"
            :max="backupProgress.total || 1"
            class="mb-2"
          />
          <VList
            v-if="files.length"
            density="compact"
          >
            <VListItem
              v-for="file in files"
              :key="file.name"
            >
              <VListItemTitle>{{ file.name }}</VListItemTitle>
              <VListItemSubtitle>{{ sizeText(file.size) }}</VListItemSubtitle>
              <template #append>
                <VBtn
                  icon="mdi-download"
                  variant="text"
                  :disabled="backingUp"
                  @click.stop="download(file)"
                />
              </template>
            </VListItem>
          </VList>
          <div
            v-else
            class="text-medium-emphasis"
          >
            {{ $t('No files') }}
          </div>
        </VCardText>
      </VCard>

      <VCard
        variant="outlined"
        class="mb-4"
      >
        <VCardTitle>{{ $t('Upload file') }}</VCardTitle>
        <VCardText>
          <VFileInput
            v-model="uploadFile"
            :label="$t('Choose file')"
          />
          <VTextField
            v-model="uploadName"
            :label="$t('File name on device')"
            :error-messages="uploadName && !uploadNameValid ? [$t('Invalid file name')] : []"
            class="mt-2"
          />
          <div
            v-if="uploadFile && !uploadSizeValid"
            class="text-error text-caption mt-1"
          >
            {{ $t('File is too large') }}
          </div>
          <VBtn
            prepend-icon="mdi-upload"
            :text="$t('Upload')"
            :disabled="!canUpload"
            :loading="uploading"
            class="mt-2"
            @click="upload"
          />
        </VCardText>
      </VCard>

      <VCard
        variant="outlined"
        class="mb-4"
      >
        <VCardTitle>{{ $t('Restore files') }}</VCardTitle>
        <VCardText>
          <VFileInput
            v-model="restoreFiles"
            :label="$t('Choose files')"
            multiple
            chips
          />
          <VBtn
            prepend-icon="mdi-restore"
            :text="$t('Restore')"
            :disabled="!canRestore"
            :loading="restoring"
            class="mt-2"
            @click="restore"
          />
          <VProgressLinear
            v-if="restoring"
            :model-value="backupProgress.current"
            :max="backupProgress.total || 1"
            class="mt-2"
          />
        </VCardText>
      </VCard>

      <VCard variant="outlined">
        <VCardTitle class="text-error">
          {{ $t('Danger zone') }}
        </VCardTitle>
        <VCardText>
          <VAlert
            variant="tonal"
            color="error"
            icon="mdi-alert"
            class="mb-2"
          >
            {{ $t('Format storage warning') }}
          </VAlert>
          <VBtn
            color="error"
            prepend-icon="mdi-delete-forever"
            :text="$t('Format storage')"
            :loading="formatting"
            @click="formatStorage"
          />
        </VCardText>
      </VCard>

      <VAlert
        v-if="needReboot"
        variant="tonal"
        color="warning"
        icon="mdi-restart"
        class="mt-4"
      >
        <div class="d-flex align-center">
          <span>{{ $t('Reboot required') }}</span>
          <VSpacer />
          <VBtn
            :text="$t('Reboot')"
            prepend-icon="mdi-restart"
            @click="rebootDevice"
          />
        </div>
      </VAlert>
    </template>

    <ConfirmationDialog ref="confirm" />
    <ConfirmationDialog
      ref="formatConfirm"
      :disabled="formatConfirm !== 'FORMAT'"
    >
      <VTextField
        v-model="formatConfirm"
        :label="$t('Type FORMAT to confirm')"
        class="mt-4"
      />
    </ConfirmationDialog>
    <RebootConfirmation ref="reboot" />
  </VSheet>
</template>

<style scoped lang="scss">
</style>
