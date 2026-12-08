export const CRON_MAX_RULES = 16
export const CRON_MAX_ACTIONS = 8
export const CRON_NAME_MAX_BYTES = 23
export const CRON_EXPR_MAX_BYTES = 31

const FIELDS = [
  { key: 'minute', labelKey: 'Cron field minute', min: 0, max: 59 },
  { key: 'hour', labelKey: 'Cron field hour', min: 0, max: 23 },
  { key: 'dom', labelKey: 'Cron field day of month', min: 1, max: 31 },
  { key: 'month', labelKey: 'Cron field month', min: 1, max: 12 },
  { key: 'dow', labelKey: 'Cron field day of week', min: 0, max: 7 }
]

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']

function normalizeValue(def, value) {
  return def.key === 'dow' && value === 7 ? 0 : value
}

export function utf8Length(value) {
  return new Blob([value]).size
}

function parseField(raw, def) {
  const values = new Set()
  let any = false
  let step = null

  for (const segment of raw.split(',')) {
    if (!segment) return null

    if (segment[0] === '*') {
      let fieldStep = 1
      if (segment[1] === '/') {
        const parsed = Number(segment.slice(2))
        if (!Number.isInteger(parsed) || parsed < 1 || parsed > def.max - def.min + 1) return null
        fieldStep = parsed
      } else if (segment.length > 1) {
        return null
      }

      for (let value = def.min; value <= def.max; value += fieldStep) {
        values.add(normalizeValue(def, value))
      }
      any = true
      step = fieldStep
      continue
    }

    const match = /^(\d+)(?:-(\d+))?(?:\/(\d+))?$/.exec(segment)
    if (!match) return null

    const start = Number(match[1])
    const stop = match[2] !== undefined ? Number(match[2]) : start
    const fieldStep = match[3] !== undefined ? Number(match[3]) : 1

    if (start < def.min || start > def.max || stop < def.min || stop > def.max || stop < start) return null
    if (fieldStep < 1 || fieldStep > def.max - def.min + 1) return null

    for (let value = start; value <= stop; value += fieldStep) {
      values.add(normalizeValue(def, value))
    }
  }

  return { values, any, step }
}

export function parseCron(expr) {
  if (typeof expr !== 'string') return null
  const trimmed = expr.trim()
  if (!trimmed || utf8Length(trimmed) > CRON_EXPR_MAX_BYTES) return null

  const parts = trimmed.split(/\s+/)
  if (parts.length !== FIELDS.length) return null

  const parsed = {}
  for (let i = 0; i < FIELDS.length; i++) {
    const field = parseField(parts[i], FIELDS[i])
    if (!field) return null
    parsed[FIELDS[i].key] = field
  }
  return parsed
}

export function isValidCron(expr) {
  return parseCron(expr) !== null
}

function sortedValues(field) {
  return [...field.values].sort((a, b) => a - b)
}

function isFull(field, def) {
  if (def.key === 'dow') return field.values.size >= 7
  return field.values.size >= def.max - def.min + 1
}

function isAny(field, def) {
  return isFull(field, def)
}

function isConsecutive(values) {
  if (values.length < 2) return true
  for (let i = 1; i < values.length; i++) {
    if (values[i] !== values[i - 1] + 1) return false
  }
  return true
}

function compressRanges(values) {
  if (!values.length) return ''
  const parts = []
  let start = values[0]
  let previous = values[0]

  for (let i = 1; i <= values.length; i++) {
    const value = values[i]
    if (value === previous + 1) {
      previous = value
      continue
    }
    parts.push(start === previous ? `${start}` : `${start}-${previous}`)
    start = value
    previous = value
  }
  return parts.join(',')
}

function formatDow(values, t) {
  const names = values.map(value => t(WEEKDAYS[value]))
  if (names.length === 1) {
    return names[0]
  }
  if (isConsecutive(values)) {
    return `${names[0]}–${names[names.length - 1]}`
  }
  return names.join(', ')
}

