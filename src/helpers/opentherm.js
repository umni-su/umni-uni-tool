function toNumber(value, fallback = 0) {
  if (value === undefined || value === null || value === '') return fallback
  const number = Number(value)
  return Number.isFinite(number) ? number : fallback
}

function buildFault({
  active,
  diagnostic,
  code,
  faults,
  resetAvailable,
  resetPending,
  resetResult
}) {
  const details = faults && typeof faults === 'object' ? faults : {}
  const hasFault = !!active || !!details.active
  const faultCode = code === undefined || code === null || code === ''
    ? toNumber(details.oem_fault_code, 0)
    : toNumber(code, 0)

  return {
    active: hasFault,
    code: faultCode,
    diagnosticCode: toNumber(details.oem_diagnostic_code, 0),
    diagnostic: !!diagnostic || !!details.diagnostic,
    serviceRequest: !!details.service_request,
    lowWaterPressure: !!details.low_water_pressure,
    gasFlameFault: !!details.gas_flame_fault,
    airPressureFault: !!details.air_pressure_fault,
    waterOverTemp: !!details.water_over_temp,
    canReset: !!resetAvailable && details.can_reset !== false,
    resetAvailable: !!resetAvailable,
    resetPending: !!resetPending,
    resetResult: typeof resetResult === 'string' ? resetResult : 'none'
  }
}

/** Нормализовать ошибку из ответа POST /api/state (capability opentherm). */
export function openthermFaultFromState(state) {
  const data = state && typeof state === 'object' ? state : {}
  return buildFault({
    active: data.is_fault,
    diagnostic: data.diagnostic,
    code: data.fault_code,
    faults: data.faults,
    resetAvailable: data.reset_available !== undefined ? !!data.reset_available : true,
    resetPending: data.reset_pending,
    resetResult: data.reset_result
  })
}

/** Нормализовать ошибку из полей композитной карточки ot:panel. */
export function openthermFaultFromFields(fields) {
  const source = fields && typeof fields === 'object' ? fields : {}
  const value = name => source[name]?.value
  return buildFault({
    active: value('is_fault'),
    diagnostic: value('diagnostic'),
    code: value('fault_code'),
    faults: value('faults'),
    resetAvailable: source.reset_available ? !!value('reset_available') : true,
    resetPending: value('reset_pending'),
    resetResult: value('reset_result')
  })
}

/** Ключ i18n для причины результата сброса ошибки. */
export function resetReasonKey(reason) {
  switch (reason) {
    case 'ok':
      return 'Boiler error reset'
    case 'no_fault':
      return 'No active boiler fault'
    case 'remote_reset_disabled':
      return 'Remote reset is disabled by the boiler'
    case 'failed':
      return 'Boiler did not confirm reset'
    case 'none':
      return 'Reset was not sent'
    default:
      return 'Operation failed'
  }
}
