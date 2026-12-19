<script>
import RelaysPanel from '@/components/chunks/RelaysPanel.vue';
import InputsPanel from '@/components/InputsPanel.vue';
import OpenollectorsPanel from '@/components/chunks/OpencollectorsPanel.vue';

export default {
  name: 'InputsOutputsPanel',
  components: {OpenollectorsPanel, InputsPanel, RelaysPanel},
  data(){
    return {
      panels: [],
      event: {
        capability: null,
        identifier: null,
        value: null,
      },
      errors: {
        outputs: null,
        inputs: null,
        opencollectors: null,
      }
    }
  },
  computed:{
    hasOutputs(){
      return this.$store.getters['hasOutputs'];
    },
    hasInputs(){
      return this.$store.getters['hasInputs'];
    },
    hasOpenCollectors(){
      return this.$store.getters['hasOpenCollectors'];
    },

  },
  watch:{
    '$store.state.refreshTick'() {
      this.getData()
    },

  },
  async created(){
    if(this.hasOutputs){
      this.panels.push('outputs')
    }
    if(this.hasInputs){
      this.panels.push('inputs')
    }
    if(this.hasOpenCollectors){
      this.panels.push('opencollectors')
    }
    await this.getData();
  },
  methods:{
    async loadConf(section){
      try {
        await this.$store.dispatch('getConf', section)
        this.errors[section] = null
      } catch (e) {
        this.errors[section] = e?.message || String(e)
        console.log(e)
      }
    },
    async getInputs(){
      await this.loadConf('inputs');
    },
    async getOutputs(){
      await this.loadConf('outputs');
    },
    async getOpenCollectors(){
      await this.loadConf('opencollectors');
    },
    async getData(){
      if(this.hasOutputs){
        await this.getOutputs();
      }
      if(this.hasInputs){
        await this.getInputs();
      }
      if(this.hasOpenCollectors){
        await this.getOpenCollectors();
      }
    }
  }
}
</script>

<template>
  <VWindowItem
    class="fill-height"
    value="dio"
  >
    <VSheet
      width="100%"
      color="transparent"
    >
      <VExpansionPanels
        v-model="panels"
        multiple
      >
        <VExpansionPanel
          v-if="hasOutputs"
          value="outputs"
        >
          <VExpansionPanelTitle>
            {{ $t('Outputs') }}
          </VExpansionPanelTitle>
          <VExpansionPanelText>
            <VAlert
              v-if="errors.outputs"
              type="warning"
              variant="tonal"
              density="compact"
              class="mb-2"
            >
              {{ errors.outputs }}
            </VAlert>
            <RelaysPanel />
          </VExpansionPanelText>
        </VExpansionPanel>
        <VExpansionPanel
          v-if="hasInputs"
          value="inputs"
        >
          <VExpansionPanelTitle>
            {{ $t('Inputs') }}
          </VExpansionPanelTitle>
          <VExpansionPanelText>
            <VAlert
              v-if="errors.inputs"
              type="warning"
              variant="tonal"
              density="compact"
              class="mb-2"
            >
              {{ errors.inputs }}
            </VAlert>
            <InputsPanel />
          </VExpansionPanelText>
        </VExpansionPanel>
        <VExpansionPanel
          v-if="hasOpenCollectors"
          value="opencollectors"
        >
          <VExpansionPanelTitle>
            {{ $t('Open collector') }}
          </VExpansionPanelTitle>
          <VExpansionPanelText>
            <VAlert
              v-if="errors.opencollectors"
              type="warning"
              variant="tonal"
              density="compact"
              class="mb-2"
            >
              {{ errors.opencollectors }}
            </VAlert>
            <OpenollectorsPanel />
          </VExpansionPanelText>
        </VExpansionPanel>
      </VExpansionPanels>
    </VSheet>
  </VWindowItem>
</template>

<style scoped lang="scss">

</style>
