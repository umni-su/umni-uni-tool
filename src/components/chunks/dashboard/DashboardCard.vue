<script>
import {formatNumber, iconOf, srcKind, srcRef, PANEL_SRC, PANEL_WIDGET} from '@/helpers/dashboard.js'
import DashboardOpenThermPanel from '@/components/chunks/dashboard/DashboardOpenThermPanel.vue'

export default {
  name: 'DashboardCard',
  components: {DashboardOpenThermPanel},
  props: {
    card: {
      type: Object,
      required: true
    },
    state: {
      type: Object,
      default: null
    },
    meta: {
      type: Object,
      default: null
    },
    editing: {
      type: Boolean,
      default: false
    },
    resetting: {
      type: Boolean,
      default: false
    },
    first: {
      type: Boolean,
      default: false
    },
    last: {
      type: Boolean,
      default: false
    }
  },
  emits: ['set', 'set-src', 'reset', 'edit', 'remove', 'move-up', 'move-down'],
  data() {
    return {
      draft: 0,
      dragging: false
    }
  },
  computed: {
    kind() {
      return srcKind(this.card.src)
    },
    isPanel() {
      return this.card.widget === PANEL_WIDGET || this.card.src === PANEL_SRC
    },
    title() {
      if (this.isPanel) return this.$t('Boiler')
      return this.meta?.description || srcRef(this.card.src)
    },
    subtitle() {
      if (this.isPanel) return null
      return this.meta?.description ? srcRef(this.card.src) : null
    },
    icon() {
      return iconOf(this.card)
    },
    isError() {
      return !!this.state && this.state.ok === false
    },
    isBool() {
      return this.state?.kind === 'bool'
    },
    isReadonly() {
      return !!this.state?.ro
    },
    hasRange() {
      return !this.isBool &&
        Number.isFinite(Number(this.state?.min)) &&
        Number.isFinite(Number(this.state?.max))
    },
    step() {
      const step = Number(this.state?.step)
      return Number.isFinite(step) && step > 0 ? step : 1
    },
    widget() {
      if (this.card.widget && this.card.widget !== 'auto') return this.card.widget
      if (this.isBool) return 'switch'
      if (this.hasRange) return 'slider'
      return 'input'
    },
    displayValue() {
      if (this.isError) return '—'
      if (this.isBool) return this.state?.value ? this.$t('On') : this.$t('Off')
      return formatNumber(this.state)
    },
    draftLabel() {
      // Пока тянем слайдер, показываем локальное значение, а не серверное.
      return formatNumber({value: this.draft, unit: this.state?.unit})
    },
    errorText() {
      if (this.state?.error === 'not_found') return this.$t('Source not found')
      if (this.state?.error === 'unsupported') return this.$t('Widget unavailable')
      return this.$t('Widget unavailable')
    }
  },
  watch: {
    'state.value'(value) {
      if (!this.dragging) this.draft = Number(value ?? 0)
    },
    'card.src'() {
      this.syncDraft()
    },
    'state.min'() {
      if (!this.dragging) this.syncDraft()
    }
  },
  created() {
    this.syncDraft()
  },
  methods: {
    formatNumber,
    syncDraft() {
      this.draft = Number(this.state?.value ?? 0)
    },
    same(value) {
      return Math.abs(Number(value) - Number(this.state?.value ?? 0)) < 1e-9
    },
    commit(value) {
      const number = Number(value)
      if (!Number.isFinite(number) || this.same(number)) return
      this.$emit('set', number)
    },
    onSliderStart() {
      this.dragging = true
    },
    onSliderEnd() {
      this.dragging = false
      this.commit(this.draft)
    },
    changeStep(delta) {
      const min = Number(this.state?.min)
      const max = Number(this.state?.max)
      let next = Number(this.draft) + delta * this.step
      if (Number.isFinite(min)) next = Math.max(min, next)
      if (Number.isFinite(max)) next = Math.min(max, next)
      next = Number(next.toFixed(3))
      this.draft = next
      this.commit(next)
    },
    commitInput() {
      this.commit(this.draft)
    }
  }
}
</script>

