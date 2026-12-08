<script>
import ModalDialog from '@/components/chunks/ModalDialog.vue';
import ThenElseField from '@/components/chunks/automations/ThenElseField.vue';
import DebugCard from '@/components/chunks/DebugCard.vue';
import IfField from '@/components/chunks/automations/IfField.vue';

//const UM_AUTOMATIONS_MAX_ACTIONS = 5  // Максимум действий на правило
const UM_AUTOMATIONS_MAX_TERMS = 4    // Максимум условий в if.rules
//const UM_AUTOMATIONS_MAX_PEERS = 8    // Peer-ов, используемых в автоматизациях
//const UM_AUTOMATIONS_PEER_ID_MAX = 32 // Длина ID устройства

export default {
  name: 'AutomationModal',
  components: {
    IfField,
    DebugCard,
    ThenElseField,
    ModalDialog
  },
  props:{
    modelValue:{
      type:Boolean,
      required:true
    }
  },
  emits: ['update:modelValue'],
  data(){
    return {
      useHysto: false,
      saving: false,
      automation: null,
      baseAction: {
        peer: null,
        capability: null,
        subtype: null,
        action: null,
      },
      baseRule:{
        capability: null,
        subtype: null,
        op: null,
        value: null,
        hysteresis:0,
        peer: null,
      },
      open: false,
      comparisons: [
        {
          title: this.$t('More'),
          value: '>'
        },
        {
          title: this.$t('Less'),
          value: '<'
        },
        {
          title: this.$t('Equals'),
          value: '=='
        },
        {
          title: this.$t('More or equals'),
          value: '>='
        },
        {
          title: this.$t('Less or equals'),
          value: '<='
        }
      ]
    }
  },
  computed:{
    pairs(){
      return this.$store.getters['getPairs']
    },
    whenFailed(){
      return Object.values(this.automation.if).indexOf(null) > -1
    },
    thenFailed(){
      const then = this.automation.then || []
      const filtered = then.filter(item => {
        return Object.values(item).indexOf(null) > -1
      })
      return filtered?.length > 0
    },
    disabled(){
      return this.saving || !this.automation || (this.automation.then.length < 1 || this.whenFailed)
    },
    activeAutomation(){
      return this.$store.getters['getActiveAutomation'];
    },
    capabilities(){
      return this.$store.getters['getAutomationsCapabilities']
    },
    thenConditions(){
      return this.automation?.then || []
    },
    elseConditions(){
      return this.automation.else || []
    }
  },
  watch:{
    open(v){
      this.$emit('update:modelValue', v)
      this.useHysto = this.automation?.if?.hysteresis > 0 || this.automation?.if?.hysteresis < 0
    },
    modelValue(v){
      this.open = v
      if (v && !this.activeAutomation) {
        this.resetAutomation()
      }
    },
    useHysto(v){
      if(!v){
        this.automation.if.hysteresis = 0
      }
    },
    activeAutomation:{
      deep: true,
      handler(v){
        if (v) {
          this.automation = v
        }
      }
    }
  },
  async created(){
    if(this.pairs.length === 0){
      await this.$store.dispatch('trustPairsGet')
    }
    this.resetAutomation()
  },
  methods:{
    resetAutomation(){
      this.automation = JSON.parse(JSON.stringify({
        active: true,
        if: {
          type: 'any',
          rules: []
        },
        then: [{...this.baseAction}],
        else: []
      }))
    },
    show(){
      this.open = true;
    },
    hide(){
      this.open = false;
    },
    addThen(){
      if(this.thenConditions.length < 5) {
        this.automation.then.push({...{},...this.baseAction})
      }
    },
    removeThen(c,i){
      if(!this.automation.then){
        this.automation.then = []
      }
      this.automation.then = this.automation.then.filter((item, index) => {
        return i !== index
      })
    },
    addElse(){
      if(!this.automation.else){
        this.automation.else = []
      }
      if(this.elseConditions.length < 5) {
        this.automation.else.push({...{},...this.baseAction})
      }
    },
    removeElse(c,i){
      this.automation.else = this.automation.else.filter((item, index) => {
        return i !== index
      })
    },
    addNewRule(){
      if(this.automation.if.rules.length === UM_AUTOMATIONS_MAX_TERMS){
        this.$store.commit('error', this.$t('Only {num} terms allowed', {num:UM_AUTOMATIONS_MAX_TERMS}))
        return false
      }
      this.automation.if.rules.push({...{},...this.baseRule})
    },
    deleteRule(index){
      this.automation.if.rules.splice(index, 1)
    },
    async save(){
      if (this.saving) return
      this.saving = true
      let res
      try {
        if(this.automation?.id > 0){
          res = await this.$store.dispatch('updateAutomation', this.automation)
        } else {
          res = await this.$store.dispatch('addAutomation', this.automation)
        }
      } finally {
        this.saving = false
      }
      if(res?.success){
        this.open = false
        this.$store.commit('success', this.$t('Saved'))
      } else {
        this.$store.commit('error', this.$t('Save failed'))
      }
    }
  }
}
</script>

