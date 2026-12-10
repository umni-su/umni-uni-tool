<script>
import DashboardCard from '@/components/chunks/dashboard/DashboardCard.vue'
import DashboardCardEditor from '@/components/chunks/dashboard/DashboardCardEditor.vue'
import ConfirmationDialog from '@/components/chunks/ConfirmationDialog.vue'
import {
  DASHBOARD_CARDS_MAX,
  DASHBOARD_PAGES_MAX,
  DASHBOARD_TITLE_MAX_BYTES,
  isValidIcon,
  layoutOf,
  srcRef,
  utf8Length
} from '@/helpers/dashboard.js'

export default {
  name: 'DashboardPage',
  components: {ConfirmationDialog, DashboardCardEditor, DashboardCard},
  data() {
    return {
      handler: null,
      editing: false,
      saving: false,
      dirty: false,
      editorOpen: false,
      editorIndex: null,
      editorCard: null,
      resetting: false,
      draft: {
        title: '',
        icon: '',
        cards: []
      }
    }
  },
  computed: {
    pageId() {
      return String(this.$route.params.pageId)
    },
    pages() {
      return this.$store.getters['dashboard/getPages']
    },
    supported() {
      const caps = this.$store.state.state.info?.capabilities
      if (Array.isArray(caps)) return caps.includes('dashboard')
      return this.$store.getters['dashboard/isSupported']
    },
    page() {
      return this.pages.find(item => String(item.id) === this.pageId) || null
    },
    isNew() {
      return !this.page
    },
    interval() {
      return this.$store.getters['getRefreshInterval']
    },
    items() {
      return this.$store.getters['dashboard/getItems']
    },
    hasOpenTherm() {
      return this.$store.getters.hasOpenTherm
    },
    consts() {
      return this.$store.getters['consts/getConsts']
    },
    constsByName() {
      return this.consts.reduce((acc, item) => {
        acc[item.name] = item
        return acc
      }, {})
    },
    cards() {
      return this.editing ? this.draft.cards : (this.page?.cards || [])
    },
    pageTitle() {
      return this.editing ? this.draft.title : (this.page?.title || '')
    },
    canAddCard() {
      return this.cards.length < DASHBOARD_CARDS_MAX
    },
    titleError() {
      return utf8Length(this.draft.title) > DASHBOARD_TITLE_MAX_BYTES
        ? this.$t('Title too long')
        : ''
    },
    pageIconError() {
      return this.draft.icon && !isValidIcon(this.draft.icon)
        ? this.$t('Invalid icon name')
        : ''
    },
    canSave() {
      return this.dirty && !this.titleError && !this.pageIconError
    }
  },
  watch: {
    '$store.state.refreshTick'() {
      this.getState()
    },
    interval() {
      this.restartPolling()
    },
    '$route.params.pageId'() {
      this.editing = false
      this.getState()
    },
    pages() {
      this.ensureRoute()
    },
    supported() {
      this.ensureRoute()
    }
  },
  async mounted() {
    if (!this.pages.length) {
      await this.$store.dispatch('dashboard/getLayout')
    }
    if (!this.consts.length) {
      await this.$store.dispatch('consts/getConsts')
    }
    this.ensureRoute()
    await this.getState()
    this.restartPolling()
  },
  unmounted() {
    clearInterval(this.handler)
  },
  methods: {
    layoutOf,
    ensureRoute() {
      if (!this.supported) {
        if (this.$route.name === 'dashboard_page') {
          this.$router.replace({name: 'home_panel'})
        }
        return
      }

      if (this.page) return

      const target = this.pages[0]
      const nextId = target ? String(target.id) : 'new'
      if (this.pageId !== nextId) {
        this.$router.replace({name: 'dashboard_page', params: {pageId: nextId}})
      }
    },
    async getState() {
      if (this.isNew) return
      await this.$store.dispatch('dashboard/getState')
    },
    restartPolling() {
      clearInterval(this.handler)
      this.handler = setInterval(() => this.getState(), this.interval)
    },
    metaFor(card) {
      if (!card?.src?.startsWith('const:')) return null
      return this.constsByName[srcRef(card.src)] || null
    },
    stateFor(card) {
      const cached = this.items[card?.src]
      if (cached) return cached

      // Новая карточка ещё не попала в /state (он резолвит сохранённый layout).
      // Для const берём метаданные из уже загруженного списка констант.
      if (!card?.src?.startsWith('const:')) return null
      const item = this.constsByName[srcRef(card.src)]
      if (!item) return null
      return {
        ok: true,
        kind: item.type === 'bool' ? 'bool' : 'number',
        value: item.value,
        min: item.min,
        max: item.max,
        step: item.step,
        unit: item.unit,
        ro: false
      }
    },
    async setValue(card, value) {
      const res = await this.$store.dispatch('dashboard/setValues', [{src: card.src, value}])
      if (!res?.success) {
        this.$store.commit('error', res?.error || this.$t('Operation failed'))
        return
      }
      const item = res.data?.items?.[card.src]
      if (item && item.ok === false) {
        this.$store.commit('error', this.$t('Widget update failed'))
      }
    },
    async setSrcValue({src, value}) {
      const res = await this.$store.dispatch('dashboard/setValues', [{src, value}])
      if (!res?.success) {
        this.$store.commit('error', res?.error || this.$t('Operation failed'))
        return
      }
      const item = res.data?.items?.[src]
      if (item && item.ok === false) {
        this.$store.commit('error', this.$t('Widget update failed'))
        return
      }
      // Группа ot:panel в ответе set не приходит — обновляем её отдельно.
      await this.getState()
    },
    resetReasonText(reason) {
      const messages = {
        no_fault: this.$t('No active boiler fault'),
        remote_reset_disabled: this.$t('Remote reset is disabled by the boiler'),
        failed: this.$t('Boiler did not confirm reset'),
        none: this.$t('Reset was not sent')
      }
      return messages[reason] || this.$t('Operation failed')
    },
    async resetBoilerError() {
      if (this.resetting) return
      this.resetting = true
      let res
      try {
        res = await this.$store.dispatch('resetBoilerErrors')
      } finally {
        this.resetting = false
      }

      if (!res?.success) {
        this.$store.commit('error', res?.error || this.$t('Operation failed'))
        return
      }

      const reason = res.data?.reason
      if (reason === 'ok') {
        this.$store.commit('success', this.$t('Boiler error reset'))
      } else if (reason === 'no_fault') {
        this.$store.commit('info', this.$t('No active boiler fault'))
      } else {
        this.$store.commit('error', this.resetReasonText(reason))
      }
      await this.getState()
    },
    startEdit() {
      this.draft = {
        title: this.page?.title || '',
        icon: this.page?.icon || '',
        cards: (this.page?.cards || []).map(card => ({...card}))
      }
      this.dirty = false
      this.editing = true
    },
    cancelEdit() {
      this.editing = false
      this.draft = {title: '', icon: '', cards: []}
    },
    openAddCard() {
      if (!this.canAddCard) {
        this.$store.commit('error', this.$t('Card limit reached', {num: DASHBOARD_CARDS_MAX}))
        return
      }
      this.editorIndex = null
      this.editorCard = null
      this.editorOpen = true
    },
    openEditCard(index) {
      this.editorIndex = index
      this.editorCard = {...this.cards[index]}
      this.editorOpen = true
    },
    applyCard(card) {
      if (this.editorIndex === null) {
        this.draft.cards.push(card)
      } else {
        this.draft.cards.splice(this.editorIndex, 1, card)
      }
      this.editorOpen = false
      this.dirty = true
    },
    removeCard(index) {
      this.draft.cards.splice(index, 1)
      this.dirty = true
    },
    moveCard(index, delta) {
      const target = index + delta
      if (target < 0 || target >= this.draft.cards.length) return
      const [card] = this.draft.cards.splice(index, 1)
      this.draft.cards.splice(target, 0, card)
      this.dirty = true
    },
    async savePage() {
      if (!this.page || this.saving || !this.canSave) return
      this.saving = true
      let res
      try {
        res = await this.$store.dispatch('dashboard/savePage', {
          id: this.page.id,
          page: {
            title: this.draft.title,
            icon: this.draft.icon,
            cards: this.draft.cards
          }
        })
      } finally {
        this.saving = false
      }

      if (res?.success) {
        this.editing = false
        await this.getState()
        this.$store.commit('success', this.$t('Saved'))
      } else {
        this.$store.commit('error', this.apiError(res))
      }
    },
    async createPage() {
      if (this.saving) return
      this.saving = true
      let res
      try {
        res = await this.$store.dispatch('dashboard/addPage', {title: '', icon: '', cards: []})
      } finally {
        this.saving = false
      }

      if (res?.success) {
        const id = String(res.data?.id)
        if (this.$route.params.pageId !== id) {
          await this.$router.replace({name: 'dashboard_page', params: {pageId: id}})
        }
        this.startEdit()
      } else {
        this.$store.commit('error', this.apiError(res))
      }
    },
    async deletePage() {
      if (!this.page || this.saving) return
      try {
        await this.$refs.confirm.show({
          title: this.$t('Delete page?'),
          message: this.$t('Page {title} will be deleted', {title: this.page.title || this.pageId}),
          okText: this.$t('Delete'),
          okColor: 'error',
          okIcon: 'mdi-trash-can',
          cancelText: this.$t('Cancel')
        })
      } catch {
        return
      }

      this.saving = true
      let res
      try {
        res = await this.$store.dispatch('dashboard/deletePage', this.page.id)
      } finally {
        this.saving = false
      }

      if (res?.success) {
        this.editing = false
        this.$store.commit('success', this.$t('Deleted'))
        const nextId = this.pages[0] ? String(this.pages[0].id) : 'new'
        if (this.$route.params.pageId !== nextId) {
          this.$router.replace({name: 'dashboard_page', params: {pageId: nextId}})
        }
      } else {
        this.$store.commit('error', this.apiError(res))
      }
    },
    apiError(res) {
      const error = res?.error
      if (error === 'Invalid arguments') return this.$t('Dashboard invalid data')
      if (error === 'Out of memory') return this.$t('Dashboard limit reached', {num: DASHBOARD_PAGES_MAX})
      return error || this.$t('Operation failed')
    }
  }
}
</script>

