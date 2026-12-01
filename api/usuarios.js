import crypto from 'node:crypto'
import { applyCors, requireAuth } from './_lib/auth.js'
import {
  SUPABASE_URL,
  SupabaseUnavailableError,
  requireSupabaseConfigured,
  respondWithApiError,
  supabaseFetch,
  supabaseHeaders,
} from './_lib/supabase.js'

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

function mapRoleFromDb(rol) {
  switch (String(rol || '').toLowerCase()) {
    case 'administrador':
    case 'admin':
      return 'admin'
    case 'docente':
    case 'coordinator':
      return 'coordinator'
    case 'beneficiario':
    case 'attendee':
      return 'attendee'
    default:
      return 'volunteer'
  }
}

function mapRoleToDb(role) {
  switch (String(role || '').toLowerCase()) {
    case 'admin':
    case 'administrador':
      return 'administrador'
    case 'coordinator':
    case 'docente':
      return 'docente'
    case 'beneficiario':
    case 'attendee':
      return 'beneficiario'
    default:
      return 'estudiante_voluntario'
  }
}

function mapRowToFrontend(row) {
  const role = mapRoleFromDb(row.rol)
  return {
    id: row.id_usuario,
    nombre: row.nombre,
    email: row.correo,
    role,
    roles: [role],
    activo: row.activo !== false,
  }
}

async function fetchAllUsersFromSupabase() {
  const res = await supabaseFetch(
    `${SUPABASE_URL}/rest/v1/usuario?select=*&order=created_at.desc`,
    { headers: supabaseHeaders() }
  )
  if (!res.ok) {
    const errText = await res.text()
    const status = res.status >= 500 ? 503 : 502
    throw new SupabaseUnavailableError(`Supabase GET usuario (${res.status}): ${errText}`, status)
  }
  const rows = await res.json()
  return Array.isArray(rows) ? rows.map(mapRowToFrontend) : []
}

export default async function handler(req, res) {
  const corsHandled = applyCors(req, res, 'GET,POST,PATCH,DELETE,OPTIONS')
  if (corsHandled !== null) return

  const auth = await requireAuth(req, res, ['admin'])
  if (!auth.ok) return

  if (!requireSupabaseConfigured(res)) return

  try {
    if (req.method === 'GET') {
      const usuarios = await fetchAllUsersFromSupabase()
      res.status(200).json({
        exito: true,
        mensaje: 'Usuarios obtenidos desde PostgreSQL (Supabase)',
        datos: usuarios,
      })
      return
    }

    const body = typeof req.body === 'string' ? JSON.parse(req.body || '{}') : req.body || {}

    if (req.method === 'POST') {
      const id_usuario = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(String(body.id || ''))
        ? body.id
        : crypto.randomUUID()
      const correo = String(body.email || body.correo || '').trim().toLowerCase()
      if (!correo || !EMAIL_REGEX.test(correo)) {
        res.status(400).json({ exito: false, mensaje: 'Correo electrónico válido requerido' })
        return
      }
      const nombre = String(body.nombre || body.name || correo.split('@')[0] || 'Usuario SyncPass').trim()
      const rol = mapRoleToDb(body.role || (Array.isArray(body.roles) ? body.roles[0] : 'volunteer'))

      const insertRes = await supabaseFetch(`${SUPABASE_URL}/rest/v1/usuario`, {
        method: 'POST',
        headers: supabaseHeaders({ Prefer: 'return=representation' }),
        body: JSON.stringify({
          id_usuario,
          nombre,
          correo,
          rol,
          activo: true,
        }),
      })

      if (!insertRes.ok) {
        const errText = await insertRes.text()
        if (insertRes.status === 409 || /duplicate|unique/i.test(errText)) {
          res.status(409).json({ exito: false, mensaje: 'Ya existe un usuario con ese correo electrónico.' })
          return
        }
        const status = insertRes.status >= 500 ? 503 : 400
        throw new SupabaseUnavailableError(`Error al registrar usuario (${insertRes.status}): ${errText}`, status)
      }

      const insertedRows = await insertRes.json()
      const created = Array.isArray(insertedRows) && insertedRows[0]
        ? mapRowToFrontend(insertedRows[0])
        : null
      const usuarios = await fetchAllUsersFromSupabase()

      res.status(201).json({
        exito: true,
        mensaje: 'Usuario registrado exitosamente en PostgreSQL (Supabase)',
        datos: created,
        usuarios,
      })
      return
    }

    if (req.method === 'PATCH') {
      const targetId = body.id || req.query?.id
      if (!targetId) {
        res.status(400).json({ exito: false, mensaje: 'Se requiere el ID del usuario' })
        return
      }
      const activo = body.activo !== undefined ? Boolean(body.activo) : true

      const patchRes = await supabaseFetch(
        `${SUPABASE_URL}/rest/v1/usuario?id_usuario=eq.${encodeURIComponent(targetId)}`,
        {
          method: 'PATCH',
          headers: supabaseHeaders({ Prefer: 'return=representation' }),
          body: JSON.stringify({ activo, updated_at: new Date().toISOString() }),
        }
      )

      if (!patchRes.ok) {
        const errText = await patchRes.text()
        const status = patchRes.status >= 500 ? 503 : 400
        throw new SupabaseUnavailableError(`Error al actualizar usuario (${patchRes.status}): ${errText}`, status)
      }

      const updatedRows = await patchRes.json()
      if (Array.isArray(updatedRows) && updatedRows.length === 0) {
        res.status(404).json({ exito: false, mensaje: 'Usuario no encontrado en PostgreSQL.' })
        return
      }
      const updatedUser = Array.isArray(updatedRows) && updatedRows[0] ? mapRowToFrontend(updatedRows[0]) : null
      const usuarios = await fetchAllUsersFromSupabase()

      res.status(200).json({
        exito: true,
        mensaje: activo ? 'Usuario reactivado en Supabase' : 'Usuario dado de baja en Supabase',
        datos: updatedUser,
        usuarios,
      })
      return
    }

    if (req.method === 'DELETE') {
      const targetId = req.query?.id || body?.id
      if (!targetId) {
        res.status(400).json({ exito: false, mensaje: 'Se requiere el ID del usuario' })
        return
      }

      const delRes = await supabaseFetch(
        `${SUPABASE_URL}/rest/v1/usuario?id_usuario=eq.${encodeURIComponent(targetId)}`,
        {
          method: 'DELETE',
          headers: supabaseHeaders({ Prefer: 'return=representation' }),
        }
      )

      if (!delRes.ok) {
        const errText = await delRes.text()
        const status = delRes.status === 409 ? 409 : delRes.status >= 500 ? 503 : 400
        throw new SupabaseUnavailableError(`Error al eliminar usuario (${delRes.status}): ${errText}`, status)
      }

      const usuarios = await fetchAllUsersFromSupabase()

      res.status(200).json({
        exito: true,
        mensaje: 'Usuario eliminado de PostgreSQL (Supabase)',
        usuarios,
      })
      return
    }

    res.status(405).json({ exito: false, mensaje: 'Método no permitido' })
  } catch (err) {
    respondWithApiError(res, err, 'Error interno del servidor en /api/usuarios')
  }
}
