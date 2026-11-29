<script>
import TrustPeerSelect from '@/components/chunks/TrustPeerSelect.vue';

export default {
  name: 'ThenElseField',
  components: {TrustPeerSelect},
  props:{
    modelValue:{
      type:Object,
      default: null
    }
  },
  emits: ['update:model-value'],
  data(){
    return {
      actions:[
        {
          value: 0,
          title: this.$t('Off')
        },
        {
          value: 1,
          title: this.$t('On')
        }
      ],
      value: null,
      defaultModel:{
        peer:null,
        capability: null,
        subtype: null,
        action: null
      }
    }
  },
  computed:{
    capabilities(){
      return this.$store.getters['getAutomationsSwitchCapabilities']
    },
  },
  watch:{
    value:{
      deep: true,
      handler(v){
        this.$emit('update:model-value',v)
      }
    }
  },
  created(){
    this.value = this.modelValue
    if(this.modelValue === null){
      this.value = this.defaultModel
    }
  }
}
</script>

<template>
  <VSheet
    class="d-flex flex-wrap align-right border-dashed position-relative mb-4"
    border="md"
  >
    <VSheet
      width="90%"
      class="position-relative"
    >
      <VContainer fluid>
        <VRow>
          <VCol cols="12">
            <TrustPeerSelect v-model="value.peer" />
          </VCol>
          <VCol
            sm="4"
            cols="12"
          >
            <VSelect
              v-model="value.capability"
              clearable
              :items="capabilities"
              :label="$t('Capability')"
            />
          </VCol>
          <VCol
            sm="4"
            cols="12"
          >
            <VTextField
              v-model="value.subtype"
              :disabled="!value.capability"
              clearable
              class="mb-4"
              :label="$t('Identifier or trigger')"
            />
          </VCol>
          <VCol
            sm="4"
            cols="12"
          >
            <VSelect
              v-model.number="value.action"
              :disabled="!value.capability"
              :label="$t('Value')"
              clearable
              :items="actions"
            />
          </VCol>
        </VRow>
      </VContainer>
    </VSheet>
    <div
      v-if="$slots.append"
      class="position-absolute top-0 right-0 mt-n4 mr-n4"
      width="10%"
    >
      <slot name="append" />
    </div>
  </VSheet>
</template>

<style scoped lang="scss">

</style>
