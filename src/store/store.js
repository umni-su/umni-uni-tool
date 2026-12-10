import {createStore} from 'vuex'
import axios from 'axios';
import actions from './actions.js'
import state from './state.js'
import mutations from './mutations.js'
import getters from './getters.js'
import syslogModule from '@/store/modules/syslog.js';
import logsModule from '@/store/modules/logs.js';
import cronModule from '@/store/modules/cron.js';
import constsModule from '@/store/modules/consts.js';
import dashboardModule from '@/store/modules/dashboard.js';

const store = createStore({
  actions,
  mutations,
  getters,
  state,
  modules: {
    syslog:syslogModule,
    logs: logsModule,
    cron: cronModule,
    consts: constsModule,
    dashboard: dashboardModule
  }
})

axios.interceptors.response.use(
  (response) => {
    return response;
  },
  (err) => {
    if (err.status === 403) {
      // Access denied
      store.state.authenticated = false
    }
    return Promise.reject(err);
  }
);
export default store
