<script>
import CronRuleItem from '@/components/chunks/cron/CronRuleItem.vue'
import CronRuleModal from '@/components/chunks/cron/CronRuleModal.vue'
import { CRON_MAX_RULES } from '@/helpers/cron.js'

export default {
  name: 'CrontabPage',
  components: {
    CronRuleModal,
    CronRuleItem
  },
  data() {
    return {
      CRON_MAX_RULES,
      open: false,
      editIndex: -1,
      saving: false
    }
  },
  computed: {
    rules() {
      return this.$store.getters['cron/getCron']
    },
    supported() {
      return this.$store.getters['cron/isCronSupported']
    },
    activeRule() {
      return this.editIndex >= 0 ? this.rules[this.editIndex] : null
    }
  },
  watch: {
    '$store.state.refreshTick'() {
      if (!this.open) {
        this.getCron()
      }
    }
  },
  async created() {
    await Promise.all([this.getCron(), this.getConsts()])
  },
  methods: {
    async getCron() {
      await this.$store.dispatch('cron/getCron')
    },
    async getConsts() {
      await this.$store.dispatch('consts/getConsts')
    },
    createRule() {
      if (this.rules.length >= CRON_MAX_RULES) {
        this.$store.commit('error', this.$t('Cron rules limit', { num: CRON_MAX_RULES }))
        return
      }
      this.editIndex = -1
      this.open = true
    },
    editRule(index) {
      this.editIndex = index
      this.open = true
    },
    async toggleRule({ index, active }) {
      if (this.saving) return
      const rules = this.rules.map((rule, i) => i === index ? { ...rule, active } : rule)
      this.saving = true
      let res
      try {
        res = await this.$store.dispatch('cron/saveCron', rules)
      } finally {
        this.saving = false
      }
      if (res?.success) {
        this.$store.commit('success', this.$t('Saved'))
      } else {
        this.$store.commit('error', this.$t('Save failed'))
      }
    },
    async deleteRule(index) {
      if (this.saving) return
      const rules = this.rules.filter((rule, i) => i !== index)
      this.saving = true
      let res
      try {
        res = await this.$store.dispatch('cron/saveCron', rules)
      } finally {
        this.saving = false
      }
      if (res?.success) {
        this.$store.commit('success', this.$t('Deleted'))
      } else {
        this.$store.commit('error', this.$t('Delete failed'))
      }
    },
    async saveRule(rule) {
      if (this.saving) return
      const rules = this.rules.slice()
      if (this.editIndex >= 0) {
        rules[this.editIndex] = rule
      } else {
        rules.push(rule)
      }
      this.saving = true
      let res
      try {
        res = await this.$store.dispatch('cron/saveCron', rules)
      } finally {
        this.saving = false
      }
      if (res?.success) {
        this.open = false
        this.$store.commit('success', this.$t('Saved'))
      } else {
        this.$store.commit('error', this.$t('Save failed'))
      }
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
      :text="$t('Cron not supported')"
    />
    <VCard>
      <template #append>
        <VBtn
          v-if="rules.length < CRON_MAX_RULES"
          density="comfortable"
          variant="elevated"
          icon="mdi-plus"
          rounded="pill"
          :disabled="!supported"
          @click="createRule"
        />
      </template>
      <template #title>
        {{ $t('Crontab') }}
      </template>
      <VCardText>
        <VEmptyState
          v-if="rules.length === 0"
        >
          <template #text>
            {{ $t('Cron no rules') }}
          </template>
        </VEmptyState>
        <VList v-else>
          <CronRuleItem
            v-for="(rule, index) in rules"
            :key="index"
            :rule="rule"
            :index="index"
            @on-toggle="toggleRule"
            @on-edit="editRule"
            @on-delete="deleteRule"
          />
        </VList>
      </VCardText>
    </VCard>
    <CronRuleModal
      v-model="open"
      :rule="activeRule"
      :is-new="editIndex < 0"
      :saving="saving"
      @save="saveRule"
    />
  </VSheet>
</template>

<style scoped lang="scss">

</style>
