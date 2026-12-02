import crypto from 'node:crypto'
import { applyCors, normalizeRoles, signSessionJwt, validateGatewaySecret } from './_lib/auth.js'
import {
  SUPABASE_URL,
  SupabaseUnavailableError,
  getSupabaseKey,
  respondWithApiError,
  supabaseFetch,
  supabaseHeaders,
} from './_lib/supabase.js'

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

function mapDbRole(rol) {
  const normalized = normalizeRoles([rol])
  return normalized[0] || 'attendee'
}

function mapRoleToDb(role) {
  switch (String(role || '').toLowerCase()) {
    case 'admin':
    case 'administrador':
      return 'administrador'
    case 'coordinator':
    case 'docente':
      return 'docente'
    case 'volunteer':
    case 'voluntario':
    case 'estudiante_voluntario':
      return 'estudiante_voluntario'
    default:
      return 'beneficiario'
  }
}

async function lookupRoleInDatabase(email) {
  if (!getSupabaseKey() || !email) return null
  const res = await supabaseFetch(
    `${SUPABASE_URL}/rest/v1/usuario?correo=eq.${encodeURIComponent(email)}&select=id_usuario,nombre,correo,rol,activo`,
    { headers: supabaseHeaders() },
  )
  if (!res.ok) {
    if (res.status >= 500) {
      throw new SupabaseUnavailableError('No se pudo verificar el rol de usuario en Supabase.', 503)
    }
    return null
  }
  const rows = await res.json()
  if (!Array.isArray(rows) || !rows[0]) return null
  return rows[0]
}

async function handleLogin(req, res, body) {
  const email = (String(body.email || '').trim() || String(body.username || '').trim()).toLowerCase()
  const password = String(body.password || '')

  if (!email || !EMAIL_REGEX.test(email) || !password || password.length < 6) {
    res.status(400).json({
      success: false,
      mensaje: 'Credenciales inválidas: ingresa un correo válido y contraseña (mín. 6 caracteres).',
    })
    return
  }

  const key = getSupabaseKey()
  if (!key) {
    res.status(503).json({
      success: false,
      mensaje: 'Servicio de autenticación no configurado en el servidor (SUPABASE_KEY faltante).',
    })
    return
  }

  const authRes = await supabaseFetch(`${SUPABASE_URL}/auth/v1/token?grant_type=password`, {
    method: 'POST',
    headers: {
      apikey: key,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ email, password }),
  })

  if (!authRes.ok) {
    const errJson = await authRes.json().catch(() => ({}))
    const rawMsg = String(errJson.error_description || errJson.msg || errJson.message || '')
    if (authRes.status >= 500) {
      res.status(503).json({
        success: false,
        mensaje: 'El servicio de autenticación (Supabase Auth) no está disponible temporalmente.',
      })
      return
    }
    const isUnconfirmed =
      errJson.error_code === 'email_not_confirmed' || /email not confirmed/i.test(rawMsg)
    res.status(401).json({
      success: false,
      mensaje: isUnconfirmed
        ? 'Debes confirmar tu correo electrónico antes de iniciar sesión.'
        : 'Correo o contraseña incorrectos.',
    })
    return
  }

  const authData = await authRes.json()
  const dbUser = await lookupRoleInDatabase(email)
  if (dbUser && dbUser.activo === false) {
    res.status(403).json({
      success: false,
      mensaje: 'Tu cuenta se encuentra desactivada. Contacta al Administrador.',
    })
    return
  }

  // Solo confiar en la tabla usuario (servidor) o app_metadata (gestionado por admin);
  // nunca en user_metadata editable por el propio usuario.
  const trustedAppRole = authData.user?.app_metadata?.role
  const role = dbUser ? mapDbRole(dbUser.rol) : mapDbRole(trustedAppRole || 'attendee')
  const name = dbUser?.nombre || authData.user?.user_metadata?.nombre || email.split('@')[0]
  const id = dbUser?.id_usuario || authData.user?.id || crypto.randomUUID()

  let accessToken
  try {
    accessToken = signSessionJwt({ id, email, name, roles: [role] })
  } catch (err) {
    throw new SupabaseUnavailableError(
      err instanceof Error ? err.message : 'Error de configuración de firma de sesión en el servidor.',
      503,
    )
  }

  res.status(200).json({
    success: true,
    access_token: accessToken,
    token_type: 'Bearer',
    expires_in: 86400,
    user: { username: email, email, name, roles: [role] },
    data: {
      accessToken,
      idToken: accessToken,
      user: { id, email, name, roles: [role] },
    },
  })
}

