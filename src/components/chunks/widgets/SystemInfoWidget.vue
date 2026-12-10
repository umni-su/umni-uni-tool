<script>
import {resetErrorCodeToString} from '@/helpers/resetReason.js'
import {chipInfoToString} from '@/helpers/chipInfo.js'
import dateToStringDateTime from '@/helpers/dateToStringDateTime.js';

export default {
  name: 'SystemInfoWidget',
  computed: {
    sysinfo() {
      return this.$store.getters['getSystemInfo']
    },
    heap() {
      return this.$store.getters['getHeapInfo']
    },
    lastReset() {
      const date = new Date(this.sysinfo?.last_reset)
      return dateToStringDateTime(date)
    },
    resetReason() {
      return resetErrorCodeToString(this.sysinfo?.reset_reason)
    },
    freeHeap() {
      return this.heap.free
    },
    totalHeap() {
      return this.heap.total
    },
    storage() {
      return this.$store.getters['getStorageInfo']
    },
    storageUsage() {
      if (!this.storage?.total) {
        return 0
      }
      return Math.min(100, Number(((this.storage.used * 100) / this.storage.total).toFixed(2)))
    },
    storageColor() {
      if (this.storageUsage < 60) {
        return 'success'
      } else if (this.storageUsage < 85) {
        return 'warning'
      }
      return 'error'
    },
    usage() {
      return ((this.totalHeap - this.freeHeap) * 100 / this.totalHeap).toFixed(2)
    },
    className() {
      if (this.usage <= 60) {
        return 'bg-success'
      } else if (this.usage < 80 && this.usage > 60) {
        return 'bg-warning'
      } else {
        return 'bg-error'
      }
    },
    uptime() {
      return this.toDHS(this.sysinfo.uptime)
    },
    timeInfo() {
      return this.sysinfo?.time || null
    },
    localTime() {
      return this.timeInfo?.local || '-'
    },
    timezone() {
      return this.timeInfo?.tz || '-'
    },
    ntpStatus() {
      if (!this.timeInfo) {
        return {color: 'secondary', text: this.$t('Unknown')}
      }
      if (this.timeInfo.ntp_synced) {
        return {color: 'success', text: this.$t('Synced')}
      }
      if (this.timeInfo.time_synced) {
        return {color: 'warning', text: this.$t('Not synced')}
      }
      return {color: 'error', text: this.$t('No time')}
    },
    cronInfo() {
      return this.sysinfo?.cron || null
    },
    cronLastRun() {
      const last = this.cronInfo?.last_fire
      return last && last.length ? last : this.$t('Never')
    },
    version() {
      return this.$store.getters['getVersion']
    }
  },
  methods: {
    chipInfoToString,
    toDHS(t) {
      const cd = 24 * 60 * 60 * 1000 * 1000
      const ch = 60 * 60 * 1000 * 1000
      let d = Math.floor(t / cd)
      let h = Math.floor((t - d * cd) / ch)
      let m = Math.round((t - d * cd - h * ch) / 60000 / 1000)

      const pad = function (n) {
        return n < 10 ? '0' + n : n
      }

      if (m === 60) {
        h++
        m = 0
      }
      if (h === 24) {
        d++
        h = 0
      }
      return {days: d, hours: pad(h), minutes: pad(m)}
    }
  }
}
</script>

<template>
  <VCard
    v-if="sysinfo"
    class="fill-height"
    :title="$t('System information')"
  >
    <template #subtitle>
      <VProgressLinear
        class="mt-1"
        color="primary"
        :model-value="usage"
      />
    </template>
    <VTable>
      <tbody>
        <tr>
          <td>{{ $t('Device') }}</td>
          <td>{{ sysinfo?.device ?? '-' }}</td>
        </tr>
        <tr>
          <td>{{ $t('Firmware version') }}</td>
          <td>{{ sysinfo?.fw_ver }}</td>
        </tr>
        <tr>
          <td>{{ $t('Web version') }}</td>
          <td>{{ version }}</td>
        </tr>
        <tr>
          <td>{{ $t('Uptime') }}</td>
          <td>{{ uptime.days }}{{ $t('d') }} {{ uptime.hours }}{{ $t('h') }} {{ uptime.minutes }}{{ $t('m') }}</td>
        </tr>
        <tr v-if="timeInfo">
          <td>{{ $t('Local time') }}</td>
          <td>
            <div class="d-flex align-center justify-space-between ga-2">
              <span>{{ localTime }}</span>
              <VChip
                :color="ntpStatus.color"
                size="small"
                variant="tonal"
              >
                {{ ntpStatus.text }}
              </VChip>
            </div>
            <div class="text-body-small opacity-70">
              {{ $t('Timezone') }}: {{ timezone }}
            </div>
          </td>
        </tr>
        <tr v-if="cronInfo">
          <td>{{ $t('Schedule') }}</td>
          <td>
            <div>{{ $t('Rules') }}: {{ cronInfo.rules }}</div>
            <div class="text-body-small opacity-70">
              {{ $t('Last run') }}: {{ cronLastRun }}
            </div>
            <VAlert
              v-if="cronInfo.last_error"
              type="warning"
              variant="tonal"
              density="compact"
              class="mt-1"
              :text="cronInfo.last_error"
            />
          </td>
        </tr>
        <tr>
          <td>{{ $t('Memory usage') }}</td>
          <td>{{ usage }}%</td>
        </tr>
        <tr v-if="storage">
          <td>{{ $t('SPIFFS usage') }}</td>
          <td>
            <div class="d-flex justify-space-between">
              <span>{{ storage.used }} / {{ storage.total }} B</span>
              <span>{{ storageUsage }}%</span>
            </div>
            <VProgressLinear
              :model-value="storageUsage"
              :color="storageColor"
              height="6"
              rounded
            />
          </td>
        </tr>
        <tr>
          <td>{{ $t('Reset reason') }}</td>
          <td>{{ resetReason }}</td>
        </tr>
      </tbody>
    </VTable>
  </VCard>
</template>

<style scoped lang="scss">
.card-body-full-height {
  height: 100%;
  display: flex;
  flex-direction: column;
  justify-content: center;
  margin-top: -20px;
}


</style>
