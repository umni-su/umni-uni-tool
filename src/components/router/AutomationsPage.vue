<script>

import AutomationModal from '@/components/chunks/automations/AutomationModal.vue';
import AutomationListItem from '@/components/chunks/automations/AutomationListItem.vue';

export default {
  name: 'AutomationsPage',
  components: {AutomationListItem, AutomationModal},
  data(){
    return {
      open:false
    }
  },
  computed: {
    automations(){
      return this.$store.getters['getAutomations']
    }
  },
  watch: {
    '$store.state.refreshTick'() {
      this.getAutomations()
    }
  },
  async created() {
    await Promise.all([this.getAutomations(), this.getConsts()]);
  },
  methods:{
    async getAutomations(){
      await this.$store.dispatch('getAutomations');
    },
    async getConsts(){
      await this.$store.dispatch('consts/getConsts');
    },
    onClickAutomation(a){
      this.$store.commit('setActiveAutomation',a);
      this.open = true
    },
    openCreate(){
      this.$store.commit('setActiveAutomation', null);
      this.open = true
    },
    async onToggleAutomation({automation, active}){
      const res = await this.$store.dispatch('updateAutomation', {
        ...automation,
        active
      })
      if(res?.success){
        this.$store.commit('success', this.$t('Saved'))
      } else {
        this.$store.commit('error', this.$t('Save failed'))
      }
    },
    async onDeleteAutomation(e){
      const res = await this.$store.dispatch('deleteAutomation', e.id)
      if(res?.success){
        this.$store.commit('success', this.$t('Success'))
      } else {
        this.$store.commit('error', this.$t('Delete failed'))
      }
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
          v-if="automations.length <= 20"
          density="comfortable"
          variant="elevated"
          icon="mdi-plus"
          rounded="pill"
          @click="openCreate"
        />
      </template>
      <template #title>
        {{ $t('Automations') }}
      </template>
      <VCardText>
        <VList>
          <AutomationListItem
            v-for="automation in automations"
            :key="automation.id"
            :automation="automation"
            @on-click-automation="onClickAutomation($event)"
            @on-delete-automation="onDeleteAutomation($event)"
            @on-toggle-automation="onToggleAutomation($event)"
          />
        </VList>
      </VCardText>
    </VCard>
    <AutomationModal v-model="open" />
  </VSheet>
</template>

<style scoped lang="scss">

</style>
