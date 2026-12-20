<script>
export default {
  name: 'BoilerErrorFlags',
  props: {
    fault: {
      type: Object,
      required: true
    },
    resetting: {
      type: Boolean,
      default: false
    },
    expanded: {
      type: Boolean,
      default: false
    }
  },
  emits: ['reset'],
  computed: {
    allFlags() {
      const fault = this.fault || {}
      return [
        {key: 'service', label: 'Service request', active: !!fault.serviceRequest},
        {key: 'pressure', label: 'Low water pressure', active: !!fault.lowWaterPressure},
        {key: 'gas', label: 'Gas flame fault', active: !!fault.gasFlameFault},
        {key: 'air', label: 'Air pressure fault', active: !!fault.airPressureFault},
        {key: 'overheat', label: 'Overheating', active: !!fault.waterOverTemp}
      ]
    },
    activeFlags() {
      return this.allFlags.filter(flag => flag.active)
    },
    causeText() {
      if (this.activeFlags.length) {
        return this.activeFlags.map(flag => this.$t(flag.label)).join(', ')
      }
      if (this.fault?.code) return `${this.$t('Code')} ${this.fault.code}`
      return '—'
    },
    resetDisabled() {
      return !this.fault?.canReset || this.resetting || !!this.fault?.resetPending
    }
  }
}
</script>

<template>
  <VAlert
    v-if="fault && fault.active && !expanded"
    type="error"
    variant="tonal"
    density="compact"
    class="mb-3"
  >
    <div class="d-flex align-start flex-wrap ga-2">
      <VIcon
        icon="mdi-alert"
        size="18"
        class="mt-1"
      />
      <div class="flex-grow-1">
        <div class="text-title-small font-weight-medium">
          {{ $t('Boiler error') }}<template v-if="fault.code"> · {{ $t('Code') }} {{ fault.code }}</template><template v-if="fault.diagnosticCode"> · {{ $t('Diagnostic code') }} {{ fault.diagnosticCode }}</template>
        </div>
        <div
          v-if="activeFlags.length || fault.diagnostic"
          class="d-flex flex-wrap ga-1 mt-2"
        >
          <VChip
            v-if="fault.diagnostic"
            size="small"
            variant="tonal"
            color="warning"
          >
            {{ $t('Boiler diagnostic mode') }}
          </VChip>
          <VChip
            v-for="flag in activeFlags"
            :key="flag.key"
            size="small"
            variant="tonal"
            color="error"
          >
            {{ $t(flag.label) }}
          </VChip>
        </div>
        <div
          v-if="!fault.canReset"
          class="text-body-small mt-1"
        >
          {{ $t('Remote reset is disabled by the boiler') }}
        </div>
      </div>
      <VBtn
        size="small"
        variant="flat"
        color="error"
        :text="$t('Reset')"
        :disabled="resetDisabled"
        :loading="resetting || fault.resetPending"
        @click="$emit('reset')"
      />
    </div>
  </VAlert>

  <VCard
    v-else-if="fault && fault.active"
    color="error"
    variant="tonal"
    class="boiler-error mb-4"
  >
    <div class="d-flex align-center flex-wrap ga-2 px-4 pt-4 pb-2">
      <VIcon
        icon="mdi-alert"
        color="error"
        size="22"
      />
      <div class="flex-grow-1">
        <div class="text-title-medium font-weight-bold">
          {{ $t('Boiler error') }}
        </div>
        <div class="text-body-small">
          <template v-if="fault.code">{{ $t('Error code') }}: {{ fault.code }}</template>
          <template v-if="fault.code && fault.diagnosticCode"> · </template>
          <template v-if="fault.diagnosticCode">{{ $t('Diagnostic code') }}: {{ fault.diagnosticCode }}</template>
        </div>
      </div>
      <VBtn
        size="small"
        variant="flat"
        color="error"
        prepend-icon="mdi-restart"
        :text="$t('Reset')"
        :disabled="resetDisabled"
        :loading="resetting || fault.resetPending"
        @click="$emit('reset')"
      />
    </div>

    <VCardText class="pt-2">
      <div class="param">
        <span class="param-title">{{ $t('Cause') }}</span>
        <span class="param-value font-weight-medium">{{ causeText }}</span>
      </div>
      <div class="param">
        <span class="param-title">{{ $t('Boiler diagnostic mode') }}</span>
        <span class="param-value">{{ fault.diagnostic ? $t('Yes') : $t('No') }}</span>
      </div>
      <div class="param">
        <span class="param-title">{{ $t('Remote reset') }}</span>
        <span class="param-value">
          {{ fault.canReset ? $t('Available') : $t('Unavailable') }}
        </span>
      </div>

      <VDivider class="my-2" />

      <div
        v-for="flag in allFlags"
        :key="flag.key"
        class="param"
      >
        <span class="param-title">{{ $t(flag.label) }}</span>
        <span
          class="param-value"
          :class="flag.active ? 'text-error font-weight-medium' : 'opacity-70'"
        >
          {{ flag.active ? $t('Yes') : $t('No') }}
        </span>
      </div>
    </VCardText>
  </VCard>
</template>

<style scoped lang="scss">
.param {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: 4px 0;
}

.param-title {
  opacity: 0.8;
}
</style>
