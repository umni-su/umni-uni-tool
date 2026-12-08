<script>
export default {
  name: 'AutomationListItem',
  props: {
    automation: {
      type: Object,
      required: true
    }
  },
  emits: ['on-click-automation', 'on-delete-automation', 'on-toggle-automation'],
  computed: {
    automationIf(){
      return this.automation?.if
    },
    automationOp(){
      return this.automationIf?.op
    },
    automationValue(){
      return this.automationIf?.value
    },
    automationCapability(){
      return this.automationIf?.capability
    },
    automationSubtype(){
      return this.automationIf?.subtype || ''
    },
    typeStr(){
      if(!this.automation.if?.type){
        return null
      } else {
        if(this.automation.if.type === 'any'){
          return this.$t('Or')
        } else if(this.automation.if.type === 'all'){
          return this.$t('And')
        }
      }
      return null
    },
  },
  methods: {
    ruleSummary(rule) {
      const source = rule.const
        ? `${this.$t('Const source')}: ${rule.const}`
        : [rule.capability, rule.subtype].filter(Boolean).join(' / ')
      const value = typeof rule.value === 'string' ? `«${rule.value}»` : rule.value
      return `${source} ${rule.op} ${value}+${rule.hysteresis ?? 0.0}`
    }
  }
}
</script>

<template>
  <VListItem
    v-if="automation"
    class="mb-4"
  >
    <template
      v-if="typeStr !== null"
      #default
    >
      <div class="text-headline-medium font-weight-bold">
        #{{ automation.id }}
        <div class="text-body-medium font-weight-bold d-inline-block text-uppercase opacity-70">
          / {{ typeStr }} /
        </div>
      </div>
      <div class="text-body-small opacity-70">
        {{ $t('When triggers') }}:
        <div class="d-inline-block text-body-small ml-2">
          <VChip
            v-for="(cap, index) in automation.if.rules"
            :key="index"
            rounded="pill"
            size="small"
            :text="ruleSummary(cap)"
          />
        </div>
      </div>
    </template>
    <template
      v-else
      #default
    >
      {{ $t('Automation format not supported') }}
    </template>
    <template #prepend />
    <template #append>
      <VSwitch
        :model-value="automation.active"
        color="primary"
        density="compact"
        hide-details
        class="mr-2"
        @update:model-value="$emit('on-toggle-automation', { automation, active: $event })"
      />
      <VBtn
        density="comfortable"
        icon="mdi-pencil"
        color="secondary"
        variant="plain"
        @click="$emit('on-click-automation', automation)"
      />
      <VBtn
        density="comfortable"
        icon="mdi-trash-can"
        variant="plain"
        color="error"
        @click="$emit('on-delete-automation', automation)"
      />
    </template>
  </VListItem>
</template>

<style scoped lang="scss">

</style>
