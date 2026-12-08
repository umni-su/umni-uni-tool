<script>
import ModalDialog from '@/components/chunks/ModalDialog.vue'
import DebugCard from '@/components/chunks/DebugCard.vue'
import { CRON_MAX_ACTIONS, CRON_NAME_MAX_BYTES, describeCron, utf8Length } from '@/helpers/cron.js'
import { openUrl } from '@tauri-apps/plugin-opener'

export default {
  name: 'CronRuleModal',
  components: {
    DebugCard,
    ModalDialog
  },
  props: {
    modelValue: {
      type: Boolean,
      required: true
    },
    rule: {
      type: Object,
      default: null
    },
    isNew: {
      type: Boolean,
      default: true
    },
    saving: {
      type: Boolean,
      default: false
    }
  },
  emits: ['update:modelValue', 'save'],
  data() {
    return {
      CRON_MAX_ACTIONS,
      open: false,
      form: {
        name: '',
        active: true,
        cron: ''
      },
      selectedCaps: [],
      bools: {},
      ot: {
        ch: '',
        dhw: '',
        ch_sp: '',
        dhw_sp: ''
      }
    }
  },
  computed: {
    capabilities() {
      return this.$store.getters['getCronCapabilities']
    },
    numericConsts() {
      return this.$store.getters['consts/getNumberConsts'].map(item => item.name)
    },
    description() {
      return describeCron(this.form.cron, (key, params) => this.$t(key, params))
    },
    nameBytes() {
      return utf8Length(this.form.name)
    },
    nameError() {
      return this.nameBytes > CRON_NAME_MAX_BYTES
    },
    actionsCount() {
      const actions = this.buildActions()
      let count = 0
      for (const [key, value] of Object.entries(actions)) {
        count += key === 'opentherm' ? Object.keys(value).length : 1
      }
      return count
    },
    boolActions() {
      return [
        { title: this.$t('Cron action none'), value: '' },
        { title: this.$t('Cron action on'), value: 'on' },
        { title: this.$t('Cron action off'), value: 'off' },
        { title: this.$t('Cron action toggle'), value: 'toggle' }
      ]
    },
    previewRule() {
      return {
        name: this.form.name,
        active: this.form.active,
        cron: this.form.cron,
        actions: this.buildActions()
      }
    },
    disabled() {
      return this.saving ||
        !this.form.name.trim() ||
        this.nameError ||
        !this.description.valid ||
        this.actionsCount < 1 ||
        this.actionsCount > CRON_MAX_ACTIONS
    }
  },
  watch: {
    open(value) {
      this.$emit('update:modelValue', value)
    },
    modelValue(value) {
      this.open = value
      if (value) {
        this.initForm(this.rule)
      }
    }
  },
  created() {
    this.initForm(this.rule)
  },
  methods: {
    initForm(rule) {
      const source = rule
        ? JSON.parse(JSON.stringify(rule))
        : { name: '', active: true, cron: '', actions: {} }
      const actions = source.actions || {}

      this.form = {
        name: source.name || '',
        active: source.active !== false,
        cron: source.cron || ''
      }

      this.bools = {}
      for (const cap of this.capabilities) {
        this.bools[cap] = 'off'
      }

      this.ot = {
        ch: '',
        dhw: '',
        ch_sp: '',
        dhw_sp: ''
      }

      this.selectedCaps = Object.keys(actions).filter(cap => this.capabilities.includes(cap))
      for (const cap of this.selectedCaps) {
        if (cap === 'opentherm') {
          const ot = actions.opentherm || {}
          this.ot.ch = ot.ch === 'toggle' ? 'toggle' : ot.ch === true ? 'on' : ot.ch === false ? 'off' : ''
          this.ot.dhw = ot.dhw === 'toggle' ? 'toggle' : ot.dhw === true ? 'on' : ot.dhw === false ? 'off' : ''
          this.ot.ch_sp = this.setpointFromRule(ot.ch_sp)
          this.ot.dhw_sp = this.setpointFromRule(ot.dhw_sp)
        } else {
          this.bools[cap] = actions[cap] === 'toggle' ? 'toggle' : actions[cap] === true ? 'on' : 'off'
        }
      }
    },
    normalizeSetpoint(value) {
      if (value === '' || value === null || value === undefined) return null
      if (typeof value === 'string') {
        const name = value.trim()
        if (!name) return null
        if (this.numericConsts.includes(name)) return name
        const parsed = Number(name)
        if (!Number.isFinite(parsed)) return name
        return Math.min(100, Math.max(0, Math.round(parsed)))
      }
      const number = Number(value)
      if (!Number.isFinite(number)) return null
      return Math.min(100, Math.max(0, Math.round(number)))
    },
    setpointFromRule(value) {
      if (typeof value === 'string' && value) return value
      if (typeof value === 'number') return value
      return ''
    },
    buildActions() {
      const actions = {}
      const caps = this.selectedCaps || []

      for (const cap of caps) {
        if (cap === 'opentherm') {
          const ot = {}
          if (this.ot.ch === 'toggle') ot.ch = 'toggle'
          else if (this.ot.ch === 'on' || this.ot.ch === 'off') ot.ch = this.ot.ch === 'on'

          if (this.ot.dhw === 'toggle') ot.dhw = 'toggle'
          else if (this.ot.dhw === 'on' || this.ot.dhw === 'off') ot.dhw = this.ot.dhw === 'on'

          const chSp = this.normalizeSetpoint(this.ot.ch_sp)
          if (chSp !== null) ot.ch_sp = chSp

          const dhwSp = this.normalizeSetpoint(this.ot.dhw_sp)
          if (dhwSp !== null) ot.dhw_sp = dhwSp

          if (Object.keys(ot).length) {
            actions.opentherm = ot
          }
        } else {
          actions[cap] = this.bools[cap] === 'toggle'
            ? 'toggle'
            : this.bools[cap] === 'on'
        }
      }

      return actions
    },
    async openDocs() {
      const url = 'https://crontab.guru/'
      try {
        await openUrl(url)
      } catch {
        window.open(url, '_blank')
      }
    },
    save() {
      this.$emit('save', {
        name: this.form.name.trim(),
        active: this.form.active,
        cron: this.form.cron.trim().replace(/\s+/g, ' '),
        actions: this.buildActions()
      })
    }
  }
}
</script>

