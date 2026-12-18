<script>
import {smartServerStorage} from '@/store/smart_server_store.js';
import {
  bindSmartServer,
  forgetSmartServer,
  smartServerRequest,
  synthesizeSpeech,
  transcribeAudio
} from '@/helpers/smartServer.js';

export default {
  name: 'VoicePage',
  data() {
    return {
      server: {url: '', login: '', token: ''},
      serverForm: {url: '', login: '', password: ''},
      showServerForm: true,
      binding: false,
      serverError: '',
      voiceStatus: null,
      statusError: '',
      loadingStatus: false,
      commandText: '',
      sending: false,
      history: [],
      recording: false,
      transcribing: false,
      recordingStartedAt: 0,
      pttActive: false,
      mediaRecorder: null,
      mediaStream: null,
      mediaChunks: [],
      recordTimeout: null,
      speaking: false,
      ttsPending: false,
      ttsRequestSeq: 0,
      ttsAudio: null,
      ttsUrl: null
    };
  },
  computed: {
    bound() {
      return !!(this.server.url && this.server.token);
    },
    sttReady() {
      return !!this.voiceStatus?.stt?.available;
    },
    ttsReady() {
      return !!this.voiceStatus?.tts?.available;
    },
    pttDisabled() {
      return !this.bound || !this.sttReady || this.transcribing || this.sending;
    },
    pttHint() {
      if (!this.bound) return this.$t('Voice bind server first');
      if (this.loadingStatus) return this.$t('Voice checking capabilities');
      if (!this.sttReady) return this.$t('Voice stt unavailable');
      if (this.recording) return this.$t('Voice release to send');
      if (this.transcribing) return this.$t('Voice transcribing');
      return this.$t('Voice hold to talk');
    }
  },
  async created() {
    await this.loadServer();
    if (this.bound) {
      await this.refreshStatus();
    }
  },
  beforeUnmount() {
    this.stopRecording();
    this.cleanupRecorder();
    this.interruptSpeech();
  },
  methods: {
    async loadServer() {
      const saved = await smartServerStorage.get();
      this.server = saved;
      this.serverForm.url = saved.url || '';
      this.serverForm.login = saved.login || '';
      this.showServerForm = !(saved.url && saved.token);
    },
    async connectServer() {
      if (this.binding) return;
      this.binding = true;
      this.serverError = '';
      try {
        const result = await bindSmartServer(this.serverForm);
        this.server = {url: result.base, login: result.login, token: result.token};
        this.serverForm.password = '';
        this.showServerForm = false;
        if (result.passwordSaved === false) {
          this.$store.commit('warning', this.$t('Voice server bound without password'));
        } else {
          this.$store.commit('success', this.$t('Voice server bound'));
        }
        await this.refreshStatus();
      } catch (e) {
        this.serverError = e?.message || this.$t('Voice server bind failed');
      } finally {
        this.binding = false;
      }
    },
    async forgetToken() {
      await forgetSmartServer();
      this.server.token = '';
      this.serverForm.password = '';
      this.showServerForm = true;
      this.voiceStatus = null;
      this.serverError = '';
      this.statusError = '';
    },
    editServer() {
      this.serverForm.url = this.server.url;
      this.serverForm.login = this.server.login;
      this.serverForm.password = '';
      this.showServerForm = true;
    },
    async sessionExpired(message) {
      this.server.token = '';
      this.voiceStatus = null;
      this.showServerForm = true;
      this.serverError = message || this.$t('Voice session expired');
    },
    async refreshStatus() {
      if (!this.bound) return;
      this.loadingStatus = true;
      this.statusError = '';
      try {
        this.voiceStatus = await smartServerRequest('/api/voice/status');
      } catch (e) {
        if (e?.code === 'SESSION_EXPIRED') {
          await this.sessionExpired(e.message);
        } else {
          this.statusError = e?.message || this.$t('Voice status failed');
        }
      } finally {
        this.loadingStatus = false;
      }
    },
    async askText() {
      const text = this.commandText.trim();
      if (!text || this.sending) return;
      this.commandText = '';
      await this.sendCommand(text, 'text');
    },
    async sendCommand(text, source = 'text') {
      if (!this.bound) {
        this.serverError = this.$t('Voice bind server first');
        return;
      }
      this.interruptSpeech();
      this.sending = true;
      try {
        const result = await smartServerRequest('/api/voice/command', {
          method: 'POST',
          body: {text}
        });
        this.pushHistory(text, source, result);
        await this.speak(result.reply);
      } catch (e) {
        if (e?.code === 'SESSION_EXPIRED') {
          await this.sessionExpired(e.message);
        } else {
          const message = e?.message || this.$t('Voice command failed');
          this.pushHistory(text, source, {
            reply: message,
            intent: 'error',
            confidence: 0,
            executed: false
          });
          this.$store.commit('error', message);
        }
      } finally {
        this.sending = false;
      }
    },
    pushHistory(text, source, result) {
      this.history.unshift({
        id: `${Date.now()}-${Math.random()}`,
        text,
        source,
        reply: result.reply || '',
        intent: result.intent || 'unknown',
        confidence: result.confidence || 0,
        executed: !!result.executed,
        action: result.action || 'none',
        at: this.$moment().format('HH:mm:ss')
      });
      if (this.history.length > 12) {
        this.history.pop();
      }
    },
    chooseMimeType() {
      if (typeof window.MediaRecorder === 'undefined') return '';
      const candidates = [
        'audio/webm;codecs=opus',
        'audio/webm',
        'audio/ogg;codecs=opus',
        'audio/mp4'
      ];
      return candidates.find(type => window.MediaRecorder.isTypeSupported(type)) || '';
    },
    async startRecording() {
      if (this.pttDisabled) return;
      this.interruptSpeech();
      if (!navigator.mediaDevices?.getUserMedia || typeof window.MediaRecorder === 'undefined') {
        this.$store.commit('error', this.$t('Voice microphone unsupported'));
        return;
      }
      this.pttActive = true;
      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          audio: {
            channelCount: 1,
            echoCancellation: true,
            noiseSuppression: true,
            autoGainControl: true
          }
        });
        if (!this.pttActive) {
          stream.getTracks().forEach(track => track.stop());
          return;
        }
        const mime = this.chooseMimeType();
        const Recorder = window.MediaRecorder;
        const recorder = mime ? new Recorder(stream, {mimeType: mime}) : new Recorder(stream);
        this.mediaStream = stream;
        this.mediaRecorder = recorder;
        this.mediaChunks = [];
        recorder.ondataavailable = event => {
          if (event.data && event.data.size > 0) {
            this.mediaChunks.push(event.data);
          }
        };
        recorder.onstop = () => {
          this.finishRecording();
        };
        recorder.start();
        this.recording = true;
        this.recordingStartedAt = Date.now();
        this.recordTimeout = setTimeout(() => this.stopRecording(), 15000);
      } catch (e) {
        this.pttActive = false;
        this.cleanupRecorder();
        const message = e?.name === 'NotAllowedError'
          ? this.$t('Voice microphone denied')
          : this.$t('Voice microphone unavailable');
        this.$store.commit('error', message);
      }
    },
    stopRecording() {
      this.pttActive = false;
      if (this.recordTimeout) {
        clearTimeout(this.recordTimeout);
        this.recordTimeout = null;
      }
      if (this.mediaRecorder && this.mediaRecorder.state !== 'inactive') {
        this.mediaRecorder.stop();
      }
      this.recording = false;
    },
    async finishRecording() {
      const chunks = this.mediaChunks;
      const mime = this.mediaRecorder?.mimeType || 'audio/webm';
      const elapsed = Date.now() - this.recordingStartedAt;
      this.mediaChunks = [];
      this.cleanupRecorder();
      if (!chunks.length) return;
      if (elapsed < 300) {
        this.$store.commit('warning', this.$t('Voice recording too short'));
        return;
      }
      const blob = new Blob(chunks, {type: mime});
      if (blob.size < 600) {
        this.$store.commit('warning', this.$t('Voice recording too short'));
        return;
      }
      if (!this.bound) return;
      this.transcribing = true;
      try {
        const bytes = new Uint8Array(await blob.arrayBuffer());
        const extension = mime.includes('ogg') ? 'ogg' : (mime.includes('mp4') ? 'm4a' : 'webm');
        const text = await transcribeAudio({
          bytes,
          filename: `voice.${extension}`,
          contentType: mime
        });
        if (!text.trim()) {
          this.$store.commit('warning', this.$t('Voice speech not recognized'));
          return;
        }
        await this.sendCommand(text.trim(), 'voice');
      } catch (e) {
        if (e?.code === 'SESSION_EXPIRED') {
          await this.sessionExpired(e.message);
        } else {
          this.$store.commit('error', e?.message || this.$t('Voice recognition failed'));
        }
      } finally {
        this.transcribing = false;
      }
    },
    cleanupRecorder() {
      if (this.recordTimeout) {
        clearTimeout(this.recordTimeout);
        this.recordTimeout = null;
      }
      if (this.mediaStream) {
        this.mediaStream.getTracks().forEach(track => track.stop());
        this.mediaStream = null;
      }
      this.mediaRecorder = null;
      this.recording = false;
    },
    onPttDown(event) {
      if (event?.pointerType === 'mouse' && event.button !== 0) return;
      try {
        event.currentTarget?.setPointerCapture?.(event.pointerId);
      } catch {
        // pointer capture is best-effort
      }
      this.startRecording();
    },
    onPttUp() {
      if (this.recording || this.pttActive) {
        this.stopRecording();
      }
    },
    async speak(text) {
      if (!text || !this.ttsReady) return;
      this.cleanupAudio();
      const seq = ++this.ttsRequestSeq;
      this.ttsPending = true;
      try {
        const bytes = await synthesizeSpeech(text);
        if (seq !== this.ttsRequestSeq) return;
        if (!bytes?.length) return;
        const blob = new Blob([new Uint8Array(bytes)], {type: 'audio/wav'});
        const url = URL.createObjectURL(blob);
        const audio = new window.Audio(url);
        this.ttsUrl = url;
        this.ttsAudio = audio;
        audio.onplaying = () => {
          if (this.ttsAudio === audio) this.speaking = true;
        };
        audio.onended = () => {
          if (this.ttsAudio === audio) this.cleanupAudio();
        };
        audio.onerror = () => {
          if (this.ttsAudio === audio) this.cleanupAudio();
        };
        try {
          await audio.play();
          if (seq === this.ttsRequestSeq && this.ttsAudio === audio) {
            this.speaking = true;
          }
        } catch {
          if (this.ttsAudio === audio) this.cleanupAudio();
        }
      } catch (e) {
        if (e?.code === 'SESSION_EXPIRED') {
          await this.sessionExpired(e.message);
        }
      } finally {
        if (seq === this.ttsRequestSeq) this.ttsPending = false;
      }
    },
    cleanupAudio() {
      if (this.ttsAudio) {
        this.ttsAudio.onplaying = null;
        this.ttsAudio.onended = null;
        this.ttsAudio.onerror = null;
        this.ttsAudio.pause();
        this.ttsAudio = null;
      }
      if (this.ttsUrl) {
        URL.revokeObjectURL(this.ttsUrl);
        this.ttsUrl = null;
      }
      this.speaking = false;
    },
    interruptSpeech() {
      this.ttsRequestSeq += 1;
      this.ttsPending = false;
      this.cleanupAudio();
    },
    confidence(value) {
      return `${Math.round((value || 0) * 100)}%`;
    },
    sourceLabel(source) {
      return source === 'voice' ? this.$t('Voice source voice') : this.$t('Voice source text');
    }
  }
};
</script>

