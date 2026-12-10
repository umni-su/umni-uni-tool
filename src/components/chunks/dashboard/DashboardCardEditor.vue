<script>
import ModalDialog from '@/components/chunks/ModalDialog.vue'
import {
  LAYOUTS,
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
    }
  },
  emits: ['update:modelValue', 'save'],
  data() {
    return {
      LAYOUTS,
      form: {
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
      this.form = {
        src: card?.src || (this.consts[0] ? `const:${this.consts[0].name}` : ''),
        layout: card?.layout || 'full',
        widget: card?.widget || 'auto',
        icon: card?.icon || ''
      }
    },
    save() {
      if (!this.isValid) return
      this.$emit('save', {
        src: this.form.src,
        layout: this.form.layout,
        widget: this.form.widget,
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
        v-model="form.src"
        :items="constOptions"
        item-title="title"
        item-value="value"
        :label="$t('Source')"
        :error-messages="srcError"
        density="comfortable"
        hide-details="auto"
      />

      <VSelect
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