<template>
  <ModalDialog
    v-model="open"
    :title="isNew ? $t('Cron new rule') : $t('Cron edit rule')"
  >
    <VProgressLinear
      v-if="saving"
      indeterminate
      class="mb-4"
    />
    <VTextField
      v-model="form.name"
      :label="$t('Name')"
      :maxlength="23"
      :error-messages="nameError ? [$t('Cron name too long')] : []"
      counter
      autocomplete="off"
    />
    <VSwitch
      v-model="form.active"
      :label="$t('Active')"
      color="primary"
      hide-details
      class="mb-4"
    />
    <VTextField
      v-model="form.cron"
      :label="$t('Cron expression')"
      placeholder="30 6 * * 1-5"
      :error-messages="form.cron && !description.valid ? [$t('Cron invalid')] : []"
      autocomplete="off"
    />
    <div class="text-body-small opacity-70">
      {{ $t('Cron syntax hint') }}
    </div>
    <VBtn
      density="comfortable"
      variant="text"
      prepend-icon="mdi-open-in-new"
      :text="$t('Cron docs')"
      @click="openDocs"
    />

    <VAlert
      v-if="form.cron && description.valid"
      type="info"
      variant="tonal"
      class="my-4"
    >
      <div class="text-body-large font-weight-bold">
        {{ description.summary }}
      </div>
      <div class="mt-2">
        <VChip
          v-for="field in description.fields"
          :key="field.key"
          size="small"
          variant="tonal"
          class="mr-1 mb-1"
        >
          {{ field.label }}: {{ field.value }}
        </VChip>
      </div>
    </VAlert>
    <VAlert
      v-else-if="form.cron"
      type="error"
      variant="tonal"
      class="my-4"
      :text="$t('Cron invalid')"
    />

    <VAlert
      type="info"
      variant="tonal"
      class="mb-4"
      :text="$t('Cron time hint')"
    />

    <div class="text-headline-small text-secondary font-weight-bold mb-2">
      {{ $t('Cron select actions') }}
    </div>
    <VSelect
      v-model="selectedCaps"
      :items="capabilities"
      :label="$t('Cron select actions')"
      multiple
      chips
      closable-chips
      clearable
    />

    <VCard
      v-for="cap in selectedCaps"
      :key="cap"
      variant="outlined"
      class="mb-4"
    >
      <VCardText>
        <div class="text-body-large font-weight-bold mb-2">
          {{ cap }}
        </div>
        <template v-if="cap === 'opentherm'">
          <VRow>
            <VCol
              cols="12"
              sm="6"
            >
              <VSelect
                v-model="ot.ch"
                :items="boolActions"
                :label="$t('Heating')"
                clearable
              />
            </VCol>
            <VCol
              cols="12"
              sm="6"
            >
              <VCombobox
                v-model="ot.ch_sp"
                :items="numericConsts"
                :label="$t('Cron heating setpoint')"
                :hint="$t('Const or number hint')"
                persistent-hint
                clearable
                autocomplete="off"
              />
            </VCol>
            <VCol
              cols="12"
              sm="6"
            >
              <VSelect
                v-model="ot.dhw"
                :items="boolActions"
                :label="$t('Hot water')"
                clearable
              />
            </VCol>
            <VCol
              cols="12"
              sm="6"
            >
              <VCombobox
                v-model="ot.dhw_sp"
                :items="numericConsts"
                :label="$t('Cron dhw setpoint')"
                :hint="$t('Const or number hint')"
                persistent-hint
                clearable
                autocomplete="off"
              />
            </VCol>
          </VRow>
        </template>
        <VSelect
          v-else
          v-model="bools[cap]"
          :items="boolActions"
          :label="$t('Value')"
        />
      </VCardText>
    </VCard>

    <div
      class="text-body-small"
      :class="actionsCount > CRON_MAX_ACTIONS ? 'text-error' : 'opacity-70'"
    >
      {{ $t('Cron action count', { count: actionsCount, max: CRON_MAX_ACTIONS }) }}
    </div>

    <template #actions>
      <VBtn
        :disabled="disabled"
        :loading="saving"
        :text="$t('Save')"
        prepend-icon="mdi-content-save"
        @click="save"
      />
    </template>

    <DebugCard>
      {{ previewRule }}
    </DebugCard>
  </ModalDialog>
</template>

<style scoped lang="scss">

</style>
