import { fileURLToPath, URL } from 'node:url'
import { defineConfig } from 'vite'
import vue from '@vitejs/plugin-vue'
import vueDevTools from 'vite-plugin-vue-devtools'

const host = process.env.TAURI_DEV_HOST

// @mdi/font emits eot/ttf/woff/woff2. WebView2 and Android WebView both support
// woff2, so the legacy eot/ttf files are dead weight. Keep woff as a fallback
// and leave the CSS untouched: browsers pick woff2 first and never request the
// removed files. Dev mode is not affected.
function mdiDropLegacyFonts() {
  return {
    name: 'mdi-drop-legacy-fonts',
    generateBundle(_options, bundle) {
      for (const fileName of Object.keys(bundle)) {
        if (/materialdesignicons-webfont-.*\.(eot|ttf)$/i.test(fileName)) {
          delete bundle[fileName]
        }
      }
    },
  }
}

export default defineConfig({
  // prevent vite from obscuring rust errors
  clearScreen: false,
  plugins: [
    vue(),
    mdiDropLegacyFonts(),
    vueDevTools(),
  ],
  resolve: {
    alias: {
      '@': fileURLToPath(new URL('./src', import.meta.url)),
    },
  },
  server: {
    // make sure this port matches the devUrl port in tauri.conf.json file
    port: 8080,
    // Tauri expects a fixed port, fail if that port is not available
    strictPort: true,
    // if the host Tauri is expecting is set, use it
    host: host || false,
    hmr: host
      ? {
        protocol: 'ws',
        host,
        port: 1421,
      }
      : undefined,

    watch: {
      // tell vite to ignore watching `src-tauri`
      ignored: ['**/src-tauri/**'],
    },
  },
  // Env variables starting with the item of `envPrefix` will be exposed in tauri's source code through `import.meta.env`.
  envPrefix: ['VITE_', 'TAURI_'],
  build: {
    // Tauri uses Chromium on Windows and WebKit on macOS and Linux
    target: 'es2020',
    // don't minify for debug builds
    minify: !process.env.TAURI_ENV_DEBUG ? 'esbuild' : false,
    // produce sourcemaps for debug builds
    sourcemap: !!process.env.TAURI_ENV_DEBUG,
  },
})