<template>
  <VSheet
    class="pa-4 mx-auto"
    color="transparent"
    max-width="1000"
  >
    <VCard class="mb-4">
      <template #title>
        <div class="d-flex align-center ga-2">
          <VIcon icon="mdi-cloud-link-outline"/>
          <span>{{ $t('Voice smart server') }}</span>
        </div>
      </template>
      <template #append>
        <VChip
          v-if="bound"
          color="success"
          variant="tonal"
          size="small"
          prepend-icon="mdi-link-variant"
        >
          {{ $t('Voice server linked') }}
        </VChip>
        <VBtn
          v-if="bound"
          icon="mdi-link-variant-off"
          variant="text"
          color="default"
          density="comfortable"
          :aria-label="$t('Voice forget binding')"
          :title="$t('Voice forget binding')"
          @click="forgetToken"
        />
      </template>
      <VCardText>
        <VAlert
          v-if="!bound"
          variant="tonal"
          color="info"
          density="compact"
          class="mb-4"
          :text="$t('Voice link server hint')"
        />
        <div
          v-if="!showServerForm"
          class="d-flex flex-wrap align-center ga-3"
        >
          <div class="text-body-1">
            <strong>{{ server.url }}</strong>
            <span class="text-medium-emphasis"> · {{ server.login }}</span>
          </div>
          <VSpacer/>
          <VBtn
            variant="tonal"
            prepend-icon="mdi-refresh"
            size="small"
            :loading="loadingStatus"
            :text="$t('Voice refresh status')"
            @click="refreshStatus"
          />
          <VBtn
            variant="tonal"
            prepend-icon="mdi-account-switch-outline"
            size="small"
            :text="$t('Voice relink server')"
            @click="editServer"
          />
        </div>
        <VForm
          v-else
          @submit.prevent="connectServer"
        >
          <VAlert
            v-if="serverError"
            variant="tonal"
            color="error"
            density="compact"
            class="mb-4"
            :text="serverError"
          />
          <VTextField
            v-model="serverForm.url"
            :label="$t('Voice server address')"
            placeholder="192.168.1.10:8000"
            prepend-inner-icon="mdi-server-outline"
            class="mb-3"
          />
          <VTextField
            v-model="serverForm.login"
            :label="$t('Login')"
            autocomplete="username"
            prepend-inner-icon="mdi-account-outline"
            class="mb-3"
          />
          <VTextField
            v-model="serverForm.password"
            type="password"
            :label="$t('Password')"
            autocomplete="current-password"
            prepend-inner-icon="mdi-lock-outline"
            class="mb-3"
          />
          <div class="d-flex ga-2">
            <VBtn
              type="submit"
              prepend-icon="mdi-link-variant"
              :loading="binding"
              :disabled="!serverForm.url || !serverForm.login || !serverForm.password"
              :text="$t('Voice link server')"
            />
            <VBtn
              v-if="server.url"
              variant="text"
              :text="$t('Cancel')"
              @click="showServerForm = false"
            />
          </div>
        </VForm>
      </VCardText>
    </VCard>

    <VCard>
      <template #title>
        <div class="d-flex align-center ga-2">
          <VIcon icon="mdi-microphone-outline"/>
          <span>{{ $t('Voice assistant') }}</span>
        </div>
      </template>
      <template #append>
        <VChip
          size="small"
          variant="tonal"
          :color="sttReady ? 'success' : 'warning'"
        >
          {{ $t('STT') }}: {{ sttReady ? $t('Available') : $t('Unavailable') }}
        </VChip>
        <VChip
          class="ml-2"
          size="small"
          variant="tonal"
          :color="ttsReady ? 'success' : 'warning'"
        >
          {{ $t('TTS') }}: {{ ttsReady ? $t('Available') : $t('Unavailable') }}
        </VChip>
      </template>
      <VCardText>
        <VAlert
          v-if="!bound"
          variant="tonal"
          color="warning"
          density="compact"
          class="mb-4"
          :text="$t('Voice bind server first')"
        />
        <VAlert
          v-if="statusError"
          variant="tonal"
          color="error"
          density="compact"
          class="mb-4"
          :text="statusError"
        />
        <VAlert
          v-if="bound && voiceStatus && !sttReady"
          variant="tonal"
          color="info"
          density="compact"
          class="mb-4"
          :text="$t('Voice text only fallback hint')"
        />

        <div class="d-flex flex-wrap ga-2 align-start">
          <VTextField
            v-model="commandText"
            class="flex-grow-1"
            :label="$t('Voice request')"
            :placeholder="$t('Voice placeholder')"
            prepend-inner-icon="mdi-message-text-outline"
            :disabled="!bound"
            @keyup.enter="askText"
          />
          <VBtn
            prepend-icon="mdi-send"
            :loading="sending"
            :disabled="!bound || !commandText.trim()"
            :text="$t('Ask')"
            @click="askText"
          />
        </div>

        <div class="d-flex flex-column align-center my-6">
          <VBtn
            icon="mdi-microphone"
            size="x-large"
            rounded="circle"
            height="84"
            width="84"
            :color="recording ? 'red' : 'primary'"
            :variant="recording ? 'flat' : 'tonal'"
            :disabled="pttDisabled"
            :loading="transcribing"
            :class="{'voice-recording': recording}"
            :aria-label="$t('Voice hold to talk')"
            @pointerdown.prevent="onPttDown"
            @pointerup.prevent="onPttUp"
            @pointercancel.prevent="onPttUp"
            @keydown.space.prevent="startRecording"
            @keyup.space.prevent="onPttUp"
            @contextmenu.prevent
          />
          <div class="text-body-2 text-medium-emphasis mt-3 text-center">
            {{ pttHint }}
          </div>
          <div
            v-if="speaking || ttsPending"
            class="voice-playback d-flex flex-wrap align-center justify-center ga-3 mt-4 px-4 py-2 rounded-pill"
            role="status"
            aria-live="polite"
          >
            <div
              class="voice-equalizer"
              :class="{'voice-equalizer--active': speaking}"
              aria-hidden="true"
            >
              <span
                v-for="bar in 5"
                :key="bar"
                :style="{animationDelay: `${(bar - 1) * 0.12}s`}"
              />
            </div>
            <span class="text-body-2">
              {{ speaking ? $t('Voice speaking') : $t('Voice synthesizing') }}
            </span>
            <VBtn
              prepend-icon="mdi-stop"
              size="small"
              variant="tonal"
              color="primary"
              :text="$t('Voice interrupt speech')"
              :aria-label="$t('Voice interrupt speech')"
              :title="$t('Voice interrupt speech')"
              @click="interruptSpeech"
            />
          </div>
        </div>

        <div
          v-if="history.length"
          class="mt-2"
        >
          <div class="text-subtitle-2 mb-2">
            {{ $t('Voice history') }}
          </div>
          <VCard
            v-for="item in history"
            :key="item.id"
            class="mb-2"
            variant="tonal"
            :color="item.intent === 'error' ? 'error' : (item.executed ? 'success' : 'default')"
          >
            <VCardText class="py-3">
              <div class="d-flex align-center flex-wrap ga-2 text-caption mb-1">
                <VChip
                  size="x-small"
                  variant="flat"
                  :color="item.source === 'voice' ? 'primary' : 'secondary'"
                >
                  {{ sourceLabel(item.source) }}
                </VChip>
                <span class="font-weight-medium">{{ item.text }}</span>
                <VSpacer/>
                <span class="opacity-70">{{ item.at }}</span>
              </div>
              <div class="text-body-1">
                {{ item.reply }}
              </div>
              <div class="text-caption opacity-70 mt-1">
                {{ $t('Intent') }}: {{ item.intent }}
                · {{ $t('Confidence') }}: {{ confidence(item.confidence) }}
                <span v-if="item.executed"> · {{ $t('Executed') }}</span>
              </div>
            </VCardText>
          </VCard>
        </div>
      </VCardText>
    </VCard>
  </VSheet>
