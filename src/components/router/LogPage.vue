<script>
import LogItem from '@/components/chunks/logs/LogItem.vue';

export default {
  name: 'LogPage',
  components: {LogItem},
  data(){
    return {
      lines:100,
      level:'I'
    }
  },
  computed:{
    activeDevice(){
      return this.$store.getters['getActiveDevice']
    },
    logs(){
      return this.$store.getters['logs/getLogs']
    },
    logLines(){
      return this.logs.lines ?? []
    }
  },
  watch:{
    async activeDevice(){
      await this.getLogs()
    }
  },
  async mounted(){
    await this.getLogs()
  },
  methods: {
    async getLogs(){
      await this.$store.dispatch('logs/getLogs',{
        lines:this.lines,
        level:this.level
      })
    }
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
      <template #append>
        <VBtn
          variant="plain"
          color="default"
          density="comfortable"
          icon="mdi-reload"
          @click="getLogs"
        />
      </template>
      <template #title>
        {{ $t('Logs') }}
      </template>
      <template #text>
        <VSheet color="default">
          <LogItem
            v-for="log in logLines"
            :key="log"
            :log="log"
          />
        </VSheet>
      </template>
    </VCard>
  </VSheet>
</template>

<style scoped lang="scss">

</style>
