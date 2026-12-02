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
    logs(){
      return this.$store.getters['logs/getLogs']
    },
    logLines(){
      return this.logs.lines ?? []
    }
  },
  watch: {
    '$store.state.refreshTick'() {
      this.getLogs()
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
      <template #subtitle>
        <VContainer
          fluid
          class="mx-n4"
        >
          <VRow>
            <VCol>
              <VBtnToggle
                v-model="level"
                variant="outlined"
                rounded="default"
                border="default"
                divided
                size="small"
                density="comfortable"
                @update:model-value="getLogs"
              >
                <VBtn
                  rounded="default"
                  value="I"
                  text="I"
                />
                <VBtn
                  rounded="default"
                  value="W"
                  text="W"
                />
                <VBtn
                  rounded="default"
                  value="E"
                  text="E"
                />
              </VBtnToggle>
            </VCol>
            <VCol>
              <VBtnToggle
                v-model="lines"
                variant="outlined"
                rounded="default"
                border="default"
                divided
                size="small"
                density="comfortable"
                @update:model-value="getLogs"
              >
                <VBtn
                  rounded="default"
                  :value="50"
                  text="50"
                />
                <VBtn
                  rounded="default"
                  :value="100"
                  text="100"
                />
                <VBtn
                  rounded="default"
                  :value="250"
                  text="250"
                />
              </VBtnToggle>
            </VCol>
          </VRow>
        </VContainer>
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
