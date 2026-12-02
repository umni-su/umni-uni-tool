function normalizeHostname(hostname) {
  return hostname ? hostname.replace(/\.local\.?$/, '') : null
}

/**
 * Source hostname of a syslog payload (the object stored in syslog.messages[].data).
 */
export function payloadHostname(payload) {
  return normalizeHostname(payload?.hostname || payload?.data?.device)
}

/**
 * Source hostname of a full syslog message ({id, data: payload, timestamp}).
 */
export function messageHostname(message) {
  return normalizeHostname(message?.data?.hostname || message?.data?.data?.device)
}

export function activeDeviceHostname(device) {
  return normalizeHostname(device?.hostname)
}
