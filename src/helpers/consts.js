export const CONSTS_MAX = 20
export const CONST_NAME_MAX_BYTES = 23
export const CONST_DESC_MAX_BYTES = 47
export const CONST_UNIT_MAX_BYTES = 7

const NAME_RE = /^[A-Za-z_][A-Za-z0-9_]*$/

export function utf8Length(value) {
  return new Blob([value ?? '']).size
}

export function isValidConstName(name) {
  const value = (name || '').trim()
  return NAME_RE.test(value) && utf8Length(value) <= CONST_NAME_MAX_BYTES
}

export function constStep(item) {
  const step = Number(item?.step)
  return Number.isFinite(step) && step > 0 ? step : 1
}

export function parseConstInput(value) {
  if (value === '' || value === null || value === undefined) return null
  const number = Number(value)
  return Number.isFinite(number) ? number : null
}
