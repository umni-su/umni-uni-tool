<script>
import ModalDialog from '@/components/chunks/ModalDialog.vue'
import DebugCard from '@/components/chunks/DebugCard.vue'
import {
  CONST_DESC_MAX_BYTES,
  CONST_NAME_MAX_BYTES,
  CONST_UNIT_MAX_BYTES,
  isValidConstName,
  parseConstInput,
  utf8Length
} from '@/helpers/consts.js'

export default {
  name: 'ConstModal',
  components: {
    DebugCard,
    ModalDialog
  },
  props: {
    modelValue: {
      type: Boolean,
      required: true
    },
    item: {
      type: Object,
      default: null
    },
    saving: {
      type: Boolean,
      default: false
    }
  },
  emits: ['update:modelValue', 'save'],
  data() {
    return {
      CONST_NAME_MAX_BYTES,
      CONST_DESC_MAX_BYTES,
      CONST_UNIT_MAX_BYTES,
      open: false,
      defaultTouched: false,
      form: {
        name: '',
        type: 'number',
        value: 0,
        default: 0,
        min: null,
        max: null,
        step: null,
        unit: '',
        description: ''
      }
    }
  },
  computed: {
    isNew() {
      return !this.item
    },
    types() {
      return [
        {title: this.$t('Number'), value: 'number'},
        {title: this.$t('Boolean'), value: 'bool'}
      ]
    },
    nameBytes() {
      return utf8Length(this.form.name.trim())
    },
    nameErrors() {
      if (!this.form.name.trim()) return [this.$t('Const name required')]
      if (!isValidConstName(this.form.name)) return [this.$t('Const invalid name')]
      if (this.nameBytes > CONST_NAME_MAX_BYTES) return [this.$t('Const name too long')]
      return []
    },
    descriptionError() {
      return utf8Length(this.form.description) > CONST_DESC_MAX_BYTES
        ? this.$t('Const description too long')
        : ''
    },
    unitError() {
      return utf8Length(this.form.unit) > CONST_UNIT_MAX_BYTES
        ? this.$t('Const unit too long')
        : ''
    },
    minValue() {
      return parseConstInput(this.form.min)
    },
    maxValue() {
      return parseConstInput(this.form.max)
    },
    stepValue() {
      return parseConstInput(this.form.step)
    },
    valueError() {
      if (this.form.type === 'bool') return ''
      const value = parseConstInput(this.form.value)
      if (value === null) return this.$t('Const invalid value')
      return this.rangeError(value) || ''
    },
    defaultError() {
      if (this.form.type === 'bool') return ''
      const value = parseConstInput(this.form.default)
      if (value === null) return this.$t('Const invalid value')
      return this.rangeError(value) || ''
    },
    boundsError() {
      if (this.form.type === 'bool') return ''
      if (this.isInvalidBound(this.form.min) ||
        this.isInvalidBound(this.form.max) ||
        this.isInvalidBound(this.form.step)) {
        return this.$t('Const invalid bound')
      }
      if (this.stepValue !== null && this.stepValue <= 0) return this.$t('Const step positive')
      if (this.minValue !== null && this.maxValue !== null && this.minValue > this.maxValue) {
        return this.$t('Const min max')
      }
      return ''
    },
    disabled() {
      return this.saving ||
        this.nameErrors.length > 0 ||
        !!this.descriptionError ||
        !!this.unitError ||
        !!this.valueError ||
        !!this.defaultError ||
        !!this.boundsError
    },
    preview() {
      return this.buildPayload()
    }
  },
  watch: {
    open(value) {
      this.$emit('update:modelValue', value)
    },
    modelValue(value) {
      this.open = value
      if (value) {
        this.initForm(this.item)
      }
    },
    'form.type'(value) {
      if (!this.isNew) return
      this.defaultTouched = false
      if (value === 'bool') {
        this.form.value = false
        this.form.default = false
        this.form.min = null
        this.form.max = null
        this.form.step = null
      } else {
        this.form.value = 0
        this.form.default = 0
      }
    },
    'form.value'(value) {
      if (!this.isNew || this.defaultTouched) return
      this.form.default = value
    }
  },
  created() {
    this.initForm(this.item)
  },
  methods: {
    initForm(item) {
      const source = item ? JSON.parse(JSON.stringify(item)) : null
      const type = source?.type === 'bool' ? 'bool' : 'number'
      const fallback = type === 'bool' ? false : 0

      this.defaultTouched = false
      this.form = {
        name: source?.name || '',
        type,
        value: source ? source.value : fallback,
        default: source ? source.default : fallback,
        min: source?.min ?? null,
        max: source?.max ?? null,
        step: source?.step ?? null,
        unit: source?.unit || '',
        description: source?.description || ''
      }
    },
    rangeError(value) {
      if (this.minValue !== null && value < this.minValue) return this.$t('Const value below min')
      if (this.maxValue !== null && value > this.maxValue) return this.$t('Const value above max')
      return ''
    },
    isInvalidBound(value) {
      return value !== '' && value !== null && value !== undefined &&
        parseConstInput(value) === null
    },
    buildPayload() {
      const payload = {
        value: this.form.type === 'bool' ? !!this.form.value : parseConstInput(this.form.value),
        default: this.form.type === 'bool' ? !!this.form.default : parseConstInput(this.form.default),
        description: this.form.description.trim() || null,
        unit: this.form.unit.trim() || null
      }

      if (this.form.type === 'number') {
        payload.min = this.minValue
        payload.max = this.maxValue
        payload.step = this.stepValue
      } else {
        payload.min = null
        payload.max = null
        payload.step = null
      }

      if (this.isNew) {
        payload.name = this.form.name.trim()
        payload.type = this.form.type
      }

      if (payload.default === null) {
        payload.default = payload.value
      }

      /* Для новой константы default следует за value, пока его не изменили. */
      if (this.isNew && !this.defaultTouched) {
        payload.default = payload.value
      }

      return payload
    },
    save() {
      this.$emit('save', {
        item: this.item,
        payload: this.buildPayload()
      })
    }
  }
}
</script>

