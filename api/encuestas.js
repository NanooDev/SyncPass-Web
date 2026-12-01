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

const DEFAULT_EVENTO_ID = '00000000-0000-0000-0002-000000000001'
const DEFAULT_BENEFICIARIO_ID = '00000000-0000-0000-0003-000000000001'
const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

async function resolveSurveyBeneficiarioId(body, authUser) {
  if (UUID_REGEX.test(String(body.beneficiarioId || ''))) {
    return body.beneficiarioId
  }

  const candidateCode = String(
    body.rutBeneficiario || authUser?.email?.split('@')[0] || 'BEN-00101',
  )
    .trim()
    .slice(0, 20)
  if (!candidateCode || candidateCode === 'BEN-00101') {
    return DEFAULT_BENEFICIARIO_ID
  }

  const searchRes = await supabaseFetch(
    `${SUPABASE_URL}/rest/v1/beneficiario?identificador_sintetico=eq.${encodeURIComponent(candidateCode)}&select=id_beneficiario`,
    { headers: supabaseHeaders() },
  )
  if (searchRes.ok) {
    const found = await searchRes.json()
    if (Array.isArray(found) && found[0]?.id_beneficiario) {
      return found[0].id_beneficiario
    }
  }

  const newBenId = crypto.randomUUID()
  const benRes = await supabaseFetch(`${SUPABASE_URL}/rest/v1/beneficiario`, {
    method: 'POST',
    headers: supabaseHeaders({ Prefer: 'return=representation' }),
    body: JSON.stringify({
      id_beneficiario: newBenId,
      identificador_sintetico: candidateCode,
      nombre_ficticio: String(body.nombreBeneficiario || candidateCode),
      tipo: 'vecino',
      qr_code: `QR-${candidateCode}-${newBenId.slice(0, 6)}`,
      activo: true,
    }),
  })
  if (benRes.ok) {
    const created = await benRes.json().catch(() => [])
    if (Array.isArray(created) && created[0]?.id_beneficiario) {
      return created[0].id_beneficiario
    }
    return newBenId
  }
  return DEFAULT_BENEFICIARIO_ID
}

export default async function handler(req, res) {
  const corsHandled = applyCors(req, res, 'GET,POST,OPTIONS')
  if (corsHandled !== null) return

  const allowedRoles =
    req.method === 'GET'
      ? ['admin', 'coordinator']
      : ['admin', 'coordinator', 'volunteer', 'attendee']
  const auth = await requireAuth(req, res, allowedRoles)
  if (!auth.ok) return

  if (!requireSupabaseConfigured(res)) return

  try {
    if (req.method === 'GET') {
      const getRes = await supabaseFetch(
        `${SUPABASE_URL}/rest/v1/encuesta_valoracion?select=*&order=created_locally_at.desc`,
        { headers: supabaseHeaders() }
      )
      if (!getRes.ok) {
        const errText = await getRes.text()
        const status = getRes.status >= 500 ? 503 : 502
        throw new SupabaseUnavailableError(`Supabase GET encuesta_valoracion (${getRes.status}): ${errText}`, status)
      }
      const rows = await getRes.json()
      res.status(200).json({
        exito: true,
        mensaje: 'Encuestas de satisfacción obtenidas desde PostgreSQL (Supabase)',
        datos: Array.isArray(rows) ? rows : [],
      })
      return
    }

    if (req.method === 'POST') {
      const body = typeof req.body === 'string' ? JSON.parse(req.body || '{}') : req.body || {}
      const nowIso = new Date().toISOString()
      const id_encuesta = UUID_REGEX.test(String(body.id || '')) ? body.id : crypto.randomUUID()
      const id_evento = UUID_REGEX.test(String(body.tallerId || body.id_evento || ''))
        ? (body.tallerId || body.id_evento)
        : DEFAULT_EVENTO_ID
      const rawStars = Number(body.calificacionEstrellas ?? body.estrellas ?? 5)
      const estrellas = Number.isFinite(rawStars) ? Math.min(5, Math.max(1, Math.round(rawStars))) : 5
      const rawUtility = Number(body.utilidad ?? body.nivel_utilidad ?? 4)
      const nivel_utilidad = Number.isFinite(rawUtility) ? Math.min(5, Math.max(1, Math.round(rawUtility))) : 4
      const comentarios = String(body.comentarios || 'Taller muy útil para la comunidad').trim().slice(0, 600)
      const device_id = String(body.deviceId || 'WEB-SYNCPASS').slice(0, 100)
      const id_beneficiario = await resolveSurveyBeneficiarioId(body, auth.user)

      const payload = {
        id_encuesta,
        id_evento,
        id_beneficiario,
        estrellas,
        nivel_utilidad,
        comentarios,
        is_synced: true,
        created_locally_at: nowIso,
        synced_at: nowIso,
        device_id,
      }

      const postRes = await supabaseFetch(
        `${SUPABASE_URL}/rest/v1/encuesta_valoracion?on_conflict=id_evento,id_beneficiario`,
        {
          method: 'POST',
          headers: supabaseHeaders({ Prefer: 'resolution=merge-duplicates,return=representation' }),
          body: JSON.stringify(payload),
        }
      )

      if (!postRes.ok) {
        const errText = await postRes.text()
        const status = postRes.status >= 500 ? 503 : 400
        throw new SupabaseUnavailableError(`Error al guardar encuesta (${postRes.status}): ${errText}`, status)
      }

      await supabaseFetch(`${SUPABASE_URL}/rest/v1/sync_log`, {
        method: 'POST',
        headers: supabaseHeaders(),
        body: JSON.stringify({
          id_sync: crypto.randomUUID(),
          tabla_origen: 'encuesta_valoracion',
          id_registro_origen: id_encuesta,
          device_id,
          resultado: 'exitoso',
          timestamp_sync: nowIso,
        }),
      }).catch(() => {})

      res.status(201).json({
        exito: true,
        mensaje: 'Encuesta de valoración guardada en PostgreSQL (Supabase)',
        datos: payload,
      })
      return
    }

    res.status(405).json({ exito: false, mensaje: 'Método no permitido' })
  } catch (err) {
    respondWithApiError(res, err, 'Error interno en /api/encuestas')
  }
}
