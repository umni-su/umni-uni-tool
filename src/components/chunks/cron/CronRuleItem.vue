<script>
import { describeCron } from '@/helpers/cron.js'

export default {
  name: 'CronRuleItem',
  props: {
    rule: {
      type: Object,
      required: true
    },
    index: {
      type: Number,
      required: true
    }
  },
  emits: ['on-toggle', 'on-edit', 'on-delete'],
  computed: {
    description() {
      return describeCron(this.rule.cron, (key, params) => this.$t(key, params))
    },
    actionChips() {
      const actions = this.rule.actions || {}
      const chips = []

      for (const [key, value] of Object.entries(actions)) {
        if ((key === 'opentherm' || key === 'const') && value && typeof value === 'object') {
          for (const [subKey, subValue] of Object.entries(value)) {
            chips.push({
              key: `${key}.${subKey}`,
              text: `${subKey}: ${this.formatValue(subKey, subValue)}`
            })
          }
        } else {
          chips.push({ key, text: `${key}: ${this.formatValue(key, value)}` })
        }
      }
      return chips
    }
  },
  methods: {
    formatValue(key, value) {
      if (value === 'toggle') {
        return this.$t('Cron action toggle')
      }
      if (typeof value === 'boolean') {
        return value ? this.$t('On') : this.$t('Off')
      }
      return value
    }
  }
}
</script>

<template>
  <VListItem class="mb-4">
    <template #default>
      <div class="text-headline-small font-weight-bold">
        {{ rule.name }}
      </div>
      <div class="text-body-medium opacity-70">
        <code>{{ rule.cron }}</code>
        <span class="ml-2">{{ description.summary }}</span>
      </div>
      <div class="mt-2">
        <VChip
          v-for="chip in actionChips"
          :key="chip.key"
          rounded="pill"
          size="small"
          class="mr-1 mb-1"
          :text="chip.text"
        />
      </div>
    </template>
    <template #append>
      <VSwitch
        :model-value="rule.active"
        color="primary"
        density="compact"
        hide-details
        class="mr-2"
        @update:model-value="$emit('on-toggle', { index, active: $event })"
      />
      <VBtn
        density="comfortable"
        icon="mdi-pencil"
        color="secondary"
        variant="plain"
        @click="$emit('on-edit', index)"
      />
      <VBtn
        density="comfortable"
        icon="mdi-trash-can"
        variant="plain"
        color="error"
        @click="$emit('on-delete', index)"
      />
    </template>
  </VListItem>
</template>

<style scoped lang="scss">

</style>