<template>
  <ModalDialog
    v-model="open"
    :title="isNew ? $t('Const new') : $t('Const edit')"
  >
    <VProgressLinear
      v-if="saving"
      indeterminate
      class="mb-4"
    />
    <VTextField
      v-model="form.name"
      :label="$t('Name')"
      :disabled="!isNew || saving"
      :maxlength="CONST_NAME_MAX_BYTES"
      :error-messages="isNew ? nameErrors : []"
      :hint="$t('Const name hint')"
      persistent-hint
      autocomplete="off"
      class="mb-6"
    />
    <VSelect
      v-model="form.type"
      :items="types"
      :label="$t('Type')"
      :disabled="!isNew || saving"
      class="mb-4"
    />
    <VTextField
      v-model="form.description"
      :label="$t('Description')"
      :counter="CONST_DESC_MAX_BYTES"
      :maxlength="CONST_DESC_MAX_BYTES"
      :error-messages="descriptionError ? [descriptionError] : []"
      :disabled="saving"
      autocomplete="off"
      class="mb-4"
    />
    <VTextField
      v-model="form.unit"
      class="mb-4"
      :label="$t('Unit')"
      :counter="CONST_UNIT_MAX_BYTES"
      :maxlength="CONST_UNIT_MAX_BYTES"
      :error-messages="unitError ? [unitError] : []"
      :disabled="saving"
      autocomplete="off"
    />

    <VRow v-if="form.type === 'number'">
      <VCol
        cols="12"
        sm="6"
      >
        <VTextField
          v-model.number="form.value"
          type="number"
          :label="$t('Value')"
          :disabled="saving"
          :error-messages="valueError ? [valueError] : []"
        />
      </VCol>
      <VCol
        cols="12"
        sm="6"
      >
        <VTextField
          v-model.number="form.default"
          type="number"
          :label="$t('Default')"
          :disabled="saving"
          :error-messages="defaultError ? [defaultError] : []"
          @update:model-value="defaultTouched = true"
        />
      </VCol>
      <VCol
        cols="12"
        sm="4"
      >
        <VTextField
          v-model.number="form.min"
          type="number"
          :label="$t('Min')"
          :disabled="saving"
          clearable
          autocomplete="off"
        />
      </VCol>
      <VCol
        cols="12"
        sm="4"
      >
        <VTextField
          v-model.number="form.max"
          type="number"
          :label="$t('Max')"
          :disabled="saving"
          clearable
          autocomplete="off"
        />
      </VCol>
      <VCol
        cols="12"
        sm="4"
      >
        <VTextField
          v-model.number="form.step"
          type="number"
          :label="$t('Step')"
          :disabled="saving"
          clearable
          autocomplete="off"
        />
      </VCol>
      <VCol cols="12">
        <VAlert
          v-if="boundsError"
          type="error"
          variant="tonal"
          :text="boundsError"
        />
      </VCol>
    </VRow>

    <template v-else>
      <VSwitch
        v-model="form.value"
        :label="$t('Value')"
        :disabled="saving"
        color="primary"
        hide-details
        class="mb-4"
      />
      <VSwitch
        v-model="form.default"
        :label="$t('Default')"
        :disabled="saving"
        color="primary"
        hide-details
        @update:model-value="defaultTouched = true"
      />
    </template>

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
      {{ preview }}
    </DebugCard>
  </ModalDialog>
</template>

<style scoped lang="scss">

</style>
