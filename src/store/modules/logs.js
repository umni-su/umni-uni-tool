import {API, secureApiRequest} from '@/helpers/api.js';


const logsModule = {
  namespaced: true,
  state: () => ({
    logs: []
  }),
  getters: {
    getLogs(state){
      return state.logs
    }
  },
  mutations: {
    setLogs(state, logs){
      state.logs = logs;
    },
    resetLogs(state){
      state.logs = [];
    }
  },
  actions: {
    async getLogs({commit, rootState},{lines=50,level='I'}){
      const device = rootState.activeDevice
      if (!device?.ip) return null

      const epoch = rootState.deviceEpoch
      const guard = () => rootState.deviceEpoch === epoch

      try {
        const data = await secureApiRequest('GET',`http://${device.ip}${API}log?lines=${lines}&level=${level}`, null, commit, undefined, false, guard)

        if (!guard()) return null
        if (data.success) {
          commit('setLogs', data.data)
        }
        return data
      } catch (error) {
        if (guard()) {
          commit('setLoading', false, {root: true})
        }
        throw error
      }
    }
  },

}

export default logsModule