function formatMonth(values, t) {
  return values.map(value => t(MONTHS[value - 1])).join(', ')
}

function formatField(field, def, t) {
  if (isAny(field, def)) return t('Cron any')
  if (isFull(field, def) && field.step > 1) return `*/${field.step}`

  const values = sortedValues(field)
  if (def.key === 'dow') return formatDow(values, t)
  if (def.key === 'month') return formatMonth(values, t)
  return compressRanges(values)
}

function sameSet(values, expected) {
  return values.length === expected.length && values.every((value, index) => value === expected[index])
}

function formatTime(hour, minute) {
  return `${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}`
}

/**
 * Human readable cron preview.
 * Keeps the same subset of cron syntax as the firmware:
 * `*`, `number`, `a-b`, `* /n`, `a-b/n`, comma separated lists.
 */
export function describeCron(expr, t) {
  const fields = parseCron(expr)
  if (!fields) {
    return { valid: false, summary: '', fields: [] }
  }

  const minute = fields.minute
  const hour = fields.hour
  const dom = fields.dom
  const month = fields.month
  const dow = fields.dow

  const minuteValues = sortedValues(minute)
  const hourValues = sortedValues(hour)
  const domValues = sortedValues(dom)
  const monthValues = sortedValues(month)
  const dowValues = sortedValues(dow)

  const minuteAny = isAny(minute, FIELDS[0])
  const hourAny = isAny(hour, FIELDS[1])
  const domAny = isAny(dom, FIELDS[2])
  const monthAny = isAny(month, FIELDS[3])
  const dowAny = isAny(dow, FIELDS[4])

  const minuteSingle = !minuteAny && minuteValues.length === 1
  const hourSingle = !hourAny && hourValues.length === 1
  const time = minuteSingle && hourSingle
    ? formatTime(hourValues[0], minuteValues[0])
    : null

  let summary = null

  if (minuteAny && hourAny && domAny && monthAny && dowAny) {
    summary = t('Cron every minute')
  } else if (minute.any && minute.step > 1 && hourAny && domAny && monthAny && dowAny) {
    summary = t('Cron every n minutes', { n: minute.step })
  } else if (minuteSingle && hour.any && hour.step > 1 && domAny && monthAny && dowAny) {
    summary = t('Cron every n hours', { n: hour.step, minute: minuteValues[0] })
  } else if (minuteSingle && hourSingle && domAny && monthAny && dowAny) {
    summary = t('Cron every day at', { time })
  } else if (minuteSingle && hourSingle && domAny && monthAny && sameSet(dowValues, [1, 2, 3, 4, 5])) {
    summary = t('Cron weekdays at', { time })
  } else if (minuteSingle && hourSingle && domAny && monthAny && sameSet(dowValues, [0, 6])) {
    summary = t('Cron weekends at', { time })
  } else if (minuteSingle && hourSingle && domAny && monthAny && !dowAny) {
    summary = t('Cron on days at', { days: formatDow(dowValues, t), time })
  } else if (minuteSingle && hourSingle && domValues.length === 1 && !dom.any && monthAny && dowAny) {
    summary = t('Cron on day of month at', { day: domValues[0], time })
  } else if (minuteSingle && hourSingle && domValues.length === 1 && !dom.any && monthValues.length === 1 && !month.any && dowAny) {
    summary = t('Cron on date at', {
      date: `${domValues[0]} ${t(MONTHS[monthValues[0] - 1])}`,
      time
    })
  } else if (minuteSingle && hourAny && domAny && monthAny && dowAny) {
    summary = t('Cron every hour at', { minute: minuteValues[0] })
  }

  if (!summary) {
    summary = t('Cron schedule')
  }

  return {
    valid: true,
    summary,
    fields: FIELDS.map(def => ({
      key: def.key,
      label: t(def.labelKey),
      value: formatField(fields[def.key], def, t)
    }))
  }
}