<template>
  <VWindowItem
    :value="`dashboard-${pageId}`"
  >
    <VSheet
      color="transparent"
      class="fill-height"
    >
      <VAlert
        v-if="!supported"
        type="warning"
        variant="tonal"
        class="mb-4"
        :text="$t('Dashboard not supported')"
      />

      <VCard
        v-else-if="isNew"
        variant="tonal"
        class="text-center py-10"
      >
        <VIcon
          icon="mdi-view-dashboard-outline"
          size="56"
          class="opacity-50 mb-4"
        />
        <div class="text-title-large font-weight-bold mb-2">
          {{ $t('Dashboard is empty') }}
        </div>
        <div class="text-body-medium opacity-70 mb-6">
          {{ $t('Create the first page to add setpoints and switches') }}
        </div>
        <VBtn
          color="primary"
          variant="elevated"
          prepend-icon="mdi-plus"
          :text="$t('Create page')"
          :loading="saving"
          @click="createPage"
        />
      </VCard>

      <template v-else>
        <div class="d-flex align-center flex-wrap ga-3 mb-4">
          <VIcon
            v-if="page.icon"
            :icon="`mdi-${page.icon}`"
            size="24"
          />
          <div class="text-title-large font-weight-bold">
            {{ pageTitle || $t('My dashboard') }}
          </div>
          <VSpacer />

          <template v-if="editing">
            <VBtn
              variant="text"
              :text="$t('Delete page')"
              color="error"
              prepend-icon="mdi-trash-can"
              @click="deletePage"
            />
            <VBtn
              variant="text"
              :text="$t('Cancel')"
              @click="cancelEdit"
            />
            <VBtn
              color="primary"
              variant="elevated"
              prepend-icon="mdi-content-save"
              :text="$t('Save')"
              :loading="saving"
              :disabled="!canSave"
              @click="savePage"
            />
          </template>
          <VBtn
            v-else
            color="primary"
            variant="tonal"
            prepend-icon="mdi-pencil"
            :text="$t('Edit')"
            @click="startEdit"
          />
        </div>

        <VCard
          v-if="editing"
          variant="tonal"
          class="mb-4"
        >
          <VCardText class="d-flex flex-wrap ga-4">
            <VContainer fluid>
              <VRow>
                <VCol>
                  <VTextField
                    v-model="draft.title"
                    :label="$t('Title')"
                    :error-messages="titleError"
                    density="compact"
                    hide-details="auto"
                    persistent-hint
                    @update:model-value="dirty = true"
                  />
                </VCol>
                <VCol>
                  <VTextField
                    v-model="draft.icon"
                    :label="$t('Icon')"
                    :error-messages="pageIconError"
                    :hint="$t('MDI icon name without mdi- prefix')"
                    persistent-hint
                    density="compact"
                    hide-details="auto"
                    style="max-width: 320px"
                    @update:model-value="dirty = true"
                  />
                </VCol>
              </VRow>
            </VContainer>
          </VCardText>
        </VCard>

        <div
          v-if="!cards.length"
          class="text-body-large opacity-70 mb-4"
        >
          {{ $t('No widgets yet') }}
        </div>

        <VRow>
          <VCol
            v-for="(card, index) in cards"
            :key="index"
            :cols="layoutOf(card).cols"
            :md="layoutOf(card).md"
          >
            <DashboardCard
              :card="card"
              :state="stateFor(card)"
              :meta="metaFor(card)"
              :editing="editing"
              :resetting="resetting"
              :first="index === 0"
              :last="index === cards.length - 1"
              @set="setValue(card, $event)"
              @set-src="setSrcValue"
              @reset="resetBoilerError"
              @edit="openEditCard(index)"
              @remove="removeCard(index)"
              @move-up="moveCard(index, -1)"
              @move-down="moveCard(index, 1)"
            />
          </VCol>

          <VCol
            v-if="editing"
            cols="12"
            md="4"
          >
            <VCard
              class="d-flex align-center justify-center dashboard-add-card"
              variant="outlined"
              height="100%"
              min-height="140"
              :disabled="!canAddCard"
              @click="openAddCard"
            >
              <div class="text-center">
                <VIcon
                  icon="mdi-plus"
                  size="36"
                  class="opacity-60"
                />
                <div class="text-body-medium opacity-70 mt-2">
                  {{ $t('Add card') }}
                </div>
              </div>
            </VCard>
          </VCol>
        </VRow>
      </template>

      <DashboardCardEditor
        v-model="editorOpen"
        :card="editorCard"
        :consts="consts"
        :opentherm="hasOpenTherm"
        @save="applyCard"
      />

      <ConfirmationDialog ref="confirm" />
    </VSheet>
  </VWindowItem>
</template>

<style scoped>
.dashboard-add-card {
  border: 2px dashed rgba(var(--v-border-color), var(--v-border-opacity));
  border-radius: 12px;
  cursor: pointer;
  transition: border-color 0.2s ease;
}

.dashboard-add-card:hover {
  border-color: rgb(var(--v-theme-primary));
}
</style>