async function handleRegister(req, res, body) {
  const nombre = String(body.nombre || body.name || '').trim()
  const email = String(body.email || '').trim().toLowerCase()
  const password = String(body.password || '')

  if (nombre.length < 2 || !EMAIL_REGEX.test(email) || password.length < 6) {
    res.status(400).json({
      success: false,
      mensaje: 'Completa nombre completo, correo válido y contraseña (mín. 6 caracteres).',
    })
    return
  }

  const key = getSupabaseKey()
  if (!key) {
    res.status(503).json({
      success: false,
      mensaje: 'Servicio de registro no configurado en el servidor (SUPABASE_KEY faltante).',
    })
    return
  }

  // Registro público nunca puede auto-otorgarse roles elevados (solo un Administrador desde /api/usuarios)
  const assignedRole = 'attendee'

  const signupRes = await supabaseFetch(`${SUPABASE_URL}/auth/v1/signup`, {
    method: 'POST',
    headers: {
      apikey: key,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      email,
      password,
      data: { nombre },
    }),
  })

  const signupData = await signupRes.json().catch(() => ({}))
  if (!signupRes.ok) {
    const rawMsg = String(signupData.msg || signupData.error_description || signupData.message || '')
    if (signupRes.status >= 500) {
      res.status(503).json({
        success: false,
        mensaje: 'El servidor de registro o base de datos no está disponible temporalmente.',
      })
      return
    }
    const isDuplicate =
      signupRes.status === 409 ||
      signupData.error_code === 'user_already_exists' ||
      /already registered|already exists/i.test(rawMsg)
    if (isDuplicate) {
      res.status(409).json({
        success: false,
        mensaje: 'Ya existe una cuenta registrada con ese correo electrónico.',
      })
      return
    }
    res.status(signupRes.status >= 400 && signupRes.status < 500 ? 400 : 502).json({
      success: false,
      mensaje: rawMsg || 'No se pudo completar el registro con los datos ingresados.',
    })
    return
  }

  const userId = signupData.user?.id || crypto.randomUUID()
  await supabaseFetch(`${SUPABASE_URL}/rest/v1/usuario`, {
    method: 'POST',
    headers: supabaseHeaders({ Prefer: 'resolution=ignore-duplicates' }),
    body: JSON.stringify({
      id_usuario: userId,
      nombre,
      correo: email,
      rol: mapRoleToDb(assignedRole),
      activo: true,
    }),
  }).catch((profileErr) => {
    console.warn('No se pudo sincronizar fila en tabla usuario:', profileErr?.message || profileErr)
  })

  let accessToken
  if (signupData.access_token) {
    try {
      accessToken = signSessionJwt({ id: userId, email, name: nombre, roles: [assignedRole] })
    } catch (err) {
      throw new SupabaseUnavailableError(
        err instanceof Error ? err.message : 'Error de configuración de sesión en el servidor.',
        503,
      )
    }
  }

  res.status(201).json({
    success: true,
    message: accessToken
      ? 'Cuenta registrada y autenticada exitosamente.'
      : 'Cuenta creada. Verifica tu correo electrónico antes de iniciar sesión.',
    data: accessToken
      ? { accessToken, idToken: accessToken, user: { id: userId, email, name: nombre, roles: [assignedRole] } }
      : undefined,
  })
}

export default async function handler(req, res) {
  const corsHandled = applyCors(req, res, 'POST,OPTIONS')
  if (corsHandled !== null) return

  if (req.method !== 'POST') {
    res.status(405).json({ success: false, mensaje: 'Método no permitido' })
    return
  }

  if (!validateGatewaySecret(req, res)) return

  try {
    let body = req.body || {}
    if (typeof req.body === 'string') {
      try {
        body = JSON.parse(req.body || '{}')
      } catch {
        res.status(400).json({ success: false, mensaje: 'Cuerpo JSON inválido en la solicitud.' })
        return
      }
    }
    const urlPath = (req.url || '').split('?')[0]
    if (urlPath.endsWith('/registro') || body.action === 'register') {
      await handleRegister(req, res, body)
      return
    }
    await handleLogin(req, res, body)
  } catch (err) {
    respondWithApiError(res, err, 'Error interno de autenticación', true)
  }
}
