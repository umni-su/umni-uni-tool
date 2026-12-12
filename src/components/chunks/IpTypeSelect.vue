<script>
export default {
  name: 'IpTypeSelect',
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
          title: this.$t('Dynamic (DHCP)'),
          value: 1
        },
        {
          title: this.$t('Static'),
          value: 2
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
    :label="$t('IP address type')"
    :items="items"
  />
</template>

<style scoped lang="scss">

</style>
