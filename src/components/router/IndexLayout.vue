<script>

import {DASHBOARD_PAGES_MAX} from '@/helpers/dashboard.js'

export default {
  name: 'IndexLayout',

  data() {
    return {
      tab: null,
    }
  },
  computed: {
    hasOpenTherm(){
      return this.$store.getters.hasOpenTherm
    },
    hasOutputs(){
      return this.$store.getters.hasOutputs
    },
    hasOpenCollectors(){
      return this.$store.getters.hasOpenCollectors
    },
    hasInputs(){
      return this.$store.getters.hasInputs
    },
    hasOneWire(){
      return this.$store.getters.hasOneWire
    },
    hasRf433(){
      return this.$store.getters.hasRf433
    },
    hasAi(){
      return this.$store.getters.hasAi1 || this.$store.getters.hasAi2
    },
    hasNtc(){
      return this.$store.getters.hasNtc1 || this.$store.getters.hasNtc2
    },
    dashboardSupported(){
      const caps = this.$store.state.state.info?.capabilities
      if (Array.isArray(caps)) return caps.includes('dashboard')
      return this.$store.getters['dashboard/isSupported']
    },
    dashboardPages(){
      return this.$store.getters['dashboard/getPages']
    },
    dashboardTabs(){
      if (!this.dashboardSupported || !this.$store.state.activeDevice?.ip) return []
      if (!this.dashboardPages.length) {
        return [{id: 'new', title: '', icon: 'view-dashboard-outline'}]
      }
      return this.dashboardPages
    },
    canAddDashboardPage(){
      return this.dashboardSupported &&
        !!this.$store.state.activeDevice?.ip &&
        this.dashboardPages.length > 0 &&
        this.dashboardPages.length < DASHBOARD_PAGES_MAX
    },
  },
  watch: {
    '$store.state.deviceEpoch'() {
      this.$store.dispatch('dashboard/getLayout')
    }
  },
  async created() {
    await this.$store.dispatch('dashboard/getLayout')
  },
  methods: {
    async addDashboardPage() {
      const res = await this.$store.dispatch('dashboard/addPage', {title: '', icon: '', cards: []})
      if (res?.success) {
        const id = String(res.data?.id)
        if (this.$route.params.pageId !== id) {
          this.$router.replace({name: 'dashboard_page', params: {pageId: id}})
        }
      } else {
        this.$store.commit('error', res?.error || this.$t('Operation failed'))
      }
    }
  }
}
</script>

<template>
  <VSheet
    height="100%"
    class="mx-auto"
    max-width="1200"
    color="transparent"
  >
    <div class="d-flex align-center">
      <VTabs
        v-model="tab"
        class="flex-grow-1"
        color="default"
        grow
        center-active
        align-tabs="center"
        show-arrows
      >
        <VTab
          v-for="page in dashboardTabs"
          :key="`dashboard-${page.id}`"
          :value="`dashboard-${page.id}`"
          :prepend-icon="`mdi-${page.icon || 'view-dashboard-outline'}`"
          :to="{name:'dashboard_page', params:{pageId: String(page.id)}}"
        >
          {{ page.title || $t('My dashboard') }}
        </VTab>
        <VTab
          value="home"
          prepend-icon="mdi-home"
          :to="{name:'home_panel'}"
        >
          {{ $t('Dashboard') }}
        </VTab>
        <VTab
          v-if="hasOpenTherm"
          value="opentherm"
          prepend-icon="mdi-thermostat"
          :to="{name:'climate_panel'}"
        >
          {{ $t('Climate') }}
        </VTab>
        <VTab
          v-if="hasOutputs || hasInputs || hasOpenCollectors"
          value="dio"
          prepend-icon="mdi-dip-switch"
          :to="{name:'dio_panel'}"
        >
          {{ $t('Relays and inputs') }}
        </VTab>
        <VTab
          v-if="hasAi | hasNtc"
          value="analog"
          prepend-icon="mdi-sine-wave"
          :to="{name:'analog'}"
        >
          {{ $t('Analog sensors') }}
        </VTab>
        <VTab
          v-if="hasRf433"
          value="rf"
          prepend-icon="mdi-access-point"
          :to="{name:'rf_panel'}"
        >
          {{ $t('Radio channel') }}
        </VTab>
        <VTab
          v-if="hasOneWire"
          value="1wire"
          prepend-icon="mdi-network"
          :to="{name:'one_wire_panel'}"
        >
          {{ $t('1-wire') }}
        </VTab>
      </VTabs>
      <VBtn
        v-if="canAddDashboardPage"
        icon="mdi-plus"
        variant="text"
        density="comfortable"
        class="ml-2"
        :title="$t('Create page')"
        @click="addDashboardPage"
      />
    </div>
    <VTabsWindow
      v-model="tab"
      class="full-card-window-height pt-4"
    >
      <VSheet

        width="100%"
        color="transparent"
        class="pa-2 mx-auto fill-height"
      >
        <RouterView />
      </VSheet>
    </VTabsWindow>
  </VSheet>
</template>
<style scoped lang="scss">

</style>
