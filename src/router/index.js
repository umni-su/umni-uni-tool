import {createRouter, createWebHashHistory} from 'vue-router'
import IndexLayout from '@/components/router/IndexLayout.vue';
import SettingsPage from '@/components/router/SettingsPage.vue';
import ClimatePanel from '@/components/router/panels/ClimatePanel.vue';
import HomePanel from '@/components/router/panels/HomePanel.vue';
import InputsOutputsPanel from '@/components/router/panels/InputsOutputsPanel.vue';
import OneWirePanel from '@/components/router/panels/OneWirePanel.vue';
import RfPanel from '@/components/router/panels/RfPanel.vue';
import AnalogSensorsPanel from '@/components/router/panels/AnalogSensorsPanel.vue';
import DevicesPage from '@/components/router/DevicesPage.vue';
import AutomationsPage from '@/components/router/AutomationsPage.vue';
import CrontabPage from '@/components/router/CrontabPage.vue';
import ConstsPage from '@/components/router/ConstsPage.vue';
import TrustDevicesPage from '@/components/router/TrustDevicesPage.vue';
import LogPage from '@/components/router/LogPage.vue';
import DashboardPage from '@/components/router/DashboardPage.vue';
import VoicePage from '@/components/router/VoicePage.vue';

const router = createRouter({
  history: createWebHashHistory(import.meta.env.BASE_URL),
  routes: [
    {
      path: '/',
      component: IndexLayout,
      children: [
        {
          path: 'home',
          name: 'home_panel',
          component: HomePanel
        }, {
          path: 'dashboard/:pageId',
          name: 'dashboard_page',
          component: DashboardPage
        }, {
          path: 'analog',
          name: 'analog',
          component: AnalogSensorsPanel
        },
        {
          path: 'climate',
          name: 'climate_panel',
          component: ClimatePanel
        },
        {
          path: 'dio',
          name: 'dio_panel',
          component: InputsOutputsPanel
        },
        {
          path: '1wire',
          name: 'one_wire_panel',
          component: OneWirePanel
        },
        {
          path: 'rf',
          name: 'rf_panel',
          component: RfPanel
        },
      ]
    },
    {
      path: '/devices',
      component: DevicesPage,
      name: 'devices'
    },
    {
      path: '/trust',
      component: TrustDevicesPage,
      name: 'trust'
    },
    {
      path: '/automations',
      name: 'automations',
      component: AutomationsPage
    },
    {
      path: '/cron',
      name: 'cron',
      component: CrontabPage
    },
    {
      path: '/consts',
      name: 'consts',
      component: ConstsPage
    },
    {
      path: '/settings',
      name: 'settings',
      component: SettingsPage
    },
    {
      path: '/logs',
      name: 'logs',
      component: LogPage
    },
    {
      path: '/voice',
      name: 'voice',
      component: VoicePage
    },

  ],
})

export default router
