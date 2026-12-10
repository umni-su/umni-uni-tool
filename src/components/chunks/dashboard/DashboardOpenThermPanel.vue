<script>
import {formatNumber} from '@/helpers/dashboard.js'

/**
 * Тело композитной карточки котла (src: ot:panel).
 * Уставки CH/DHW, текущая температура носителя и сброс ошибки.
 */
export default {
  name: 'DashboardOpenThermPanel',
  props: {
    state: {
      type: Object,
      default: null
    },
    resetting: {
      type: Boolean,
      default: false
    },
    editing: {
      type: Boolean,
      default: false
    }
  },
  emits: ['set', 'reset'],
  data() {
    return {
      chDraft: 0,
      dhwDraft: 0,
      chDragging: false,
      dhwDragging: false,
      chOn: false,
      dhwOn: false
    }
  },
  computed: {
    fields() {
      return this.state?.fields || {}
    },
    ch() {
      return this.fields.ch_sp || null
    },
    dhw() {
      return this.fields.dhw_sp || null
    },
    dhwPresent() {
      return this.fields.dhw_present ? !!this.fields.dhw_present.value : true
    },
    flameOn() {
      return !!this.fields.flame_on?.value
    },
    hasFault() {
      return !!this.fields.is_fault?.value
    },
    faultCode() {
      const code = Number(this.fields.fault_code?.value)
      return Number.isFinite(code) ? code : 0
    },
    resetAvailable() {
      return this.fields.reset_available ? !!this.fields.reset_available.value : true
    },
    resetPending() {
      return !!this.fields.reset_pending?.value
    },
    temperatureLabel() {
      return formatNumber(this.fields.boiler_temperature)
    },
    chLabel() {
      return formatNumber({value: this.chDraft, unit: this.ch?.unit})
    },
    dhwLabel() {
      return formatNumber({value: this.dhwDraft, unit: this.dhw?.unit})
    },
    chMin() {
      return this.numberOr(this.ch?.min, 0)
    },
    chMax() {
      return this.numberOr(this.ch?.max, 100)
    },
    chStep() {
      return this.numberOr(this.ch?.step, 1)
    },
    dhwMin() {
      return this.numberOr(this.dhw?.min, 0)
    },
    dhwMax() {
      return this.numberOr(this.dhw?.max, 100)
    },
    dhwStep() {
      return this.numberOr(this.dhw?.step, 1)
    },
    errorText() {
      return this.$t('Boiler unavailable')
    }
  },
  watch: {
    'fields.ch_sp.value'(value) {
      if (!this.chDragging) this.chDraft = Number(value ?? 0)
    },
    'fields.dhw_sp.value'(value) {
      if (!this.dhwDragging) this.dhwDraft = Number(value ?? 0)
    },
    'fields.ch_en.value'(value) {
      this.chOn = !!value
    },
    'fields.dhw_en.value'(value) {
      this.dhwOn = !!value
    }
  },
  created() {
    this.syncValues()
  },
  methods: {
    numberOr(value, fallback) {
      const number = Number(value)
      return Number.isFinite(number) ? number : fallback
    },
    syncValues() {
      this.chDraft = Number(this.fields.ch_sp?.value ?? 0)
      this.dhwDraft = Number(this.fields.dhw_sp?.value ?? 0)
      this.chOn = !!this.fields.ch_en?.value
      this.dhwOn = !!this.fields.dhw_en?.value
    },
    commitField(name, value) {
      const number = Number(value)
      if (!Number.isFinite(number)) return
      this.$emit('set', {src: `ot:${name}`, value: number})
    },
    toggleCh() {
      this.chOn = !this.chOn
      this.$emit('set', {src: 'ot:ch_en', value: this.chOn})
    },
    toggleDhw() {
      this.dhwOn = !this.dhwOn
      this.$emit('set', {src: 'ot:dhw_en', value: this.dhwOn})
    },
    endCh() {
      this.chDragging = false
      this.commitField('ch_sp', this.chDraft)
    },
    endDhw() {
      this.dhwDragging = false
      this.commitField('dhw_sp', this.dhwDraft)
    }
  }
}
</script>

