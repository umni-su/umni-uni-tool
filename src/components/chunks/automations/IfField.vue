<script>
export default {
  name: 'IfField',
  props: {
    modelValue:{
      type:Object,
      required:true
    }
  },
  emits: ['click:delete', 'click:add'],
  data(){
    return {
      peer: null,
      cap: null,
      caps: [],
      capability: null,
      op: null,
      value: null,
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
  computed: {
    activeDevice(){
      return this.$store.getters['getActiveDevice']
    },
    pairs(){
      return this.$store.getters['getPairs']
    }
  },
  watch: {
    peer:{
      deep: true,
      async handler(v){
        if(v===null){
          this.caps = this.$store.getters['getCapabilities']
        } else {
          const targetPeerPairs = await this.$store.dispatch('trustPairsGetByPeerId', v.id)
          if(targetPeerPairs?.length > 0){
            // Ищем на другом устройстве permissions для активного устройства
            const founded = targetPeerPairs.find(pair=>`${pair.id}.local` === this.activeDevice.name)
            if(founded){
              this.caps = founded.permissions
            }
          }
        }

      }
    }
  },
  created() {
    this.caps = this.$store.getters['getCapabilities']
  }
}
</script>

<template>
  <VSheet
    border="md"
    class="pa-4 border-dashed position-relative"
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
            v-model="peer"
            clearable
            :label="$t('Device')"
            :items="pairs"
            return-object
            item-title="id"
            :hide-details="false"
          >
            <template #details>
              {{ $t('For local device - leave field empty') }}
            </template>
          </VSelect>
        </VCol>
        <VCol cols="4">
          <VSelect
            v-model="cap"
            clearable
            :label="$t('Capability')"
            :items="caps"
          />
        </VCol>
        <VCol cols="4">
          <VSelect
            v-model="op"
            :disabled="!cap"
            clearable
            :label="$t('Comparison')"
            :items="comparisons"
          />
        </VCol>
        <VCol cols="4">
          <VTextField
            v-model.number="value"
            autocomplete="off"
            :disabled="!cap || !op"
            clearable
            :label="$t('Value')"
          />
        </VCol>
      </VRow>
    </VContainer>
  </VSheet>
  {{ modelValue }}
</template>

<style scoped lang="scss">

</style>
