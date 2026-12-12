<script>
export default {
  name: 'NetworkModeSelect',
  props: {
    modelValue: {
      type: Number,
      default: 1
    }
  },
  emits: ['update:modelValue'],
  data(){
    return {
      items: [
        {
          title: this.$t('Ethernet'),
          value: 1
        },
        {
          title: this.$t('Wifi'),
          value: 3
        }
      ]
    }
  },
  computed: {
    selected: {
      get() {
        return this.modelValue
      },
      set(value) {
        this.$emit('update:modelValue', value)
      }
    }
  }
}
</script>

<template>
  <VSelect
    v-model="selected"
    :label="$t('Connection type')"
    :items="items"
  />
</template>

<style scoped lang="scss">

</style>