</template>

<style scoped>
.voice-playback {
  border: 1px solid rgba(var(--v-border-color), var(--v-border-opacity));
  background: rgba(var(--v-theme-primary), 0.08);
}

.voice-equalizer {
  display: inline-flex;
  align-items: center;
  gap: 3px;
  height: 22px;
}

.voice-equalizer span {
  display: block;
  width: 3px;
  height: 8px;
  border-radius: 3px;
  background: rgb(var(--v-theme-primary));
  opacity: 0.45;
}

.voice-equalizer--active span {
  opacity: 1;
  animation: voice-equalizer 0.85s ease-in-out infinite;
}

@keyframes voice-equalizer {
  0%, 100% {
    transform: scaleY(0.45);
  }
  50% {
    transform: scaleY(2.4);
  }
}

@media (prefers-reduced-motion: reduce) {
  .voice-equalizer--active span {
    animation: none;
    transform: scaleY(1.4);
  }
}

.voice-recording {
  animation: voice-pulse 1.2s ease-in-out infinite;
}

@keyframes voice-pulse {
  0%, 100% {
    box-shadow: 0 0 0 0 rgba(211, 47, 47, 0.45);
  }
  50% {
    box-shadow: 0 0 0 14px rgba(211, 47, 47, 0);
  }
}
</style>
