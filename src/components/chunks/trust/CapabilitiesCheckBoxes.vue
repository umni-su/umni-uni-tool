<script>
export default {
  name: "CapabilitiesCheckBoxes",
  props:{
    modelValue:{
      type:Array,
      required:true
    }
  },
  emits: ['update:selected'],
  data(){
    return {
      selected:[]
    }
  },
  computed:{
    caps(){
      return this.$store.getters['getCapabilities']
    },
    filteredCaps(){
      return this.caps?.filter(cap=>{
        return ['wifi','ethernet','webhooks','outputs','inputs','webserver'].indexOf(cap) === -1
      })
    },
  },
  watch: {
    modelValue:{
      deep: true,
      handler(newValue){
        this.selected = newValue
      }
    }
  },
  created() {
    this.selected = this.modelValue;
  },
  methods:{
    onSelect(cap){
      const ind = this.selected.indexOf(cap)
      if(ind === -1){
        this.selected.push(cap)
      } else {
        this.selected.splice(ind, 1)
      }
      this.$emit('update:selected',this.selected)
    }
  }
}
</script>

<template>
  <VContainer
    v-if="filteredCaps.length>0"
    fluid
  >
    <VRow>
      <VCol
        v-for="cap in filteredCaps"
        :key="cap"
        md="4"
        sm="3"
        cols="6"
      >
        <VBtn
          width="100%"
          :text="cap.toUpperCase()"
          :variant="selected.indexOf(cap) > -1 ? 'elevated' : 'tonal'"
          :color="selected.indexOf(cap) > -1 ? 'primary' : 'default'"
          @click="onSelect(cap)"
        />
      </VCol>
    </VRow>
  </VContainer>
</template>

<style scoped lang="scss">

</style>
