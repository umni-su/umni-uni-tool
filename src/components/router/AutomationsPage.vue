<script>

import AutomationModal from '@/components/chunks/automations/AutomationModal.vue';
import AutomationListItem from '@/components/chunks/automations/AutomationListItem.vue';
import RebootConfirmation from '@/components/RebootConfirmation.vue';

export default {
  name: 'AutomationsPage',
  components: {AutomationListItem, AutomationModal, RebootConfirmation},
  data(){
    return {
      open:false,
      automationsSaving: false
    }
  },
  computed: {
    automations(){
      return this.$store.getters['getAutomations']
    },
    automationsEnabled(){
      return this.$store.getters['areAutomationsEnabled']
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
    },
    async onToggleAutomations(enabled){
      if(this.automationsSaving) return
      this.automationsSaving = true
      try {
        const res = await this.$store.dispatch('saveSetting', {
          setting: 'automations',
          values: {en: enabled}
        })
        if(!res?.success){
          this.$store.commit('error', this.$t('Save failed'))
          return
        }
        this.$store.commit('success', this.$t('Saved'))
        // systeminfo читает флаг из NVS, поэтому обновляем состояние до перезагрузки
        await this.$store.dispatch('getSystemInfo').catch(()=>{})
        if(res.data?.reboot_required){
          await this.$refs.reboot.reboot()
        }
      } finally {
        this.automationsSaving = false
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
        <div class="d-flex align-center justify-space-between ga-4 mb-4">
          <div>
            <div class="text-body-1">
              {{ $t('Local automations') }}
            </div>
            <div class="text-body-small opacity-70">
              {{ $t('When disabled, the device does not execute automation rules.') }}
            </div>
          </div>
          <VSwitch
            :model-value="automationsEnabled"
            :loading="automationsSaving"
            :disabled="automationsSaving"
            color="primary"
            hide-details
            @update:model-value="onToggleAutomations"
          />
        </div>
        <VAlert
          v-if="!automationsEnabled"
          type="warning"
          variant="tonal"
          class="mb-4"
        >
          {{ $t('Local automations are disabled. Rules are available for viewing and editing, but the device does not execute them.') }}
        </VAlert>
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
    <RebootConfirmation ref="reboot" />
  </VSheet>
</template>

<style scoped lang="scss">

</style>
