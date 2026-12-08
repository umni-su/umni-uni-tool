<script>
import TrustPeerSelect from '@/components/chunks/TrustPeerSelect.vue';

export default {
  name: 'IfField',
  components: {TrustPeerSelect},
  props: {
    modelValue: {
      type: Object,
      required: true
    }
  },
  emits: ['click:delete', 'click:add', 'update:modelValue'],
  data() {
    return {
      MIN_HYSTO: -10,
      MAX_HYSTO: 10,
      STEP_HYSTO: 0.1,
      comparisons: [
        { title: this.$t('More'), value: '>' },
        { title: this.$t('Less'), value: '<' },
        { title: this.$t('Equals'), value: '==' },
        { title: this.$t('More or equals'), value: '>=' },
        { title: this.$t('Less or equals'), value: '<=' }
      ]
    }
  },
  computed: {
    activeDevice() {
      return this.$store.getters['getActiveDevice']
    },
    caps() {
      return this.$store.getters['getCapabilities'].filter(cap => cap !== 'cron')
    },
    constItems() {
      return this.$store.getters['consts/getConsts'].map(item => ({
        title: `${item.name} (${item.type === 'bool' ? this.$t('Boolean') : this.$t('Number')})`,
        value: item.name
      }))
    },
    sourceConst: {
      get() { return this.modelValue.const || null },
      set(val) {
        const next = {...this.modelValue}
        if (val) {
          next.const = val
          next.peer = null
          next.capability = null
          next.subtype = null
        } else {
          delete next.const
        }
        this.$emit('update:modelValue', next)
      }
    },

    peer: {
      get() { return this.modelValue.peer },
      set(val) { this.updateField('peer', val) }
    },
    capability: {
      get() { return this.modelValue.capability },
      set(val) { this.updateField('capability', val) }
    },
    subtype: {
      get() { return this.modelValue.subtype },
      set(val) { this.updateField('subtype', val) }
    },
    op: {
      get() { return this.modelValue.op },
      set(val) { this.updateField('op', val) }
    },
    value: {
      get() { return this.modelValue.value },
      set(val) { this.updateField('value', this.normalizeValue(val)) }
    },
    hysteresis: {
      get() { return this.modelValue.hysteresis },
      set(val) { this.updateField('hysteresis', val) }
    }
  },
  methods: {
    updateField(key, val) {
      this.$emit('update:modelValue', {
        ...this.modelValue,
        [key]: val
      })
    },
    normalizeValue(val) {
      if (val === '' || val === null || val === undefined) return null
      if (typeof val === 'object') {
        val = val.value ?? val.title ?? null
        if (val === null) return null
      }
      if (typeof val === 'number') return val
      const value = String(val).trim()
      if (this.constItems.some(item => item.value === value)) return value
      const number = Number(value)
      return Number.isFinite(number) ? number : value
    },

    changeHysto(minus){
      if(minus){
        if(this.hysteresis > this.MIN_HYSTO)
          this.hysteresis = Math.round((this.hysteresis - this.STEP_HYSTO)*100) / 100
      } else {
        if(this.hysteresis < this.MAX_HYSTO)
          this.hysteresis = Math.round((this.hysteresis + this.STEP_HYSTO)*100) / 100
      }
    }
  }
}
</script>

<template>
  <VSheet
    border="md"
    class="pa-4 border-dashed position-relative mb-4"
  >
    <div class="position-absolute top-0 right-0 mt-n4 mr-n4">
      <VBtn
        rounded="pill"
        size="small"
        density="comfortable"
        icon="mdi-plus"
        class="mr-2"
        @click="$emit('click:add')"
      />
      <VBtn
        color="red"
        rounded="pill"
        size="small"
        density="comfortable"
        icon="mdi-trash-can"
        @click="$emit('click:delete')"
      />
    </div>
    <VContainer>
      <VRow>
        <VCol cols="12">
          <VSelect
            v-model="sourceConst"
            :items="constItems"
            clearable
            :label="$t('Const source')"
            :hint="$t('Const source hint')"
            persistent-hint
          />
        </VCol>
        <VCol
          v-if="!sourceConst"
          cols="12"
        >
          <TrustPeerSelect v-model="peer" />
        </VCol>
        <VCol
          v-if="!sourceConst"
          cols="12"
          sm="6"
        >
          <VSelect
            v-model="capability"
            clearable
            :label="$t('Capability')"
            :items="caps"
          />
        </VCol>
        <VCol
          v-if="!sourceConst"
          cols="12"
          sm="6"
        >
          <VTextField
            v-model="subtype"
            clearable
            :label="$t('Subtype')"
          />
        </VCol>
        <VCol
          cols="12"
          sm="6"
        >
          <VSelect
            v-model="op"
            :disabled="!capability && !sourceConst"
            clearable
            :label="$t('Comparison')"
            :items="comparisons"
          />
        </VCol>
        <VCol
          cols="12"
          sm="6"
        >
          <VCombobox
            v-model="value"
            :items="constItems"
            item-title="title"
            item-value="value"
            :return-object="false"
            autocomplete="off"
            :disabled="(!capability && !sourceConst) || !op"
            clearable
            :label="$t('Value')"
            :hint="$t('Const value hint')"
            persistent-hint
          />
        </VCol>
        <VCol
          cols="12"
        >
          <div class="text-body-small opacity-50">
            {{ $t('Hysteresis') }}: {{ hysteresis }}
          </div>
          <VSlider
            v-model.number="hysteresis"
            size="small"
            :min="MIN_HYSTO"
            :max="MAX_HYSTO"
            :step="STEP_HYSTO"
            density="compact"
            color="primary"
          >
            <template #prepend>
              <VBtn
                icon="mdi-minus"
                density="comfortable"
                size="small"
                @click="changeHysto(true)"
              />
            </template>
            <template #append>
              <VBtn
                icon="mdi-plus"
                density="comfortable"
                size="small"
                @click="changeHysto(false)"
              />
            </template>
          </VSlider>
        </VCol>
      </VRow>
    </VContainer>
  </VSheet>
</template>

<style scoped lang="scss">

</style>
