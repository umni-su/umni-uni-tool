#!/usr/bin/env node
// Removes stale Gradle outputs before a release build, so collect-android-bundles
// never copies an artifact from a previous run.
//
// Usage:
//   node scripts/prepare-android-build.mjs apk
//   node scripts/prepare-android-build.mjs aab

import { rmSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const outputs = path.join(root, 'src-tauri', 'gen', 'android', 'app', 'build', 'outputs')
const kind = (process.argv[2] || 'all').toLowerCase()
const targets = kind === 'apk' ? ['apk'] : kind === 'aab' ? ['bundle'] : ['apk', 'bundle']

for (const target of targets) {
  rmSync(path.join(outputs, target), {
    recursive: true,
    force: true,
    maxRetries: 5,
    retryDelay: 100,
  })
}
