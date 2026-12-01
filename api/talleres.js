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

const DEFAULT_PROYECTO_ID = '00000000-0000-0000-0001-000000000001'
const DEFAULT_COORDINADOR_ID = '00000000-0000-0000-0000-000000000002'
const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

function resolveIsoTimestamp(raw) {
  if (!raw) return new Date().toISOString()
  const parsed = new Date(raw)
  return Number.isNaN(parsed.getTime()) ? new Date().toISOString() : parsed.toISOString()
}

function mapStatusFromDb(estado) {
  switch (String(estado || '').toLowerCase()) {
    case 'en_curso':
      return 'En curso'
    case 'finalizado':
    case 'cancelado':
      return 'Finalizado'
    default:
      return 'Activo'
  }
}

function mapStatusToDb(status) {
  switch (String(status || '').toLowerCase()) {
    case 'en curso':
    case 'en_curso':
      return 'en_curso'
    case 'finalizado':
    case 'completado':
      return 'finalizado'
    case 'cancelado':
      return 'cancelado'
    default:
      return 'programado'
  }
}

function formatDateDisplay(isoStr) {
  if (!isoStr) return 'Hoy, 15:00 hrs'
  try {
    const d = new Date(isoStr)
    if (Number.isNaN(d.getTime())) return String(isoStr)
    const dd = d.toLocaleDateString('es-CL', { day: '2-digit', month: 'short' })
    const hh = d.toLocaleTimeString('es-CL', { hour: '2-digit', minute: '2-digit', hour12: false })
    return `${dd}, ${hh} hrs`
  } catch {
    return String(isoStr)
  }
}

function mapRowToFrontend(row) {
  const id = row.id_evento
  return {
    id,
    name: row.nombre_actividad || 'Taller Territorial',
    location: [row.recinto, row.direccion].filter(Boolean).join(' · ') || 'Sede Comunitaria',
    date: formatDateDisplay(row.fecha_hora_programada),
    attendeesCount: 0,
    capacity: Number(row.cupos_maximos || 30),
    status: mapStatusFromDb(row.estado),
    coordinatorName: 'Prof. Mariano Acevedo',
    qrCode: row.qr_evento || `SYNCPASS-EVENT-${id.slice(0, 8).toUpperCase()}`,
  }
}

async function fetchAllFromSupabase() {
  const res = await supabaseFetch(
    `${SUPABASE_URL}/rest/v1/evento_taller?select=*&order=created_at.desc`,
    { headers: supabaseHeaders() }
  )
  if (!res.ok) {
    const errText = await res.text()
    throw new SupabaseUnavailableError(`Supabase GET evento_taller (${res.status}): ${errText}`, res.status >= 500 ? 503 : 502)
  }
  const rows = await res.json()
  return Array.isArray(rows) ? rows.map(mapRowToFrontend) : []
}

