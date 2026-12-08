<script>
import ConstItem from '@/components/chunks/consts/ConstItem.vue'
import ConstModal from '@/components/chunks/consts/ConstModal.vue'
import ConfirmationDialog from '@/components/chunks/ConfirmationDialog.vue'
import {CONSTS_MAX} from '@/helpers/consts.js'

export default {
  name: 'ConstsPage',
  components: {
    ConfirmationDialog,
    ConstModal,
    ConstItem
  },
  data() {
    return {
      CONSTS_MAX,
      open: false,
      editItem: null,
      saving: false
    }
  },
  computed: {
    items() {
      return this.$store.getters['consts/getConsts']
    },
    supported() {
      return this.$store.getters['consts/isConstsSupported']
    }
  },
  watch: {
    '$store.state.refreshTick'() {
      if (!this.open) {
        this.getConsts()
      }
    }
  },
  async created() {
    await this.getConsts()
  },
  methods: {
    async getConsts() {
      await this.$store.dispatch('consts/getConsts')
    },
    createConst() {
      if (this.items.length >= CONSTS_MAX) {
        this.$store.commit('error', this.$t('Consts limit reached', {num: CONSTS_MAX}))
        return
      }
      this.editItem = null
      this.open = true
    },
    editConst(item) {
      this.editItem = item
      this.open = true
    },
    async saveConst({item, payload}) {
      if (this.saving) return
      this.saving = true
      let res
      try {
        res = item
          ? await this.$store.dispatch('consts/updateConst', {name: item.name, changes: payload})
          : await this.$store.dispatch('consts/addConst', payload)
      } finally {
        this.saving = false
      }
      if (res?.success) {
        this.open = false
        this.$store.commit('success', this.$t('Saved'))
      } else {
        this.$store.commit('error', this.apiError(res))
      }
    },
    async updateValue({item, value}) {
      if (this.saving) return
      this.saving = true
      let res
      try {
        res = await this.$store.dispatch('consts/updateConst', {
          name: item.name,
          changes: {value}
        })
      } finally {
        this.saving = false
      }
      if (res?.success) {
        this.$store.commit('success', this.$t('Saved'))
      } else {
        this.$store.commit('error', this.apiError(res))
      }
    },
    async resetConst(item) {
      if (this.saving) return
      this.saving = true
      let res
      try {
        res = await this.$store.dispatch('consts/updateConst', {
          name: item.name,
          changes: {value: item.default}
        })
      } finally {
        this.saving = false
      }
      if (res?.success) {
        this.$store.commit('success', this.$t('Saved'))
      } else {
        this.$store.commit('error', this.apiError(res))
      }
    },
    async deleteConst(item) {
      if (this.saving) return
      try {
        await this.$refs.confirm.show({
          title: this.$t('Const delete?'),
          message: this.$t('Const delete message', {name: item.name}),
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
        res = await this.$store.dispatch('consts/deleteConst', item.name)
      } finally {
        this.saving = false
      }
      if (res?.success) {
        this.$store.commit('success', this.$t('Deleted'))
      } else {
        this.$store.commit('error', this.apiError(res))
      }
    },
    apiError(res) {
      const error = res?.error
      if (error === 'Invalid state') return this.$t('Const in use')
      if (error === 'Invalid arguments') return this.$t('Const invalid data')
      if (error === 'Out of memory') return this.$t('Consts limit reached', {num: CONSTS_MAX})
      return error || this.$t('Operation failed')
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
    <VAlert
      v-if="!supported"
      type="warning"
      variant="tonal"
      class="mb-4"
      :text="$t('Consts not supported')"
    />
    <VCard>
      <template #append>
        <VBtn
          v-if="items.length < CONSTS_MAX"
          density="comfortable"
          variant="elevated"
          icon="mdi-plus"
          rounded="pill"
          :disabled="!supported || saving"
          @click="createConst"
        />
      </template>
      <template #title>
        {{ $t('Constants') }}
      </template>
      <VCardText>
        <div class="text-body-medium opacity-70 mb-4">
          {{ $t('Consts hint') }}
        </div>
        <div
          v-if="items.length"
          class="text-body-small opacity-50 mb-4"
        >
          {{ $t('Consts count', {count: items.length, max: CONSTS_MAX}) }}
        </div>
        <VEmptyState
          v-if="items.length === 0"
        >
          <template #text>
            {{ $t('Consts empty') }}
          </template>
        </VEmptyState>
        <VList v-else>
          <ConstItem
            v-for="item in items"
            :key="item.name"
            :item="item"
            :saving="saving"
            @on-update="updateValue"
            @on-reset="resetConst"
            @on-edit="editConst"
            @on-delete="deleteConst"
          />
        </VList>
      </VCardText>
    </VCard>
    <ConstModal
      v-model="open"
      :item="editItem"
      :saving="saving"
      @save="saveConst"
    />
    <ConfirmationDialog ref="confirm" />
  </VSheet>
</template>

<style scoped lang="scss">

</style>
