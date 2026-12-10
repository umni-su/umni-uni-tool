<script>
import ModalDialog from '@/components/chunks/ModalDialog.vue'
import {
  LAYOUTS,
  PANEL_SRC,
  WIDGETS,
  iconOf,
  isValidIcon,
  isValidSrc
} from '@/helpers/dashboard.js'

export default {
  name: 'DashboardCardEditor',
  components: {ModalDialog},
  props: {
    modelValue: {
      type: Boolean,
      required: true
    },
    card: {
      type: Object,
      default: null
    },
    consts: {
      type: Array,
      default: () => []
    },
    opentherm: {
      type: Boolean,
      default: false
    }
  },
  emits: ['update:modelValue', 'save'],
  data() {
    return {
      LAYOUTS,
      form: {
        kind: 'const',
        src: '',
        layout: 'full',
        widget: 'auto',
        icon: ''
      }
    }
  },
  computed: {
    isNew() {
      return !this.card
    },
    isPanel() {
      return this.form.kind === 'ot'
    },
    sourceOptions() {
      const options = [
        {title: this.$t('Constant'), value: 'const'}
      ]
      if (this.opentherm) {
        options.push({title: this.$t('Boiler'), value: 'ot'})
      }
      return options
    },
    constOptions() {
      return this.consts.map(item => ({
        title: item.description ? `${item.name} — ${item.description}` : item.name,
        value: `const:${item.name}`
      }))
    },
    widgetOptions() {
      return WIDGETS.map(value => ({
        value,
        title: this.$t(`Widget ${value}`)
      }))
    },
    layoutOptions() {
      return LAYOUTS.map(item => ({
        value: item.value,
        title: item.title
      }))
    },
    iconPreview() {
      if (!this.form.icon) return iconOf({src: this.form.src})
      return `mdi-${this.form.icon}`
    },
    iconError() {
      return this.form.icon && !isValidIcon(this.form.icon)
        ? this.$t('Invalid icon name')
        : ''
    },
    srcError() {
      if (!this.form.src) return this.$t('Choose a source')
      return isValidSrc(this.form.src) ? '' : this.$t('Invalid source')
    },
    isValid() {
      return !this.srcError && !this.iconError
    }
  },
  watch: {
    modelValue(value) {
      if (value) this.reset()
    }
  },
  created() {
    this.reset()
  },
  methods: {
    reset() {
      const card = this.card
      const kind = card?.src?.startsWith('ot:') ? 'ot' : 'const'
      this.form = {
        kind,
        src: card?.src || (kind === 'ot'
          ? PANEL_SRC
          : (this.consts[0] ? `const:${this.consts[0].name}` : '')),
        layout: card?.layout || 'full',
        widget: card?.widget || (kind === 'ot' ? 'panel' : 'auto'),
        icon: card?.icon || (kind === 'ot' ? 'thermostat' : '')
      }
    },
    onKindChange(kind) {
      this.form.kind = kind
      if (kind === 'ot') {
        this.form.src = PANEL_SRC
        this.form.widget = 'panel'
        this.form.layout = 'full'
        if (!this.form.icon) this.form.icon = 'thermostat'
      } else {
        this.form.src = this.consts[0] ? `const:${this.consts[0].name}` : ''
        this.form.widget = 'auto'
      }
    },
    save() {
      if (!this.isValid) return
      this.$emit('save', {
        src: this.form.src,
        layout: this.form.layout,
        widget: this.isPanel ? 'panel' : this.form.widget,
        icon: (this.form.icon || '').trim()
      })
    }
  }
}
</script>

<template>
  <ModalDialog
    :model-value="modelValue"
    :title="isNew ? $t('Add card') : $t('Edit card')"
    @update:model-value="$emit('update:modelValue', $event)"
  >
    <div class="d-flex flex-column ga-4 py-2">
      <VSelect
        :model-value="form.kind"
        :items="sourceOptions"
        item-title="title"
        item-value="value"
        :label="$t('Source type')"
        density="comfortable"
        hide-details
        @update:model-value="onKindChange"
      />

      <VSelect
        v-if="!isPanel"
        v-model="form.src"
        :items="constOptions"
        item-title="title"
        item-value="value"
        :label="$t('Source')"
        :error-messages="srcError"
        density="comfortable"
        hide-details="auto"
      />

      <VAlert
        v-else
        type="info"
        variant="tonal"
        density="compact"
        :text="$t('Boiler panel hint')"
      />

      <VSelect
        v-if="!isPanel"
        v-model="form.widget"
        :items="widgetOptions"
        item-title="title"
        item-value="value"
        :label="$t('Widget')"
        density="comfortable"
        hide-details
      />

      <VSelect
        v-model="form.layout"
        :items="layoutOptions"
        item-title="title"
        item-value="value"
        :label="$t('Width')"
        density="comfortable"
        hide-details
      />

      <VTextField
        v-model="form.icon"
        :label="$t('Icon')"
        :hint="$t('MDI icon name without mdi- prefix')"
        :error-messages="iconError"
        persistent-hint
        density="comfortable"
        hide-details="auto"
      >
        <template #prepend-inner>
          <VIcon :icon="iconPreview" />
        </template>
      </VTextField>
    </div>

    <template #actions>
      <VBtn
        variant="text"
        :text="$t('Cancel')"
        @click="$emit('update:modelValue', false)"
      />
      <VBtn
        color="primary"
        variant="elevated"
        :text="isNew ? $t('Add') : $t('Save')"
        :disabled="!isValid"
        @click="save"
      />
    </template>
  </ModalDialog>
</template>

<style scoped>
</style>
