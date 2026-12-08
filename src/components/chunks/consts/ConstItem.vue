<script>
import {constStep, parseConstInput} from '@/helpers/consts.js'

export default {
  name: 'ConstItem',
  props: {
    item: {
      type: Object,
      required: true
    },
    saving: {
      type: Boolean,
      default: false
    }
  },
  emits: ['on-update', 'on-reset', 'on-edit', 'on-delete'],
  data() {
    return {
      draftValue: this.item.value
    }
  },
  computed: {
    isBool() {
      return this.item.type === 'bool'
    },
    hasRange() {
      return !this.isBool &&
        this.item.min !== null && this.item.min !== undefined &&
        this.item.max !== null && this.item.max !== undefined
    },
    step() {
      return constStep(this.item)
    },
    typeLabel() {
      return this.isBool ? this.$t('Boolean') : this.$t('Number')
    },
    draftLabel() {
      const value = parseConstInput(this.draftValue)
      if (value === null) return ''
      const rounded = Number(value.toFixed(3))
      return `${rounded}${this.item.unit ? ` ${this.item.unit}` : ''}`
    },
    isDefault() {
      return this.item.value === this.item.default
    }
  },
  watch: {
    'item.value'(value) {
      this.draftValue = value
    },
    saving(value) {
      if (!value) {
        this.draftValue = this.item.value
      }
    }
  },
  methods: {
    commitDraft() {
      const value = parseConstInput(this.draftValue)
      if (value === null) {
        this.draftValue = this.item.value
        return
      }
      if (value === Number(this.item.value)) return
      this.$emit('on-update', {item: this.item, value})
    },
    changeValue(minus) {
      const current = parseConstInput(this.draftValue)
      if (current === null) return
      const min = Number(this.item.min)
      const max = Number(this.item.max)
      let next = current + (minus ? -this.step : this.step)
      next = Math.min(max, Math.max(min, next))
      next = Number(next.toFixed(3))
      this.draftValue = next
      if (next === Number(this.item.value)) return
      this.$emit('on-update', {item: this.item, value: next})
    }
  }
}
</script>

<template>
  <VListItem class="mb-4">
    <template #default>
      <div class="d-flex align-center flex-wrap ga-2">
        <span class="text-headline-small font-weight-bold">{{ item.name }}</span>
        <VChip
          size="small"
          variant="tonal"
        >
          {{ typeLabel }}
        </VChip>
      </div>
      <div
        v-if="item.description"
        class="text-body-medium opacity-70"
      >
        {{ item.description }}
      </div>
      <div class="mt-2 d-flex align-center flex-wrap">
        <template v-if="isBool">
          <VSwitch
            :model-value="!!item.value"
            :disabled="saving"
            color="primary"
            hide-details
            @update:model-value="$emit('on-update', {item, value: $event})"
          />
          <span class="ml-2">{{ item.value ? $t('On') : $t('Off') }}</span>
        </template>
        <template v-else-if="hasRange">
          <span
            class="text-headline-small font-weight-bold mr-4"
            style="min-width: 90px"
          >
            {{ draftLabel }}
          </span>
          <VSlider
            :model-value="draftValue"
            :min="item.min"
            :max="item.max"
            :step="step"
            :disabled="saving"
            hide-details
            color="primary"
            class="flex-grow-1"
            @update:model-value="draftValue = $event"
            @end="commitDraft"
          >
            <template #prepend>
              <VBtn
                icon="mdi-minus"
                density="comfortable"
                size="small"
                :disabled="saving || draftValue <= item.min"
                @click="changeValue(true)"
              />
            </template>
            <template #append>
              <VBtn
                icon="mdi-plus"
                density="comfortable"
                size="small"
                :disabled="saving || draftValue >= item.max"
                @click="changeValue(false)"
              />
            </template>
          </VSlider>
        </template>
        <template v-else>
          <VTextField
            v-model.number="draftValue"
            type="number"
            density="compact"
            hide-details
            :disabled="saving"
            style="max-width: 160px"
            :label="$t('Value')"
            @blur="commitDraft"
            @keydown.enter="commitDraft"
          />
          <span
            v-if="item.unit"
            class="ml-2"
          >{{ item.unit }}</span>
        </template>
      </div>
    </template>
    <template #append>
      <VBtn
        density="comfortable"
        icon="mdi-restore"
        variant="plain"
        :disabled="saving || isDefault"
        :title="$t('Reset to default')"
        @click="$emit('on-reset', item)"
      />
      <VBtn
        density="comfortable"
        icon="mdi-pencil"
        color="secondary"
        variant="plain"
        @click="$emit('on-edit', item)"
      />
      <VBtn
        density="comfortable"
        icon="mdi-trash-can"
        variant="plain"
        color="error"
        @click="$emit('on-delete', item)"
      />
    </template>
  </VListItem>
</template>

<style scoped lang="scss">

</style>
