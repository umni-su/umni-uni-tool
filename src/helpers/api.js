import {storage} from '@/store/devices/device_store.js';
import {invoke} from '@tauri-apps/api/core';

// Базовые настройки (axios больше не нужен)
export const API = '/api/'

// Извлекаем host (IP) из URL устройства


// Использовать admin-HMAC вместо Bearer (Bearer остаётся при USE_HMAC = false)
export const USE_HMAC = true
export const ADMIN_ID = 'admin'

export function hostOf(url) {
  try {
    return new URL(url).hostname
  } catch {
    return null
  }
}

// Подбираем токен устройства по его IP/хостнейму
export async function tokenFor(url) {
  const host = hostOf(url)
  if (!host) return null
  try {
    const devices = await storage.loadSavedDevices()
    const device = devices.find(d => d.ip === host || d.hostname === host)
    return device?.token || null
  } catch (e) {
    console.error('tokenFor error:', e)
    return null
  }
}

// Поля авторизации для invoke: HMAC-ключ либо Bearer-заголовок
export async function authFields(url) {
  const token = await tokenFor(url)
  if (!token) return {}
  if (USE_HMAC) return { hmacKey: token, hmacId: ADMIN_ID }
  return { headers: { Authorization: `Bearer ${token}` } }
}

// Bearer-заголовок для endpoint'ов, которые не принимают admin-HMAC
// (например, /api/storage/* из um_backup).
export function bearerHeaders(token) {
  return token ? { Authorization: `Bearer ${token}` } : {}
}

/**
 *
 * @param method
 * @param url
 * @param body
 * @param commit
 * @param headers
 * @param silent Not raise connection error
 * @param guard Optional callback; false means the request belongs to a device
 *              that is no longer active, so global state must not be changed.
 * @returns {Promise<unknown>}
 */
export async function secureApiRequest(
  method,
  url,
  body = null,
  commit = null,
  headers = undefined,
  silent= false,
  guard = null) {
  const isCurrent = () => typeof guard !== 'function' || guard()

  if(commit && isCurrent()){
    commit('setLoading', true, {root:true})
    commit('deviceRequestErrorOff', null, {root:true})
    commit('resetAppError', null,{root:true})
  }
  try {
    // Авторизация: явно переданные заголовки или HMAC/Bearer по IP устройства из URL
    const auth = headers === undefined ? await authFields(url) : { headers }
    // Rust-команда сама вернет готовый объект, если ответ — JSON
    // Если произойдет сетевая ошибка или IP запрещен — выкинет exception
    const res = await invoke('secure_request', {
      payload: { url, method, body, ...auth }
    })
    if(res.error === 'Unauthorized') {
      const unAuthError  = new Error(res.error)
      unAuthError.status = 401
      unAuthError.message = res.error
      if(!isCurrent()) {
        unAuthError.stale = true
      } else if(commit) {
        commit('setAuthenticated', false, {root:true})
      }
      throw unAuthError
    }
    if(res.success && isCurrent() && commit) {
      commit('setAuthenticated', true, {root:true})
    }
    return res
  } catch (error) {
    // 401 не оборачиваем: выше (LoginPage) важно отличить его от сетевой ошибки
    if(error?.status === 401) {
      throw error
    }

    const message = typeof error === 'string'
      ? error
      : (error?.message || String(error))
    const customError = new Error(message)
    customError.code = 500
    customError.cause = error
    customError.stale = !isCurrent()
    console.error(`Secure Request Error [${method}] ${url}:`, error)
    if(commit && isCurrent()){
      if(! silent){
        commit('setAppError', customError, {root:true})
        commit('deviceRequestErrorOn', null,{root:true})
      }
    }
    throw customError
  } finally {
    if(commit && isCurrent()){
      commit('setLoading', false, {root:true})
    }
  }
}
