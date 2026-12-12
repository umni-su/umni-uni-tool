<script>
import ModalDialog from '@/components/chunks/ModalDialog.vue';
import ConfirmationDialog from '@/components/chunks/ConfirmationDialog.vue';
import CapabilitiesCheckBoxes from '@/components/chunks/trust/CapabilitiesCheckBoxes.vue';
import {storage} from '@/store/devices/device_store.js';

export default {
  name: 'TrustDeviceItem',
  components: {CapabilitiesCheckBoxes, ConfirmationDialog, ModalDialog},
  props:{
    device:{
      type:Object,
      required:true
    }
  },
  data(){
    return{
      open:false,
      toDevice: null,
      permissions:[]
    }
  },
  computed: {
    activeDevice(){
      return this.$store.getters['getActiveDevice']
    },
    /**
     * Название peer-а из локального списка устройств: в ответе /api/trust/pairs
     * есть только id/name, а человекочитаемый title хранится в приложении.
     */
    deviceTitle(){
      if (this.device.title) return this.device.title

      const keys = [this.device.id, this.device.name].filter(Boolean)
      const local = this.$store.state.devices.find(d =>
        keys.some(k => d.hostname === k || d.hostname === `${k}.local` || d.id === k)
      )
      return local?.title || null
    },
  },
  watch:{
    open:{
      async handler(newVal){
        if(newVal){
          this.toDevice = await storage.getDeviceByName(this.device.name)
        }
      }
    }
  },
  created(){
    this.permissions = [...[],...this.device.permissions]
  },

  methods:{
    async locateDevice(){
      const res = await this.$store.dispatch('beep', { ip: this.device.last_ip, count:4, on_ms:60, off_ms:100 })
      if (res?.success){
        this.$store.commit('success',this.$t('Success'))
      } else if (res === null) {
        this.$store.commit('error', this.$t('Error'))
      }
    },
    async saveTrustPermissions(){
      const res = await this.$store.dispatch('setPairPermissions',{
        device: this.device,
        permissions: this.permissions
      })
      if(res.success){
        this.$store.commit('success',this.$t('Success'))
      }
    },
    async deleteTrustDevice(){
      const name = this.deviceTitle || this.device.name || this.device.id
      const ok = await this.$refs.confirm.show({
        title: this.$t('Delete trusted device?'),
        message: this.$t('Trust is removed only on this device. To fully break trust, delete {name} on the other device as well.', {name}),
        okText: this.$t('Delete'),
        okIcon: 'mdi-trash-can',
        okColor: 'error'
      }).catch(() => false)
      if(!ok) return

      const res = await this.$store.dispatch('trustPairDelete', this.device).catch(() => null)
      if(res?.success){
        this.$store.commit('success',this.$t('Success'))
      } else {
        this.$store.commit('error',this.$t('Error'))
      }
    }
  }
}
</script>

<template>
  <VListItem
    class="mb-2"
  >
    <div class="font-weight-bold text-body-large">
      {{ device.id.toUpperCase() }}
      <span
        v-if="deviceTitle"
        class="text-body-medium font-weight-regular opacity-70"
      >
        · {{ deviceTitle }}
      </span>
    </div>
    <div class="text-body-small opacity-70">
      {{ device.last_ip }}:{{ device.last_port }}, {{ device.name }}
    </div>
    <div class="text-body-small opacity-70">
      {{ $t('Created') }}: {{ $moment(device.created_at_ms).format('DD.MM.YYYY HH:mm') }}
    </div>
    <div class="text-body-small opacity-70">
      {{ $t('Last seen') }}: {{ $moment(device.last_seen_ms).fromNow() }}
    </div>

    <div
      v-if="device.permissions.length > 0"
      class="text-body-small opacity-70"
    >
      {{ $t('Permissions') }}: {{ device.permissions.join(', ') }}
    </div>
    <template #append>
      <VBtn
        icon="mdi-map-marker"
        density="comfortable"
        variant="tonal"
        size="small"
        rounded="pill"
        color="green"
        class="mr-2"
        @click="locateDevice()"
      />
      <VBtn
        size="small"
        density="comfortable"
        rounded="pill"
        :text="$t('Permissions')"
        prepend-icon="mdi-handshake"
        @click="open = !open"
      />
      <VBtn
        icon="mdi-trash-can"
        density="comfortable"
        variant="tonal"
        size="small"
        rounded="pill"
        color="error"
        class="ml-2"
        @click="deleteTrustDevice()"
      />
    </template>
    <ModalDialog
      v-if="toDevice"
      v-model="open"
      :subtitle="toDevice.ip"
      :title="$t('Give access to {name}',{name:toDevice.title ?? toDevice.name})"
    >
      <VAlert
        icon="mdi-lightbulb"
        icon-size="20"
        density="compact"
        class="text-body-small opacity-70"
      >
        {{ $t('Select which permissions {master} will grant to the {name} device.', {master:activeDevice?.title ?? activeDevice?.name, name: toDevice.title ?? toDevice.name}) }}
      </VAlert>

      <VSheet class="mx-n4">
        <CapabilitiesCheckBoxes
          v-model="permissions"
          @update:selected="permissions = $event"
        />
      </VSheet>
      <template #actions>
        <VBtn
          :text="$t('Save')"
          prepend-icon="mdi-content-save"
          @click="saveTrustPermissions()"
        />
      </template>
    </ModalDialog>
    <ConfirmationDialog ref="confirm" />
  </VListItem>
</template>

<style scoped lang="scss">

</style>
