<script>
export default {
  name: 'DevicesTabs',
  data(){
    return {
      selected:'1'
    }
  }
}
</script>

<template>
  <VSheet
    class="position-absolute bottom-0 left-0 right-0 pa-0"
    rounded="0"
  >
    <VTabs
      v-model="selected"
      height="24"
      rounded="0"
      center-active
      scroll-to-active
    >
      <VTab
        value="1"
        class="mx-0"
        rounded="0"
        text="Device name 1"
        density="comfortable"
        color="default"
        size="small"
        append-icon="mdi-close"
        variant="flat"
      />
      <VTab
        value="2"
        class="mx-0"
        rounded="0"
        text="Device name 2"
        density="comfortable"
        color="default"
        size="small"
        append-icon="mdi-close"
        variant="flat"
      />
    </VTabs>
  </VSheet>
</template>

<style scoped lang="scss">

</style>
