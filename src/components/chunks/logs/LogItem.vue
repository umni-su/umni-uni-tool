<script>
export default {
  name: 'LogItem',
  props: {
    log:{
      type:Object,
      required:true
    }
  },
  computed: {
    color(){
      switch(this.log.level){
        case 'I':
          return 'success'
        case 'W':
          return 'warning'
        case 'E':
          return 'error'
      }
      return 'default'
    }
  }
}
</script>

<template>
  <div>
    <code
      class="d-block"
      :class="`text-${color}`"
    >
      {{ log.level }} {{ log.ts_ms }} {{ log.tag }} {{ log.msg }}
    </code>
  </div>
</template>

<style scoped lang="scss">

</style>
