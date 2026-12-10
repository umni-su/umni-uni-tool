#!/usr/bin/env node
// Copies Tauri/Gradle Android artifacts to stable, versioned names.
//
// Usage:
//   node scripts/collect-android-bundles.mjs apk
//   node scripts/collect-android-bundles.mjs aab
//   node scripts/collect-android-bundles.mjs all
//
// Result:
//   src-tauri/target/release/bundle/android/
//     umni-uni-tool_1.2.0_android_arm64-v8a.apk
//     umni-uni-tool_1.2.0_android_armeabi-v7a.apk
//     umni-uni-tool_1.2.0_android_universal.apk
//     umni-uni-tool_1.2.0_android_universal.aab
//
// The app version is read from package.json. Keep it as the single source of
// truth: src-tauri/tauri.conf.json points at the same file.

import { execFileSync } from 'node:child_process'
import {
  copyFileSync,
  existsSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  statSync,
} from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const pkg = JSON.parse(readFileSync(path.join(root, 'package.json'), 'utf8'))
const version = pkg.version

const ABI_BY_FLAVOR = {
  universal: 'universal',
  arm64: 'arm64-v8a',
  arm: 'armeabi-v7a',
  x86: 'x86',
  x86_64: 'x86_64',
}

// Phones only: 64-bit ARM plus the 32-bit ARM fallback for old devices.
// Keep x86/x86_64 out even if an old Gradle output dir is still lying around.
const RELEASED_ABIS = new Set(['arm64-v8a', 'armeabi-v7a', 'universal'])

function detectRepoName() {
  try {
    const url = execFileSync('git', ['remote', 'get-url', 'origin'], {
      cwd: root,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
    }).trim()
    const name = url.replace(/\.git$/i, '').split(/[\\/]/).pop()
    if (name) return name
  } catch {
    // Not a git checkout or no origin. Fall back to the public project name.
  }
  return 'umni-uni-tool'
}

function flavorToAbi(flavor) {
  const key = flavor.replace(/Release$/i, '').toLowerCase()
  return ABI_BY_FLAVOR[key] ?? key
}

function findFiles(dir, extension) {
  if (!existsSync(dir)) return []

  const found = []
  for (const entry of readdirSync(dir)) {
    const fullPath = path.join(dir, entry)
    const stat = statSync(fullPath)
    if (stat.isDirectory()) {
      found.push(...findFiles(fullPath, extension))
    } else if (entry.toLowerCase().endsWith(extension)) {
      found.push(fullPath)
    }
  }
  return found
}

function collect(kind) {
  const outputs = path.join(root, 'src-tauri', 'gen', 'android', 'app', 'build', 'outputs')
  const artifacts = []

  if (kind === 'apk' || kind === 'all') {
    const apkRoot = path.join(outputs, 'apk')
    if (existsSync(apkRoot)) {
      for (const flavor of readdirSync(apkRoot)) {
        const releaseDir = path.join(apkRoot, flavor, 'release')
        for (const file of findFiles(releaseDir, '.apk')) {
          artifacts.push({ src: file, abi: flavorToAbi(flavor), extension: 'apk' })
        }
      }
    }
  }

  if (kind === 'aab' || kind === 'all') {
    const bundleRoot = path.join(outputs, 'bundle')
    if (existsSync(bundleRoot)) {
      for (const flavor of readdirSync(bundleRoot)) {
        const flavorDir = path.join(bundleRoot, flavor)
        if (!existsSync(flavorDir) || !statSync(flavorDir).isDirectory()) continue
        for (const file of findFiles(flavorDir, '.aab')) {
          artifacts.push({ src: file, abi: flavorToAbi(flavor), extension: 'aab' })
        }
      }
    }
  }

  return artifacts.filter((artifact) => RELEASED_ABIS.has(artifact.abi))
}

const repoName = detectRepoName()
const kind = (process.argv[2] || 'all').toLowerCase()
const artifacts = collect(kind)
const outDir = path.join(root, 'src-tauri', 'target', 'release', 'bundle', 'android')

if (artifacts.length === 0) {
  console.error(
    `No Android ${kind === 'all' ? 'APK/AAB' : kind.toUpperCase()} artifacts found under ` +
      `src-tauri/gen/android/app/build/outputs. Did the Tauri build succeed?`,
  )
  process.exitCode = 1
} else {
  // Keep APK and AAB side by side: running android:apk must not delete a
  // previously collected AAB (and vice versa). Same-version files are simply
  // overwritten.
  mkdirSync(outDir, { recursive: true })

  const copied = []
  for (const artifact of artifacts) {
    const destName = `${repoName}_${version}_android_${artifact.abi}.${artifact.extension}`
    const dest = path.join(outDir, destName)
    copyFileSync(artifact.src, dest)
    copied.push(dest)
  }

  console.log(`Collected ${copied.length} Android artifact(s) for ${repoName} ${version}:`)
  for (const file of copied) {
    const sizeMb = (statSync(file).size / 1024 / 1024).toFixed(1)
    console.log(`  ${path.relative(root, file)}  ${sizeMb} MB`)
  }
}
