import {API, secureApiRequest} from '@/helpers/api.js';

function constUrl(device, name = null) {
  const base = `http://${device.ip}${API}consts`
  return name ? `${base}/${encodeURIComponent(name)}` : base
}

const constsModule = {
  namespaced: true,
  state: () => ({
    items: [],
    supported: true
  }),
  getters: {
    getConsts(state) {
      return state.items
    },
    getNumberConsts(state) {
      return state.items.filter(item => item.type !== 'bool')
    },
    isConstsSupported(state) {
      return state.supported
    }
  },
  mutations: {
    setConsts(state, items) {
      state.items = Array.isArray(items) ? items : []
    },
    setConstsSupported(state, supported) {
      state.supported = supported
    },
    resetConsts(state) {
      state.items = []
      state.supported = true
    }
  },
  actions: {
    async getConsts({commit, rootState}) {
      const device = rootState.activeDevice
      if (!device?.ip) return null

      const epoch = rootState.deviceEpoch
      const guard = () => rootState.deviceEpoch === epoch

      try {
        const data = await secureApiRequest(
          'GET',
          constUrl(device),
          null,
          commit,
          undefined,
          true,
          guard
        )

        if (!guard()) return null
        commit('setConstsSupported', true)
        if (data?.success) {
          commit('setConsts', data.data)
        }
        return data
      } catch (error) {
        if (guard()) {
          commit('setConstsSupported', false)
          commit('setLoading', false, {root: true})
        }
        console.error('getConsts error:', error)
        return null
      }
    },

    async addConst({dispatch, rootState}, item) {
      const device = rootState.activeDevice
      if (!device?.ip) return {success: false, error: 'No active device'}

      const epoch = rootState.deviceEpoch
      const guard = () => rootState.deviceEpoch === epoch

      try {
        const data = await secureApiRequest(
          'POST',
          constUrl(device),
          item,
          null,
          undefined,
          true,
          guard
        )

        if (guard() && data?.success) {
          await dispatch('getConsts')
        }
        return data
      } catch (error) {
        if (error?.status === 401) throw error
        console.error('addConst error:', error)
        return {success: false, error: error?.message || 'Operation failed'}
      }
    },

    async updateConst({dispatch, rootState}, {name, changes}) {
      const device = rootState.activeDevice
      if (!device?.ip || !name) return {success: false, error: 'No active device'}

      const epoch = rootState.deviceEpoch
      const guard = () => rootState.deviceEpoch === epoch

      try {
        const data = await secureApiRequest(
          'PUT',
          constUrl(device, name),
          changes,
          null,
          undefined,
          true,
          guard
        )

        if (guard() && data?.success) {
          await dispatch('getConsts')
        }
        return data
      } catch (error) {
        if (error?.status === 401) throw error
        console.error('updateConst error:', error)
        return {success: false, error: error?.message || 'Operation failed'}
      }
    },

    async deleteConst({dispatch, rootState}, name) {
      const device = rootState.activeDevice
      if (!device?.ip || !name) return {success: false, error: 'No active device'}

      const epoch = rootState.deviceEpoch
      const guard = () => rootState.deviceEpoch === epoch

      try {
        const data = await secureApiRequest(
          'DELETE',
          constUrl(device, name),
          null,
          null,
          undefined,
          true,
          guard
        )

        if (guard() && data?.success) {
          await dispatch('getConsts')
        }
        return data
      } catch (error) {
        if (error?.status === 401) throw error
        console.error('deleteConst error:', error)
        return {success: false, error: error?.message || 'Operation failed'}
      }
    }
  }
}

export default constsModule
