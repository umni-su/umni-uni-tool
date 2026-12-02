<script>
import OutputPort from '@/components/chunks/OutputPort.vue';
import DebugCard from '@/components/chunks/DebugCard.vue';
import {payloadHostname} from '@/helpers/syslog.js';

export default {
  name: 'InputsPanel',
  components: {DebugCard, OutputPort},
  computed: {
    inputs(){
      return this.$store.getters['getInputs']
    },
    lastMessage(){
      return this.$store.getters['syslog/lastMessagePayload'];
    },
    activeDevice(){
      return this.$store.getters['getActiveDevice'];
    },
    activeDeviceHostname(){
      return this.activeDevice?.hostname?.replace(/\.local\.?$/, '')
    },
    fromThisDevice(){
      return !!this.activeDeviceHostname && payloadHostname(this.lastMessage) === this.activeDeviceHostname
    }
  },
  watch: {
    lastMessage:{
      deep: true,
      handler(v){
        if(v?.data?.capability === 'inputs' && this.fromThisDevice){
          try {
            const index = parseInt(v.data.identifier.replace('inp',''));
            const value = typeof v.data.value === 'boolean' ? v.data.value : v.data.value === 1;
            this.$store.commit('updateInputState', {index, state: value});
          } catch(err){
            console.log(err)
          }
        }
      }
    },
  }
}
</script>

<template>
  <VRow>
    <OutputPort
      v-for="port in inputs"
      :key="port"
      :port="port"
      capability="inputs"
    />
  </VRow>
  <DebugCard>
    {{ inputs }}
  </DebugCard>
</template>

<style scoped lang="scss">

</style>
