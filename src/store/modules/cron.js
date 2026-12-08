import {API, secureApiRequest} from '@/helpers/api.js';

const cronModule = {
  namespaced: true,
  state: () => ({
    rules: [],
    supported: true
  }),
  getters: {
    getCron(state) {
      return state.rules
    },
    isCronSupported(state) {
      return state.supported
    }
  },
  mutations: {
    setCron(state, rules) {
      state.rules = Array.isArray(rules) ? rules : []
    },
    setCronSupported(state, supported) {
      state.supported = supported
    },
    resetCron(state) {
      state.rules = []
      state.supported = true
    }
  },
  actions: {
    async getCron({commit, rootState}) {
      const device = rootState.activeDevice
      if (!device?.ip) return null

      const epoch = rootState.deviceEpoch
      const guard = () => rootState.deviceEpoch === epoch

      try {
        const data = await secureApiRequest(
          'GET',
          `http://${device.ip}${API}cron`,
          null,
          commit,
          undefined,
          true,
          guard
        )

        if (!guard()) return null
        commit('setCronSupported', true)
        if (data?.success) {
          commit('setCron', data.data)
        }
        return data
      } catch (error) {
        if (guard()) {
          commit('setCronSupported', false)
          commit('setLoading', false, {root: true})
        }
        console.error('getCron error:', error)
        return null
      }
    },

    async saveCron({commit, dispatch, rootState}, rules) {
      const device = rootState.activeDevice
      if (!device?.ip) return {success: false, error: 'No active device'}

      const epoch = rootState.deviceEpoch
      const guard = () => rootState.deviceEpoch === epoch

      try {
        const data = await secureApiRequest(
          'PUT',
          `http://${device.ip}${API}cron`,
          rules,
          commit,
          undefined,
          false,
          guard
        )

        if (guard() && data?.success) {
          await dispatch('getCron')
        }
        return data
      } catch (error) {
        if (error?.status === 401) throw error
        console.error('saveCron error:', error)
        return {success: false, error: error?.message || 'Operation failed'}
      }
    }
  }
}

export default cronModule