<template>
  <VCard
    class="dashboard-card fill-height"
    :class="{'dashboard-card--error': isError}"
  >
    <template #prepend>
      <VAvatar
        variant="tonal"
        :color="isError ? 'error' : 'primary'"
        size="40"
      >
        <VIcon :icon="icon" />
      </VAvatar>
    </template>

    <template #title>
      <div class="text-title-medium font-weight-bold">
        {{ title }}
      </div>
      <div
        v-if="subtitle"
        class="text-body-small opacity-60"
      >
        {{ subtitle }}
      </div>
    </template>

    <template #append>
      <div
        v-if="editing"
        class="d-flex align-center"
      >
        <VBtn
          icon="mdi-arrow-up"
          size="small"
          density="comfortable"
          variant="plain"
          :disabled="first"
          :title="$t('Move up')"
          @click="$emit('move-up')"
        />
        <VBtn
          icon="mdi-arrow-down"
          size="small"
          density="comfortable"
          variant="plain"
          :disabled="last"
          :title="$t('Move down')"
          @click="$emit('move-down')"
        />
        <VBtn
          icon="mdi-pencil"
          size="small"
          density="comfortable"
          variant="plain"
          :title="$t('Edit')"
          @click="$emit('edit')"
        />
        <VBtn
          icon="mdi-trash-can"
          size="small"
          density="comfortable"
          variant="plain"
          color="error"
          :title="$t('Delete')"
          @click="$emit('remove')"
        />
      </div>
      <VIcon
        v-else-if="isReadonly"
        icon="mdi-lock-outline"
        size="small"
        class="opacity-40"
      />
    </template>

    <VCardText class="pt-2">
      <DashboardOpenThermPanel
        v-if="isPanel"
        :state="state"
        :resetting="resetting"
        :editing="editing"
        @set="$emit('set-src', $event)"
        @reset="$emit('reset')"
      />

      <div
        v-else-if="!state"
        class="text-body-medium opacity-60"
      >
        —
      </div>

      <div
        v-else-if="isError"
        class="text-body-medium text-error"
      >
        {{ errorText }}
      </div>

      <template v-else-if="isBool && widget !== 'stat'">
        <div class="d-flex align-center justify-space-between">
          <span class="text-headline-small font-weight-bold">{{ displayValue }}</span>
          <VSwitch
            :model-value="!!state?.value"
            :disabled="isReadonly"
            color="primary"
            hide-details
            density="comfortable"
            @update:model-value="commit($event ? 1 : 0)"
          />
        </div>
      </template>

      <template v-else-if="isReadonly || widget === 'stat'">
        <div class="dashboard-card__value">
          {{ displayValue }}
        </div>
      </template>

      <template v-else-if="widget === 'slider' && hasRange">
        <div class="d-flex align-center justify-space-between mb-1">
          <span class="text-headline-small font-weight-bold">{{ draftLabel }}</span>
        </div>
        <VSlider
          v-model="draft"
          :min="Number(state.min)"
          :max="Number(state.max)"
          :step="step"
          :thumb-size="26"
          :track-size="6"
          hide-details
          color="primary"
          @start="onSliderStart"
          @end="onSliderEnd"
        >
          <template #prepend>
            <VBtn
              icon="mdi-minus"
              size="small"
              density="comfortable"
              :disabled="draft <= Number(state.min)"
              @click="changeStep(-1)"
            />
          </template>
          <template #append>
            <VBtn
              icon="mdi-plus"
              size="small"
              density="comfortable"
              :disabled="draft >= Number(state.max)"
              @click="changeStep(1)"
            />
          </template>
        </VSlider>
      </template>

      <template v-else>
        <VTextField
          v-model.number="draft"
          type="number"
          density="compact"
          hide-details
          variant="outlined"
          :suffix="state?.unit || undefined"
          @blur="commitInput"
          @keydown.enter="commitInput"
        />
      </template>
    </VCardText>
  </VCard>
</template>

<style scoped>
.dashboard-card--error {
  border: 1px solid rgba(var(--v-theme-error), 0.4);
}

.dashboard-card__value {
  font-size: 2rem;
  line-height: 1.1;
  font-weight: 700;
}
</style>
