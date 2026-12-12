export const DASHBOARD_PAGES_MAX = 4
export const DASHBOARD_CARDS_MAX = 12
export const DASHBOARD_TITLE_MAX_BYTES = 47
export const DASHBOARD_ICON_MAX_BYTES = 23

const ICON_RE = /^[a-z0-9-]*$/

/** Пресеты ширины: cols (мобильный) / md (desktop). */
export const LAYOUTS = [
  {value: 'full', title: '12/12', cols: 12, md: 12},
  {value: 'two-thirds', title: '12/8', cols: 12, md: 8},
  {value: 'three-quarters', title: '12/9', cols: 12, md: 9},
  {value: 'half', title: '12/6', cols: 12, md: 6},
  {value: 'third', title: '12/4', cols: 12, md: 4},
  {value: 'quarter', title: '12/3', cols: 12, md: 3},
  {value: 'half-xs', title: '6/6', cols: 6, md: 6}
]

export const LAYOUT_MAP = LAYOUTS.reduce((acc, item) => {
  acc[item.value] = item
  return acc
}, {})

export const WIDGETS = ['auto', 'slider', 'input', 'switch', 'stat']

export const PANEL_SRC = 'ot:panel'
export const PANEL_WIDGET = 'panel'

export const DEFAULT_ICONS = {
  const: 'tune-variant',
  ot: 'thermometer'
}

export function srcKind(src) {
  return String(src || '').startsWith('ot:') ? 'ot' : 'const'
}

export function srcRef(src) {
  return String(src || '').replace(/^(const|ot):/, '')
}

export function iconOf(card) {
  const icon = card?.icon || DEFAULT_ICONS[srcKind(card?.src)]
  return `mdi-${icon || 'shape-outline'}`
}

export function layoutOf(card) {
  return LAYOUT_MAP[card?.layout] || LAYOUT_MAP.full
}

export function utf8Length(value) {
  return new Blob([value ?? '']).size
}

export function isValidIcon(icon) {
  const value = (icon || '').trim()
  return ICON_RE.test(value) && utf8Length(value) <= DASHBOARD_ICON_MAX_BYTES
}

export function isValidSrc(src) {
  const value = String(src || '')
  if (value.startsWith('const:')) {
    const name = value.slice(6)
    return /^[A-Za-z_][A-Za-z0-9_]*$/.test(name) && name.length <= 23
  }
  if (value.startsWith('ot:')) {
    return /^[a-z0-9_]{1,30}$/.test(value.slice(3))
  }
  return false
}

/** Числовое значение для плитки (bool переводит компонент через i18n). */
export function formatNumber(state, digits = 3) {
  const value = Number(state?.value)
  if (!Number.isFinite(value)) return '—'
  const rounded = Number(value.toFixed(digits))
  return state.unit ? `${rounded} ${state.unit}` : String(rounded)
}
