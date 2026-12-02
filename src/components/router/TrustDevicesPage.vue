<script>
import TrustDeviceItem from '@/components/chunks/trust/TrustDeviceItem.vue';

export default {
  name: 'TrustDevicesPage',
  components: {TrustDeviceItem},
  computed: {
    pairs(){
      return this.$store.getters['getPairs']
    }
  },
  watch: {
    '$store.state.refreshTick'() {
      this.$store.dispatch('trustPairsGet')
    }
  },
  async mounted() {
    await this.getTrustDevices()
  },
  methods:{
    async getTrustDevices(){
      await this.$store.dispatch('trustPairsGet')
    },

  }
}
</script>

<template>
  <VSheet
    class="pa-4 mx-auto"
    color="transparent"
    max-width="1200"
  >
    <VCard>
      <VCardTitle>{{ $t('Trust devices') }}</VCardTitle>
      <VCardText>
        <VList>
          <TrustDeviceItem
            v-for="pair in pairs"
            :key="pair.id"
            :device="pair"
          />
        </VList>
      </VCardText>
    </VCard>
  </VSheet>
</template>

<style scoped lang="scss">

</style>
