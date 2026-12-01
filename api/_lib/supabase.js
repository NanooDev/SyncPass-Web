export const SUPABASE_URL =
  process.env.SUPABASE_URL || 'https://nxbsqkpnkawbkdksmnym.supabase.co'

export class SupabaseUnavailableError extends Error {
  constructor(message, statusCode = 503) {
    super(message)
    this.name = 'SupabaseUnavailableError'
    this.statusCode = statusCode
  }
}

export function getSupabaseKey() {
  return process.env.SUPABASE_KEY || ''
}

export function supabaseHeaders(extra = {}) {
  const key = getSupabaseKey()
  if (!key) {
    throw new SupabaseUnavailableError('SUPABASE_KEY no configurada en las variables de entorno del servidor', 503)
  }
  return {
    apikey: key,
    Authorization: `Bearer ${key}`,
    'Content-Type': 'application/json',
    ...extra,
  }
}

export async function supabaseFetch(url, options = {}, timeoutMs = 8000) {
  const signals = [AbortSignal.timeout(timeoutMs)]
  if (options.signal) signals.push(options.signal)
  const signal = typeof AbortSignal.any === 'function' ? AbortSignal.any(signals) : signals[0]
  try {
    return await fetch(url, { ...options, signal })
  } catch (err) {
    const code = err?.cause?.code || err?.code || ''
    const rawMsg = err instanceof Error ? err.message : String(err)
    const isTimeout = err?.name === 'TimeoutError' || err?.name === 'AbortError' || code === 'ETIMEDOUT'
    const reason =
      code === 'ENOTFOUND'
        ? 'Base de datos Supabase inaccesible por DNS (el proyecto puede estar pausado).'
        : isTimeout
          ? 'Tiempo de espera agotado al conectar con Supabase.'
          : `No se pudo conectar con Supabase (${code || rawMsg}).`
    throw new SupabaseUnavailableError(reason, 503)
  }
}

export function respondWithApiError(res, err, fallbackMessage, useSuccessKey = false) {
  const status = err instanceof SupabaseUnavailableError ? err.statusCode : (err?.statusCode || 500)
  const mensaje = err instanceof Error && err.message ? err.message : fallbackMessage
  const body = useSuccessKey ? { success: false, mensaje } : { exito: false, mensaje }
  res.status(status).json(body)
}

export function requireSupabaseConfigured(res) {
  if (!getSupabaseKey()) {
    res.status(503).json({
      exito: false,
      mensaje: 'Servicio de base de datos no configurado en el servidor (SUPABASE_KEY faltante)',
    })
    return false
  }
  return true
}
