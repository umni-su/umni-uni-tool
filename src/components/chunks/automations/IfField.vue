<script>
export default {
  name: "IfField",
  props: {
    modelValue:{
      type:Object,
      required:true
    }
  },
  data(){
    return {
      peer: null,
      caps: [],
      capability: null,
      op: null,
      value: null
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
        console.log(v)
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
  }
}
</script>

<template>
  <VSheet>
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
    <VSelect
      class="mt-4"
      :label="$t('Capability')"
      :items="caps"
    />
  </VSheet>
  {{ modelValue }}
</template>

<style scoped lang="scss">

</style>