<template>
  <div
    v-if="!state && editing"
    class="text-body-medium opacity-70"
  >
    {{ $t('Save the page to load boiler data') }}
  </div>

  <div
    v-else-if="!state"
    class="text-body-medium opacity-60"
  >
    —
  </div>

  <div
    v-else-if="state.ok === false"
    class="text-body-medium text-error"
  >
    {{ errorText }}
  </div>

  <template v-else>
    <VAlert
      v-if="hasFault"
      type="error"
      variant="tonal"
      density="compact"
      class="mb-3"
    >
      <div class="d-flex align-center flex-wrap ga-2">
        <VIcon
          icon="mdi-alert"
          size="18"
        />
        <span class="text-body-medium">
          {{ $t('Boiler error') }}<template v-if="faultCode"> · {{ $t('Code') }} {{ faultCode }}</template>
        </span>
        <VSpacer />
        <VBtn
          size="small"
          variant="flat"
          color="error"
          :text="$t('Reset')"
          :disabled="!resetAvailable || resetting || resetPending"
          :loading="resetting || resetPending"
          @click="$emit('reset')"
        />
      </div>
    </VAlert>

    <div
      v-if="ch"
      class="d-flex align-center ga-3"
    >
      <VBtn
        :icon="chOn ? 'mdi-fire' : 'mdi-fire-off'"
        :color="chOn ? 'orange' : 'default'"
        variant="tonal"
        rounded="pill"
        size="large"
        :title="chOn ? $t('Turn off heating') : $t('Turn on heating')"
        @click="toggleCh"
      />
      <div class="flex-grow-1">
        <div class="d-flex align-center justify-space-between">
          <span class="text-body-medium opacity-70">{{ $t('Heating') }}</span>
          <span class="text-title-medium font-weight-bold">{{ chLabel }}</span>
        </div>
        <VSlider
          v-model="chDraft"
          :min="chMin"
          :max="chMax"
          :step="chStep"
          :thumb-size="24"
          :track-size="6"
          hide-details
          color="orange"
          @start="chDragging = true"
          @end="endCh"
        />
      </div>
    </div>

    <div
      v-if="dhwPresent && dhw"
      class="d-flex align-center ga-3 mt-2"
    >
      <VBtn
        :icon="dhwOn ? 'mdi-water' : 'mdi-water-off'"
        :color="dhwOn ? 'primary' : 'default'"
        variant="tonal"
        rounded="pill"
        size="large"
        :title="dhwOn ? $t('Turn off hot water') : $t('Turn on hot water')"
        @click="toggleDhw"
      />
      <div class="flex-grow-1">
        <div class="d-flex align-center justify-space-between">
          <span class="text-body-medium opacity-70">{{ $t('Hot water') }}</span>
          <span class="text-title-medium font-weight-bold">{{ dhwLabel }}</span>
        </div>
        <VSlider
          v-model="dhwDraft"
          :min="dhwMin"
          :max="dhwMax"
          :step="dhwStep"
          :thumb-size="24"
          :track-size="6"
          hide-details
          color="primary"
          @start="dhwDragging = true"
          @end="endDhw"
        />
      </div>
    </div>

    <VDivider class="my-3" />

    <div class="d-flex align-center">
      <VIcon
        :icon="flameOn ? 'mdi-fire' : 'mdi-fire-off'"
        :color="flameOn ? 'orange' : undefined"
        size="20"
      />
      <span class="text-body-medium opacity-70 ml-2">{{ $t('Water temperature') }}</span>
      <VSpacer />
      <span class="text-headline-small font-weight-bold">{{ temperatureLabel }}</span>
    </div>
  </template>
</template>

<style scoped>
</style>