<template>
  <ModalDialog
    v-model="open"
    :title="$t('Automation')"
  >
    <VProgressLinear
      v-if="saving"
      indeterminate
      class="mb-4"
    />
    <VSheet class="text-center">
      <VSwitch
        v-model="automation.active"
        color="primary"
        :label="$t('Active')"
      />
      <VBtnToggle
        v-model="automation.if.type"
        class="mb-4"
        variant="tonal"
        divided
      >
        <VBtn
          rounded="default"
          :text="$t('Or')"
          value="any"
          prepend-icon="mdi-gate-or"
        />
        <VBtn
          rounded="default"
          value="all"
          :text="$t('And')"
          prepend-icon="mdi-gate-and"
        />
      </VBtnToggle>
    </VSheet>
    <VSheet v-if="automation.if.type">
      <VSheet
        v-if="automation.if.rules.length < 1"
        class="text-center"
      >
        <VBtn
          height="100"
          block
          variant="tonal"
          prepend-icon="mdi-plus"
          class="text-headline-medium"
          :text="$t('Add condition')"
          rounded="lg"
          @click="addNewRule"
        />
      </VSheet>
      <IfField
        v-for="(rule,i) in automation.if.rules"
        :key="i"
        v-model="automation.if.rules[i]"
        @click:add="addNewRule(i)"
        @click:delete="deleteRule(i,rule)"
      />
      <VSheet v-if="automation.if.rules.length > 0">
        <div class="text-headline-small text-secondary font-weight-bold d-flex justify-space-between">
          {{ $t('Then') }}
          <VBtn
            density="comfortable"
            icon="mdi-plus"
            rounded="pill"
            variant="elevated"
            @click="addThen"
          />
        </div>

        <ThenElseField
          v-for="(condition, i) in thenConditions"
          :key="i"
          class="my-4"
          :model-value="condition"
        >
          <template #append>
            <VBtn
              color="red"
              rounded="pill"
              size="small"
              density="comfortable"
              icon="mdi-trash-can"
              @click="removeThen(condition,i)"
            />
          </template>
        </ThenElseField>

        <VDivider class="my-4" />
        <div class="text-headline-small text-secondary font-weight-bold mt-4 d-flex justify-space-between">
          {{ $t('Else') }}
          <VBtn
            density="comfortable"
            icon="mdi-plus"
            rounded="pill"
            variant="elevated"
            @click="addElse"
          />
        </div>
        <ThenElseField
          v-for="(condition, i) in elseConditions"
          :key="i"
          class="my-4"
          :model-value="condition"
        >
          <template #append>
            <VBtn
              color="red"
              rounded="pill"
              size="small"
              density="comfortable"
              icon="mdi-trash-can"
              @click="removeElse(condition,i)"
            />
          </template>
        </ThenElseField>
      </VSheet>
    </VSheet>
    <template #actions>
      <VBtn
        :disabled="disabled"
        :loading="saving"
        :text="$t('Save')"
        prepend-icon="mdi-content-save"
        @click="save"
      />
    </template>
    <DebugCard>
      {{ automation }}
    </DebugCard>
  </ModalDialog>
</template>

<style scoped lang="scss">

</style>
