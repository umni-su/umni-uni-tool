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
    }
  },
  actions: {
    async getLogs({commit, rootState},{lines=50,level='I'}){
      try {
        const data = await secureApiRequest('GET',`http://${rootState.activeDevice.ip}${API}log?lines=${lines}&level=${level}`, null, commit)

        if (data.success) {
          commit('setLogs', data.data)
        }
        return data
      } catch (error) {
        commit('setLoading', false, {root: true})
        throw error
      }
    }
  },

}

export default logsModule