export default async function handler(req, res) {
  const corsHandled = applyCors(req, res, 'GET,POST,PUT,DELETE,OPTIONS')
  if (corsHandled !== null) return

  const allowedRoles =
    req.method === 'GET'
      ? ['admin', 'coordinator', 'volunteer', 'attendee']
      : ['admin', 'coordinator']
  const auth = await requireAuth(req, res, allowedRoles)
  if (!auth.ok) return

  if (!requireSupabaseConfigured(res)) return

  try {
    if (req.method === 'GET') {
      const talleres = await fetchAllFromSupabase()
      res.status(200).json({
        exito: true,
        mensaje: 'Listado de talleres obtenido desde PostgreSQL (Supabase)',
        datos: talleres,
      })
      return
    }

    const body = typeof req.body === 'string' ? JSON.parse(req.body || '{}') : req.body || {}

    if (req.method === 'POST') {
      const id_evento = UUID_REGEX.test(String(body.id || '')) ? body.id : crypto.randomUUID()
      const nombre_actividad = String(body.name || body.nombre || 'Nuevo Taller Territorial').trim()
      const recinto = String(body.location || body.lugar || 'Sede Comunitaria Duoc UC').trim()
      const rawCap = Number(body.capacity ?? body.cuposMaximos ?? 30)
      const cupos_maximos = Number.isFinite(rawCap) ? Math.max(1, Math.round(rawCap)) : 30
      const estado = mapStatusToDb(body.status || body.estado || 'Activo')
      const qr_evento = body.qrCode || body.codigoQr || `EVT-${id_evento.slice(0, 8).toUpperCase()}`
      const fecha_hora_programada = resolveIsoTimestamp(body.fechaIso || body.dateIso)

      const insertPayload = {
        id_evento,
        id_proyecto: DEFAULT_PROYECTO_ID,
        id_coordinador: DEFAULT_COORDINADOR_ID,
        nombre_actividad,
        fecha_hora_programada,
        cupos_maximos,
        recinto,
        direccion: recinto,
        qr_evento,
        estado,
      }

      const insertRes = await supabaseFetch(`${SUPABASE_URL}/rest/v1/evento_taller`, {
        method: 'POST',
        headers: supabaseHeaders({ Prefer: 'return=representation' }),
        body: JSON.stringify(insertPayload),
      })

      if (!insertRes.ok) {
        const errText = await insertRes.text()
        const status = insertRes.status >= 500 ? 503 : insertRes.status === 409 ? 409 : 400
        throw new SupabaseUnavailableError(`Error al crear taller en Supabase (${insertRes.status}): ${errText}`, status)
      }

      const insertedRows = await insertRes.json()
      const created = Array.isArray(insertedRows) && insertedRows[0]
        ? mapRowToFrontend(insertedRows[0])
        : mapRowToFrontend(insertPayload)

      const talleres = await fetchAllFromSupabase()

      res.status(201).json({
        exito: true,
        mensaje: 'Taller registrado exitosamente en PostgreSQL (Supabase)',
        datos: created,
        talleres,
      })
      return
    }

    if (req.method === 'PUT') {
      const targetId = String(body.id || req.query?.id || '').trim()
      if (!targetId) {
        res.status(400).json({ exito: false, mensaje: 'Se requiere el ID del taller para actualizar' })
        return
      }
      if (!UUID_REGEX.test(targetId)) {
        res.status(404).json({ exito: false, mensaje: 'El taller seleccionado es local y no existe en PostgreSQL.' })
        return
      }

      const patchPayload = {}
      if (body.name || body.nombre) patchPayload.nombre_actividad = String(body.name || body.nombre).trim()
      if (body.location || body.lugar) {
        const loc = String(body.location || body.lugar).trim()
        patchPayload.recinto = loc
        patchPayload.direccion = loc
      }
      if (body.capacity !== undefined || body.cuposMaximos !== undefined) {
        const cap = Number(body.capacity ?? body.cuposMaximos)
        if (Number.isFinite(cap)) {
          patchPayload.cupos_maximos = Math.max(1, Math.round(cap))
        }
      }
      if (body.status || body.estado) {
        patchPayload.estado = mapStatusToDb(body.status || body.estado)
      }
      patchPayload.updated_at = new Date().toISOString()

      const patchRes = await supabaseFetch(
        `${SUPABASE_URL}/rest/v1/evento_taller?id_evento=eq.${encodeURIComponent(targetId)}`,
        {
          method: 'PATCH',
          headers: supabaseHeaders({ Prefer: 'return=representation' }),
          body: JSON.stringify(patchPayload),
        }
      )

      if (!patchRes.ok) {
        const errText = await patchRes.text()
        const status = patchRes.status >= 500 ? 503 : 400
        throw new SupabaseUnavailableError(`Error al actualizar taller (${patchRes.status}): ${errText}`, status)
      }

      const updatedRows = await patchRes.json()
      if (!Array.isArray(updatedRows) || updatedRows.length === 0) {
        res.status(404).json({ exito: false, mensaje: 'Taller no encontrado en PostgreSQL.' })
        return
      }
      const updatedItem = mapRowToFrontend(updatedRows[0])
      const talleres = await fetchAllFromSupabase()

      res.status(200).json({
        exito: true,
        mensaje: 'Taller actualizado en PostgreSQL (Supabase)',
        datos: updatedItem,
        talleres,
      })
      return
    }

    if (req.method === 'DELETE') {
      const targetId = String(req.query?.id || body?.id || '').trim()
      if (!targetId) {
        res.status(400).json({ exito: false, mensaje: 'Se requiere el ID del taller para eliminar' })
        return
      }
      if (!UUID_REGEX.test(targetId)) {
        res.status(404).json({ exito: false, mensaje: 'El taller seleccionado es solo local y no existe en PostgreSQL.' })
        return
      }

      const delRes = await supabaseFetch(
        `${SUPABASE_URL}/rest/v1/evento_taller?id_evento=eq.${encodeURIComponent(targetId)}`,
        {
          method: 'DELETE',
          headers: supabaseHeaders({ Prefer: 'return=representation' }),
        }
      )

      if (!delRes.ok) {
        const errText = await delRes.text()
        if (delRes.status === 409 || /23503|foreign key|violates/i.test(errText)) {
          res.status(409).json({
            exito: false,
            mensaje: 'No se puede eliminar este taller porque ya tiene asistencias o encuestas registradas.',
          })
          return
        }
        const status = delRes.status >= 500 ? 503 : 400
        throw new SupabaseUnavailableError(`Error al eliminar taller (${delRes.status}): ${errText}`, status)
      }

      const deletedRows = await delRes.json().catch(() => [])
      if (Array.isArray(deletedRows) && deletedRows.length === 0) {
        res.status(404).json({ exito: false, mensaje: 'Taller no encontrado en PostgreSQL.' })
        return
      }

      const talleres = await fetchAllFromSupabase()

      res.status(200).json({
        exito: true,
        mensaje: 'Taller eliminado de PostgreSQL (Supabase)',
        talleres,
      })
      return
    }

    res.status(405).json({ exito: false, mensaje: 'Método no permitido' })
  } catch (err) {
    respondWithApiError(res, err, 'Error interno del servidor en /api/talleres')
  }
}
