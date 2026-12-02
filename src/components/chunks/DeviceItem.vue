<script>
import DebugCard from '@/components/chunks/DebugCard.vue';
import ModalDialog from '@/components/chunks/ModalDialog.vue';
import {storage} from '@/store/devices/device_store.js';
import ConfirmationDialog from '@/components/chunks/ConfirmationDialog.vue';
import PasswordTextField from '@/components/chunks/PasswordTextField.vue';

export default {
  name: 'DeviceItem',
  components: {PasswordTextField, ConfirmationDialog, ModalDialog, DebugCard},
  props:{
    device:{
      type:Object,
      required:true
    }
  },
  data(){
    return {
      edit: false,
      model: null
    }
  },
  computed: {
    theme(){
      return this.$vuetify.theme.name
    },
    title(){
      return this.device.title ? this.device.title.toUpperCase() : this.device.name.toUpperCase()
    }
  },
  watch:{
    device:{
      deep: true,
      handler(v){
        this.model = {...{},...v}
      }
    }
  },
  created() {
    this.model = {...{},...this.device}
  },
  methods: {
    openEditDevice(){
      this.edit = true
    },
    async deleteDevice(){
      const ok = await this.$refs.confirm.show({
        title: this.$t('Delete device?'),
        message: this.$t('After deletion, the device can be added again'),
        okText: this.$t('Delete'),
        okIcon: 'mdi-trash-can',
        okColor: 'error'
      })
      if(ok){
        await storage.forgetDevice(this.device.hostname)
        this.$store.commit('removeDevice', this.device)
      }
    },
    async setActive(){
      await this.$store.dispatch('selectActiveDevice', this.device)
      this.opened = false
    },
    async saveDeviceConfiguration(){
      const updateData = {
        title: this.model.title,
        token: this.model.token,
      }
      const res = await this.$store.dispatch('saveDeviceConfiguration', updateData).catch(()=>{
        this.$store.commit('error', this.$t('Error'))
      })
      if(res){
        const deviceUpdate = {
          ...this.device,
          ...updateData
        }
        await storage.updateDevice(this.device.hostname, deviceUpdate)
        this.$store.commit('saveDevice', deviceUpdate)
        this.$store.commit('success', this.$t('Success'))
        await this.$store.dispatch('getSystemInfo')
      }
    },
    async locateDevice(){
      const res = await this.$store.dispatch('beep', { ip: this.device.ip, count:10, on_ms:70, off_ms:700 })
      if (res?.success){
        this.$store.commit('success',this.$t('Success'))
      } else if (res === null) {
        this.$store.commit('error', this.$t('Error'))
      }
    }
  }
}
</script>

<template>
  <VCard :variant="theme === 'dark' ? 'tonal' : 'elevated'">
    <template #title>
      <VBadge
        dot
        inline
        class="mr-1"
        :color="device.online ? 'success' : 'grey'"
      />
      {{ title }}
    </template>
    <template #text>
      <div> {{ $t('IP address') }}: {{ device.ip }}</div>
      <div>{{ $t('Activity') }}: {{ $moment(device.lastSeen).fromNow() }}</div>
      <DebugCard>
        {{ device }}
      </DebugCard>
    </template>
    <template #append>
      <VBtn
        icon="mdi-map-marker"
        class="mr-2"
        density="comfortable"
        variant="tonal"
        size="small"
        rounded="pill"
        color="green"
        @click="locateDevice"
      />
      <VChip
        v-if="device.active"
        color="secondary"
        rounded="pill"
        size="small"
        class="mr-2"
        :text="$t('Default')"
        prepend-icon="mdi-star"
      />
      <VChip
        v-else
        color="primary"
        rounded="pill"
        size="small"
        class="mr-2"
        :text="$t('Choose')"
        prepend-icon="mdi-chevron-right"
        @click="setActive"
      />

      <VMenu :close-on-content-click="false">
        <template #activator="{props}">
          <VBtn
            v-bind="props"
            density="comfortable"
            color="default"
            icon="mdi-dots-vertical"
          />
        </template>
        <VList slim>
          <VListSubheader :title="device.name.toUpperCase()" />
          <VListItem
            prepend-icon="mdi-map-marker"
            :title="$t('Locate')"
            @click="locateDevice"
          />
          <VListItem
            prepend-icon="mdi-pencil"
            :title="$t('Edit')"
            @click="openEditDevice"
          />
          <VListItem
            base-color="error"
            prepend-icon="mdi-trash-can"
            :title="$t('Delete')"
            @click="deleteDevice"
          />
        </VList>
      </VMenu>
    </template>
    <template #default>
      <ModalDialog
        v-model="edit"
        :title="device.title"
      >
        <VTextField
          v-model="model.title"
          :label="$t('Name')"
        />
        <PasswordTextField
          v-model="model.token"
          class="mt-4"
          :label="$t('Access token')"
        >
          <template #text>
            {{ $t('The token stored in the application. To change the device token, go to the configuration.') }}
          </template>
        </PasswordTextField>
        <template #actions>
          <VBtn
            prepend-icon="mdi-content-save"
            :text="$t('Save')"
            @click="saveDeviceConfiguration"
          />
        </template>
      </ModalDialog>
      <ConfirmationDialog ref="confirm" />
    </template>
  </VCard>
</template>

<style scoped lang="scss">

</style>
