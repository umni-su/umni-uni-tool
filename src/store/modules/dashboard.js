import {API, secureApiRequest} from '@/helpers/api.js';

function dashboardUrl(device, suffix = '') {
  return `http://${device.ip}${API}dashboard${suffix}`
}

/**
 * Layout дашборда живёт на устройстве (/spiffs/dashboard.json),
 * значения виджетов приходят отдельным эндпоинтом /api/dashboard/state.
 */
const dashboardModule = {
  namespaced: true,
  state: () => ({
    pages: [],
    items: {},
    supported: true,
    loading: false
  }),
  getters: {
    getPages(state) {
      return Array.isArray(state.pages) ? state.pages : []
    },
    getItems(state) {
      return state.items
    },
    isSupported(state) {
      return state.supported
    },
    isLoading(state) {
      return state.loading
    },
    getPage: (state) => (id) => {
      return (state.pages || []).find(page => String(page.id) === String(id)) || null
    }
  },
  mutations: {
    setPages(state, pages) {
      state.pages = Array.isArray(pages) ? pages : []
    },
    setItems(state, items) {
      state.items = items && typeof items === 'object' ? items : {}
    },
    mergeItems(state, items) {
      if (!items || typeof items !== 'object') return
      const next = {...state.items}
      for (const [src, item] of Object.entries(items)) {
        if (!item || typeof item !== 'object') {
          next[src] = item
          continue
        }
        // Сервер может прислать частичный элемент (например, только ok) —
        // метаданные (kind/min/max/step/unit) сохраняем.
        next[src] = {...(next[src] || {}), ...item}
      }
      state.items = next
    },
    setSupported(state, supported) {
      state.supported = supported
    },
    setDashboardLoading(state, loading) {
      state.loading = loading
    },
    resetDashboard(state) {
      state.pages = []
      state.items = {}
      state.supported = true
      state.loading = false
    }
  },
  actions: {
    async getLayout({commit, rootState}) {
      const device = rootState.activeDevice
      if (!device?.ip) return null

      // Быстрая проверка по capabilities, если systeminfo уже загружен.
      const caps = rootState.state.info?.capabilities
      if (Array.isArray(caps) && !caps.includes('dashboard')) {
        commit('setSupported', false)
        commit('setPages', [])
        commit('setItems', {})
        return null
      }

      const epoch = rootState.deviceEpoch
      const guard = () => rootState.deviceEpoch === epoch

      try {
        const data = await secureApiRequest(
          'GET',
          dashboardUrl(device),
          null,
          commit,
          undefined,
          true,
          guard
        )

        if (!guard()) return null
        if (data?.success && Array.isArray(data.data?.pages)) {
          commit('setSupported', true)
          commit('setPages', data.data.pages)
        }
        return data
      } catch (error) {
        // Сеть/404: не сбрасываем поддержку, иначе вкладка пропадёт при
        // кратковременной ошибке. Признак неподдерживаемой прошивки —
        // отсутствие capability `dashboard` в /api/systeminfo.
        console.warn('getDashboard error:', error)
        return null
      }
    },

    async getState({commit, rootState}) {
      const device = rootState.activeDevice
      if (!device?.ip) return null

      const epoch = rootState.deviceEpoch
      const guard = () => rootState.deviceEpoch === epoch

      try {
        const data = await secureApiRequest(
          'GET',
          dashboardUrl(device, '/state'),
          null,
          null,
          undefined,
          true,
          guard
        )

        if (!guard()) return null
        if (data?.success && data.data?.items) {
          commit('setItems', data.data.items)
        }
        return data
      } catch (error) {
        if (guard()) commit('setItems', {})
        console.error('getDashboardState error:', error)
        return null
      }
    },

    async addPage({commit, dispatch, rootState}, page) {
      const device = rootState.activeDevice
      if (!device?.ip) return {success: false, error: 'No active device'}

      const epoch = rootState.deviceEpoch
      const guard = () => rootState.deviceEpoch === epoch

      try {
        const data = await secureApiRequest(
          'POST',
          dashboardUrl(device, '/pages'),
          page,
          commit,
          undefined,
          true,
          guard
        )
        if (guard() && data?.success) {
          await dispatch('getLayout')
        }
        return data
      } catch (error) {
        console.error('addDashboardPage error:', error)
        return {success: false, error: error?.message || 'Operation failed'}
      }
    },

    async savePage({commit, dispatch, rootState}, {id, page}) {
      const device = rootState.activeDevice
      if (!device?.ip || !id) return {success: false, error: 'No active device'}

      const epoch = rootState.deviceEpoch
      const guard = () => rootState.deviceEpoch === epoch

      try {
        const data = await secureApiRequest(
          'PUT',
          dashboardUrl(device, `/pages/${encodeURIComponent(id)}`),
          page,
          commit,
          undefined,
          true,
          guard
        )
        if (guard() && data?.success) {
          await dispatch('getLayout')
        }
        return data
      } catch (error) {
        console.error('saveDashboardPage error:', error)
        return {success: false, error: error?.message || 'Operation failed'}
      }
    },

    async deletePage({commit, dispatch, rootState}, id) {
      const device = rootState.activeDevice
      if (!device?.ip || !id) return {success: false, error: 'No active device'}

      const epoch = rootState.deviceEpoch
      const guard = () => rootState.deviceEpoch === epoch

      try {
        const data = await secureApiRequest(
          'DELETE',
          dashboardUrl(device, `/pages/${encodeURIComponent(id)}`),
          null,
          commit,
          undefined,
          true,
          guard
        )
        if (guard() && data?.success) {
          await dispatch('getLayout')
        }
        return data
      } catch (error) {
        console.error('deleteDashboardPage error:', error)
        return {success: false, error: error?.message || 'Operation failed'}
      }
    },

    async setOrder({commit, dispatch, rootState}, ids) {
      const device = rootState.activeDevice
      if (!device?.ip) return {success: false, error: 'No active device'}

      const epoch = rootState.deviceEpoch
      const guard = () => rootState.deviceEpoch === epoch

      try {
        const data = await secureApiRequest(
          'PUT',
          dashboardUrl(device, '/order'),
          {ids},
          commit,
          undefined,
          true,
          guard
        )
        if (guard() && data?.success) {
          await dispatch('getLayout')
        }
        return data
      } catch (error) {
        console.error('dashboardOrder error:', error)
        return {success: false, error: error?.message || 'Operation failed'}
      }
    },

    /**
     * Установить значения виджетов.
     * @param items [{src, value}]
     */
    async setValues({commit, state, rootState}, items) {
      const device = rootState.activeDevice
      if (!device?.ip || !Array.isArray(items) || items.length === 0) {
        return {success: false, error: 'Nothing to set'}
      }

      const epoch = rootState.deviceEpoch
      const guard = () => rootState.deviceEpoch === epoch

      try {
        const data = await secureApiRequest(
          'POST',
          dashboardUrl(device, '/set'),
          {items},
          null,
          undefined,
          true,
          guard
        )
        if (guard() && data?.success && data.data?.items) {
          // Старые прошивки отвечают только {ok:true}; подставляем запрошенное
          // значение, чтобы карточка не теряла value до следующего поллинга.
          const requested = new Map(items.map(item => [item.src, item.value]))
          const updates = {}
          for (const [src, item] of Object.entries(data.data.items)) {
            const merged = {...(state.items[src] || {}), ...(item || {})}
            if (item?.ok && !Object.prototype.hasOwnProperty.call(item, 'value')) {
              const value = requested.get(src)
              merged.value = merged.kind === 'bool' ? !!value : value
            }
            updates[src] = merged
          }
          commit('mergeItems', updates)
        }
        return data
      } catch (error) {
        console.error('dashboardSetValues error:', error)
        return {success: false, error: error?.message || 'Operation failed'}
      }
    },

    async reset({commit, rootState}) {
      const device = rootState.activeDevice
      if (!device?.ip) return {success: false, error: 'No active device'}

      const epoch = rootState.deviceEpoch
      const guard = () => rootState.deviceEpoch === epoch

      try {
        const data = await secureApiRequest(
          'POST',
          dashboardUrl(device, '/reset'),
          {},
          commit,
          undefined,
          true,
          guard
        )
        if (guard() && data?.success) {
          commit('setPages', [])
          commit('setItems', {})
        }
        return data
      } catch (error) {
        console.error('dashboardReset error:', error)
        return {success: false, error: error?.message || 'Operation failed'}
      }
    }
  }
}

export default dashboardModule
