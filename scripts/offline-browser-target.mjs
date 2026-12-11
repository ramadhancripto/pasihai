const LOOPBACK_HOSTS = new Set(['localhost', '127.0.0.1'])
const RESOURCE_HOST = 'raw.githubusercontent.com'

export function resolveLoopbackHttpUrl(value, label = 'app') {
  let url
  try {
    url = new URL(value)
  } catch {
    throw new Error(`${label} URL must be an absolute loopback URL`)
  }
  if (!['http:', 'https:'].includes(url.protocol) || !LOOPBACK_HOSTS.has(url.hostname)
    || url.username || url.password) {
    throw new Error(`${label} URL must use loopback and must not contain credentials`)
  }
  return url
}

/** Validate the browser test's network boundary without launching a browser. */
export function resolveOfflineBrowserTargets({ appUrl, resourceUrl }) {
  const app = resolveLoopbackHttpUrl(appUrl)
  let resource
  try {
    resource = new URL(resourceUrl)
  } catch {
    throw new Error('fixture URL must be an absolute HTTPS URL')
  }
  if (resource.protocol !== 'https:' || resource.hostname !== RESOURCE_HOST
    || resource.username || resource.password) {
    throw new Error(`fixture must be unauthenticated HTTPS on ${RESOURCE_HOST}`)
  }

  return {
    appOrigin: app.origin,
    resourceOrigin: resource.origin,
    allowedOrigins: new Set([app.origin, resource.origin]),
  }
}
