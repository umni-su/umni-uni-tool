<script>
export default {
  name: 'TrustPeerSelect',
  computed:{
    pairs() {
      return this.$store.getters['getPairs']
    },
    activeDevice() {
      return this.$store.getters['getActiveDevice']
    },
  },
  methods:{
    async onPeerChanged(v) {
      if (v === null) {
        this.caps = this.$store.getters['getCapabilities']
      } else {
        const target = this.pairs.find(pair => pair.id === v)
        if (!target) return

        const targetPeerPairs = await this.$store.dispatch('trustPairsGetByPeerId', target.id)
        if (targetPeerPairs?.length > 0) {
          const founded = targetPeerPairs.find(pair => `${pair.id}.local` === this.activeDevice.name)
          if (founded) {
            this.caps = founded.permissions
          }
        }
      }
    },
  }
}
</script>

<template>
  <VSelect
    clearable
    :label="$t('Device')"
    :items="pairs"
    item-title="id"
    :hide-details="false"
    @update:model-value="onPeerChanged"
  >
    <template #details>
      {{ $t('For local device - leave field empty') }}
    </template>
  </VSelect>
</template>

<style scoped lang="scss">

</style>
