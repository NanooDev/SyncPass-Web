// @vitest-environment node
import crypto from 'node:crypto'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import asistenciasHandler from './asistencias.js'
import authHandler from './auth.js'
import encuestasHandler from './encuestas.js'
import healthHandler from './health.js'
import notificarHandler from './notificar.js'
import talleresHandler from './talleres.js'
import usuariosHandler from './usuarios.js'
import { applyCors, requireAuth, signSessionJwt, verifyJwtToken } from './_lib/auth.js'
import { respondWithApiError, SupabaseUnavailableError, supabaseFetch } from './_lib/supabase.js'

function createMockRes() {
  const headers: Record<string, string> = {}
  return {
    statusCode: 200,
    headers,
    body: undefined as any,
    setHeader(name: string, value: string) {
      headers[name] = value
    },
    getHeader(name: string) {
      return headers[name]
    },
    status(code: number) {
      this.statusCode = code
      return this
    },
    json(data: unknown) {
      this.body = data
      return this
    },
    end() {
      return this
    },
  }
}

describe('Handlers Serverless y Librería Compartida (Cobertura Completa)', () => {
  const savedEnv = { ...process.env }

  beforeEach(() => {
    vi.restoreAllMocks()
    process.env = { ...savedEnv, SUPABASE_KEY: 'test-supabase-key' }
  })

  afterEach(() => {
    vi.unstubAllGlobals()
    process.env = { ...savedEnv }
  })

  it('cubre _lib/auth: CORS bloqueado, RS256 Auth0/Cognito con JWKS real, tokens expirados/inválidos y RBAC', async () => {
    const resCorsErr = createMockRes()
    expect(applyCors({ method: 'OPTIONS', headers: { origin: 'https://evil.example.com' } }, resCorsErr)).toBe(false)
    expect(resCorsErr.statusCode).toBe(403)

    const resCorsOk = createMockRes()
    expect(applyCors({ method: 'OPTIONS', headers: { origin: 'http://localhost:5173' } }, resCorsOk)).toBe(true)
    expect(resCorsOk.statusCode).toBe(200)

    await expect(verifyJwtToken('malformed')).rejects.toThrow(/malformado/i)

    const expiredJwt = signSessionJwt({ id: 'u', email: 'u@duocuc.cl', roles: ['admin'] }, -10)
    await expect(verifyJwtToken(expiredJwt)).rejects.toThrow(/expirado/i)

    // RS256 real firmado con par de llaves RSA y verificado contra JWKS mockeado
    const { privateKey, publicKey } = crypto.generateKeyPairSync('rsa', { modulusLength: 2048 })
    const jwk = { ...publicKey.export({ format: 'jwk' }), kid: 'kid-test-1', use: 'sig', alg: 'RS256' }
    const b64 = (v: unknown) =>
      Buffer.from(JSON.stringify(v)).toString('base64url')
    const now = Math.floor(Date.now() / 1000)
    const headerSeg = b64({ alg: 'RS256', typ: 'JWT', kid: 'kid-test-1' })
    const payloadSeg = b64({
      iss: 'https://dev-qd6i88udlr5yzjtv.us.auth0.com/',
      aud: 'https://sync-pass-api',
      sub: 'auth0|123',
      email: 'coord@duocuc.cl',
      'https://sync-pass/roles': ['docente'],
      exp: now + 3600,
    })
    const sigSeg = crypto.sign('RSA-SHA256', Buffer.from(`${headerSeg}.${payloadSeg}`), privateKey).toString('base64url')
    const rsToken = `${headerSeg}.${payloadSeg}.${sigSeg}`

    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({ ok: true, status: 200, json: async () => ({ keys: [jwk] }) }),
    )
    const verified = await verifyJwtToken(rsToken)
    expect(verified.roles).toEqual(['coordinator'])

    const reqAuth = { headers: { authorization: `Bearer ${rsToken}` } }
    const resAuth = createMockRes()
    const authRes = await requireAuth(reqAuth, resAuth, ['coordinator'])
    expect(authRes.ok).toBe(true)
  })

  it('cubre _lib/supabase y health handler: timeout, ENOTFOUND, sin key y BD conectada/error', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(Object.assign(new Error('timeout'), { name: 'TimeoutError' })))
    await expect(supabaseFetch('https://example.supabase.co')).rejects.toThrow(/Tiempo de espera agotado/i)

    const resErr = createMockRes()
    respondWithApiError(resErr, new SupabaseUnavailableError('Caído', 503), 'fallback', true)
    expect(resErr.statusCode).toBe(503)
    expect(resErr.body).toEqual({ success: false, mensaje: 'Caído' })

    // /api/health conectado, error y sin key
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: true, status: 200 }))
    const resUp = createMockRes()
    await healthHandler({ method: 'GET', headers: {} } as any, resUp)
    expect(resUp.body.database).toContain('Connected')

    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('net')))
    const resDbErr = createMockRes()
    await healthHandler({ method: 'GET', headers: {} } as any, resDbErr)
    expect(resDbErr.body.database).toBe('Error')

    delete process.env.SUPABASE_KEY
    const resNoKey = createMockRes()
    await healthHandler({ method: 'GET', headers: {} } as any, resNoKey)
    expect(resNoKey.body.database).toBe('Not Configured')
  })

  it('cubre /api/auth: login, cuenta desactivada 403, confirmación email, registro validaciones y métodos 404/405', async () => {
    // 400 credenciales cortas
    const r400 = createMockRes()
    await authHandler({ method: 'POST', url: '/api/auth/login', body: { email: 'bad', password: '123' } } as any, r400)
    expect(r400.statusCode).toBe(400)

    // Login con email no confirmado -> 401 específico
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({
        ok: false,
        status: 400,
        json: async () => ({ error_code: 'email_not_confirmed', msg: 'Email not confirmed' }),
      }),
    )
    const rUnconf = createMockRes()
    await authHandler(
      { method: 'POST', url: '/api/auth/login', body: { email: 'a@duocuc.cl', password: 'Password123' } } as any,
      rUnconf,
    )
    expect(rUnconf.statusCode).toBe(401)
    expect(rUnconf.body.mensaje).toMatch(/confirmar tu correo/i)

    // Login con usuario activo=false en tabla usuario -> 403
    vi.stubGlobal(
      'fetch',
      vi
        .fn()
        .mockResolvedValueOnce({ ok: true, status: 200, json: async () => ({ access_token: 't', user: { id: 'u1' } }) })
        .mockResolvedValueOnce({
          ok: true,
          status: 200,
          json: async () => [{ id_usuario: 'u1', correo: 'a@duocuc.cl', rol: 'docente', activo: false }],
        }),
    )
    const rDisabled = createMockRes()
    await authHandler(
      { method: 'POST', url: '/api/auth/login', body: { email: 'a@duocuc.cl', password: 'Password123' } } as any,
      rDisabled,
    )
    expect(rDisabled.statusCode).toBe(403)

    // Login exitoso con lookup ok
    vi.stubGlobal(
      'fetch',
      vi
        .fn()
        .mockResolvedValueOnce({ ok: true, status: 200, json: async () => ({ access_token: 't', user: { id: 'u1' } }) })
        .mockResolvedValueOnce({
          ok: true,
          status: 200,
          json: async () => [{ id_usuario: 'u1', nombre: 'Docente', correo: 'a@duocuc.cl', rol: 'docente', activo: true }],
        }),
    )
    const rOk = createMockRes()
    await authHandler(
      { method: 'POST', url: '/api/auth/login', body: { email: 'a@duocuc.cl', password: 'Password123' } } as any,
      rOk,
    )
    expect(rOk.statusCode).toBe(200)
    expect(rOk.body.data.user.roles).toEqual(['coordinator'])

    // Registro directo confirmado vía Admin API -> 201 con JWT inmediato
    vi.stubGlobal(
      'fetch',
      vi
        .fn()
        .mockResolvedValueOnce({ ok: true, status: 201, json: async () => ({ id: 'u2-admin', email: 'vec2@duocuc.cl' }) })
        .mockResolvedValueOnce({ ok: true, status: 201, json: async () => ({}) }),
    )
    const rAdminOk = createMockRes()
    await authHandler(
      {
        method: 'POST',
        url: '/api/auth/registro',
        body: { nombre: 'Vecino Dos', email: 'vec2@duocuc.cl', password: 'Password123' },
      } as any,
      rAdminOk,
    )
    expect(rAdminOk.statusCode).toBe(201)
    expect(rAdminOk.body.access_token).toBeTruthy()
    expect(rAdminOk.body.data.accessToken).toBeTruthy()
    expect(rAdminOk.body.data.user.roles).toEqual(['attendee'])

    // Registro duplicado en Admin API -> 409
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValueOnce({
        ok: false,
        status: 422,
        json: async () => ({ error_code: 'email_exists', msg: 'A user with this email address has already been registered' }),
      }),
    )
    const rAdminDup = createMockRes()
    await authHandler(
      {
        method: 'POST',
        url: '/api/auth/registro',
        body: { nombre: 'Vecino Dos', email: 'vec2@duocuc.cl', password: 'Password123' },
      } as any,
      rAdminDup,
    )
    expect(rAdminDup.statusCode).toBe(409)

    // Fallback cuando Admin API responde 403 (clave anon) -> /signup con confirmación pendiente
    vi.stubGlobal(
      'fetch',
      vi
        .fn()
        .mockResolvedValueOnce({ ok: false, status: 403, json: async () => ({ message: 'User not allowed' }) })
        .mockResolvedValueOnce({ ok: true, status: 200, json: async () => ({ user: { id: 'u2' } }) })
        .mockResolvedValueOnce({ ok: true, status: 201, json: async () => ({}) }),
    )
    const rConfirm = createMockRes()
    await authHandler(
      {
        method: 'POST',
        url: '/api/auth/registro',
        headers: { origin: 'https://sync-pass-web-rho.vercel.app' },
        body: { nombre: 'Vecino Dos', email: 'vec2@duocuc.cl', password: 'Password123' },
      } as any,
      rConfirm,
    )
    expect(rConfirm.statusCode).toBe(201)
    expect(rConfirm.body.message).toMatch(/verifica tu correo/i)
    expect(rConfirm.body.data).toBeUndefined()

    // Errores 503 y 400 compartidos en respondCreateUserError (admin y signup)
    vi.stubGlobal('fetch', vi.fn().mockResolvedValueOnce({ ok: false, status: 502, json: async () => ({ message: 'down' }) }))
    const rReg503 = createMockRes()
    await authHandler(
      { method: 'POST', url: '/api/auth/registro', body: { nombre: 'Ana', email: 'ana@duocuc.cl', password: 'Password123' } } as any,
      rReg503,
    )
    expect(rReg503.statusCode).toBe(503)

    vi.stubGlobal(
      'fetch',
      vi
        .fn()
        .mockResolvedValueOnce({ ok: false, status: 403, json: async () => ({}) })
        .mockResolvedValueOnce({ ok: false, status: 400, json: async () => ({ message: 'weak password' }) }),
    )
    const rSignup400 = createMockRes()
    await authHandler(
      { method: 'POST', url: '/api/auth/registro', body: { nombre: 'Ana', email: 'ana@duocuc.cl', password: 'Password123' } } as any,
      rSignup400,
    )
    expect(rSignup400.statusCode).toBe(400)

    // Registro datos inválidos y rutas 404/405
    const rReg400 = createMockRes()
    await authHandler({ method: 'POST', url: '/api/auth/registro', body: { nombre: 'A', email: 'x', password: '1' } } as any, rReg400)
    expect(rReg400.statusCode).toBe(400)

    const r405 = createMockRes()
    await authHandler({ method: 'GET', url: '/api/auth/login' } as any, r405)
    expect(r405.statusCode).toBe(405)

    const r404 = createMockRes()
    await authHandler({ method: 'POST', url: '/api/auth/desconocido', body: {} } as any, r404)
    expect(r404.statusCode).toBe(400)

    // Lookup DB 503 durante login + sin SUPABASE_KEY -> 503
    vi.stubGlobal(
      'fetch',
      vi
        .fn()
        .mockResolvedValueOnce({ ok: true, status: 200, json: async () => ({ access_token: 't', user: { id: 'u1' } }) })
        .mockResolvedValueOnce({ ok: false, status: 500 }),
    )
    const rLookup503 = createMockRes()
    await authHandler({ method: 'POST', url: '/api/auth/login', body: { email: 'a@duocuc.cl', password: 'Password123' } } as any, rLookup503)
    expect(rLookup503.statusCode).toBe(503)

    delete process.env.SUPABASE_KEY
    const rNoKeyLogin = createMockRes()
    await authHandler({ method: 'POST', url: '/api/auth/login', body: { email: 'a@duocuc.cl', password: 'Password123' } } as any, rNoKeyLogin)
    expect(rNoKeyLogin.statusCode).toBe(503)
    const rNoKeyReg = createMockRes()
    await authHandler({ method: 'POST', url: '/api/auth/registro', body: { nombre: 'Ana', email: 'a@duocuc.cl', password: 'Password123' } } as any, rNoKeyReg)
    expect(rNoKeyReg.statusCode).toBe(503)
  })

  it('cubre CRUD de /api/talleres: GET, POST, PUT, DELETE y conflictos FK/404', async () => {
    const coordToken = signSessionJwt({ id: 'c1', email: 'coord@duocuc.cl', roles: ['coordinator'] })
    const validUuid = '00000000-0000-0000-0002-000000000099'
    const row = {
      id_evento: validUuid,
      nombre_actividad: 'Taller Prueba',
      recinto: 'Sede Norte',
      direccion: 'Sede Norte',
      cupos_maximos: 30,
      estado: 'en_curso',
    }

    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: true, status: 200, json: async () => [row] }))
    const rGet = createMockRes()
    await talleresHandler({ method: 'GET', headers: { authorization: `Bearer ${coordToken}` } } as any, rGet)
    expect(rGet.statusCode).toBe(200)
    expect(rGet.body.datos[0].status).toBe('En curso')

    const rPost = createMockRes()
    await talleresHandler(
      {
        method: 'POST',
        headers: { authorization: `Bearer ${coordToken}` },
        body: { id: validUuid, name: 'Nuevo', location: 'Sede', capacity: 20, status: 'Finalizado' },
      } as any,
      rPost,
    )
    expect(rPost.statusCode).toBe(201)

    const rPut404 = createMockRes()
    await talleresHandler(
      { method: 'PUT', headers: { authorization: `Bearer ${coordToken}` }, body: { id: 'local-1', name: 'X' } } as any,
      rPut404,
    )
    expect(rPut404.statusCode).toBe(404)

    const rPutOk = createMockRes()
    await talleresHandler(
      {
        method: 'PUT',
        headers: { authorization: `Bearer ${coordToken}` },
        body: { id: validUuid, name: 'Actualizado', capacity: 50, status: 'cancelado' },
      } as any,
      rPutOk,
    )
    expect(rPutOk.statusCode).toBe(200)

    const rDelOk = createMockRes()
    await talleresHandler(
      { method: 'DELETE', query: { id: validUuid }, headers: { authorization: `Bearer ${coordToken}` } } as any,
      rDelOk,
    )
    expect(rDelOk.statusCode).toBe(200)

    // Conflicto FK 409 en DELETE
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({ ok: false, status: 409, text: async () => '23503 foreign key' }),
    )
    const rDel409 = createMockRes()
    await talleresHandler(
      { method: 'DELETE', query: { id: validUuid }, headers: { authorization: `Bearer ${coordToken}` } } as any,
      rDel409,
    )
    expect(rDel409.statusCode).toBe(409)
  })

  it('cubre /api/asistencias, /api/encuestas, /api/usuarios y /api/notificar en éxito y error', async () => {
    const adminToken = signSessionJwt({ id: 'a1', email: 'admin@duocuc.cl', roles: ['admin'] })

    // GET /api/asistencias
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({
        ok: true,
        status: 200,
        json: async () => [{ id_registro: 'r1', beneficiario: { identificador_sintetico: '11-1', qr_code: 'QR-1' } }],
      }),
    )
    const rAsistGet = createMockRes()
    await asistenciasHandler({ method: 'GET', headers: { authorization: `Bearer ${adminToken}` } } as any, rAsistGet)
    expect(rAsistGet.statusCode).toBe(200)
    expect(rAsistGet.body.datos[0].metodo).toBe('QR')

    // GET & POST /api/encuestas
    const rEncGet = createMockRes()
    await encuestasHandler({ method: 'GET', headers: { authorization: `Bearer ${adminToken}` } } as any, rEncGet)
    expect(rEncGet.statusCode).toBe(200)

    vi.stubGlobal(
      'fetch',
      vi
        .fn()
        .mockResolvedValueOnce({ ok: true, status: 200, json: async () => [] })
        .mockResolvedValueOnce({ ok: true, status: 201, json: async () => [{ id_beneficiario: 'b-new' }] })
        .mockResolvedValueOnce({ ok: true, status: 201, json: async () => [{}] })
        .mockResolvedValueOnce({ ok: true, status: 201, json: async () => ({}) }),
    )
    const rEncPost = createMockRes()
    await encuestasHandler(
      {
        method: 'POST',
        headers: { authorization: `Bearer ${adminToken}` },
        body: { rutBeneficiario: '18999000-1', calificacionEstrellas: 5, utilidad: 5, comentarios: 'Muy bueno' },
      } as any,
      rEncPost,
    )
    expect(rEncPost.statusCode).toBe(201)

    // GET, POST (409), PATCH, DELETE /api/usuarios
    const userRow = { id_usuario: '00000000-0000-0000-0000-000000000009', nombre: 'Camila', correo: 'cam@duocuc.cl', rol: 'docente', activo: true }
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: true, status: 200, json: async () => [userRow] }))

    const rUsrGet = createMockRes()
    await usuariosHandler({ method: 'GET', headers: { authorization: `Bearer ${adminToken}` } } as any, rUsrGet)
    expect(rUsrGet.statusCode).toBe(200)

    const rUsrPatch = createMockRes()
    await usuariosHandler(
      { method: 'PATCH', headers: { authorization: `Bearer ${adminToken}` }, body: { id: userRow.id_usuario, activo: false } } as any,
      rUsrPatch,
    )
    expect(rUsrPatch.statusCode).toBe(200)

    const rUsrDel = createMockRes()
    await usuariosHandler(
      { method: 'DELETE', query: { id: userRow.id_usuario }, headers: { authorization: `Bearer ${adminToken}` } } as any,
      rUsrDel,
    )
    expect(rUsrDel.statusCode).toBe(200)

    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: false, status: 409, text: async () => 'duplicate' }))
    const rUsrDup = createMockRes()
    await usuariosHandler(
      { method: 'POST', headers: { authorization: `Bearer ${adminToken}` }, body: { email: 'cam@duocuc.cl', role: 'admin' } } as any,
      rUsrDup,
    )
    expect(rUsrDup.statusCode).toBe(409)

    // /api/notificar GET tópico, 400 mensaje vacío, 502 error downstream
    const rNotifGet = createMockRes()
    await notificarHandler({ method: 'GET', query: { email: 'admin@duocuc.cl' }, headers: { authorization: `Bearer ${adminToken}` } } as any, rNotifGet)
    expect(rNotifGet.statusCode).toBe(200)

    const rNotif400 = createMockRes()
    await notificarHandler({ method: 'POST', headers: { authorization: `Bearer ${adminToken}` }, body: { message: '   ' } } as any, rNotif400)
    expect(rNotif400.statusCode).toBe(400)

    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: false, status: 500 }))
    const rNotif502 = createMockRes()
    await notificarHandler({ method: 'POST', headers: { authorization: `Bearer ${adminToken}` }, body: { email: 'a@duocuc.cl', message: 'Hola' } } as any, rNotif502)
    expect(rNotif502.statusCode).toBe(502)

    // Borde extra: validaciones/404/405/503 en talleres, usuarios, encuestas y asistencias
    const coordToken = signSessionJwt({ id: 'c1', email: 'coord@duocuc.cl', roles: ['coordinator'] })
    const validUuid = '00000000-0000-0000-0002-000000000099'

    const rTal400Put = createMockRes()
    await talleresHandler({ method: 'PUT', headers: { authorization: `Bearer ${coordToken}` }, body: {} } as any, rTal400Put)
    expect(rTal400Put.statusCode).toBe(400)

    const rTal400Del = createMockRes()
    await talleresHandler({ method: 'DELETE', query: {}, body: {}, headers: { authorization: `Bearer ${coordToken}` } } as any, rTal400Del)
    expect(rTal400Del.statusCode).toBe(400)

    const rTal405 = createMockRes()
    await talleresHandler({ method: 'PATCH', headers: { authorization: `Bearer ${coordToken}` } } as any, rTal405)
    expect(rTal405.statusCode).toBe(405)

    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: true, status: 200, json: async () => [] }))
    const rTalNotFound = createMockRes()
    await talleresHandler({ method: 'PUT', headers: { authorization: `Bearer ${coordToken}` }, body: { id: validUuid, name: 'X' } } as any, rTalNotFound)
    expect(rTalNotFound.statusCode).toBe(404)

    const rUsrBadEmail = createMockRes()
    await usuariosHandler({ method: 'POST', headers: { authorization: `Bearer ${adminToken}` }, body: { email: 'invalido' } } as any, rUsrBadEmail)
    expect(rUsrBadEmail.statusCode).toBe(400)

    const rUsrPatchNoId = createMockRes()
    await usuariosHandler({ method: 'PATCH', headers: { authorization: `Bearer ${adminToken}` }, body: {} } as any, rUsrPatchNoId)
    expect(rUsrPatchNoId.statusCode).toBe(400)

    const rUsrPatch404 = createMockRes()
    await usuariosHandler({ method: 'PATCH', headers: { authorization: `Bearer ${adminToken}` }, body: { id: 'missing', activo: true } } as any, rUsrPatch404)
    expect(rUsrPatch404.statusCode).toBe(404)

    const rUsrDelNoId = createMockRes()
    await usuariosHandler({ method: 'DELETE', query: {}, body: {}, headers: { authorization: `Bearer ${adminToken}` } } as any, rUsrDelNoId)
    expect(rUsrDelNoId.statusCode).toBe(400)

    const rUsr405 = createMockRes()
    await usuariosHandler({ method: 'PUT', headers: { authorization: `Bearer ${adminToken}` }, body: {} } as any, rUsr405)
    expect(rUsr405.statusCode).toBe(405)

    const rAsistNoRut = createMockRes()
    await asistenciasHandler({ method: 'POST', headers: { authorization: `Bearer ${adminToken}` }, body: { nombreBeneficiario: 'Sin rut' } } as any, rAsistNoRut)
    expect(rAsistNoRut.statusCode).toBe(400)

    const rAsist405 = createMockRes()
    await asistenciasHandler({ method: 'DELETE', headers: { authorization: `Bearer ${adminToken}` } } as any, rAsist405)
    expect(rAsist405.statusCode).toBe(405)

    const rEnc405 = createMockRes()
    await encuestasHandler({ method: 'DELETE', headers: { authorization: `Bearer ${adminToken}` } } as any, rEnc405)
    expect(rEnc405.statusCode).toBe(405)

    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: false, status: 500, text: async () => 'DB error' }))
    const rEnc503 = createMockRes()
    await encuestasHandler({ method: 'GET', headers: { authorization: `Bearer ${adminToken}` } } as any, rEnc503)
    expect(rEnc503.statusCode).toBe(503)
    const rAsist503 = createMockRes()
    await asistenciasHandler({ method: 'GET', headers: { authorization: `Bearer ${adminToken}` } } as any, rAsist503)
    expect(rAsist503.statusCode).toBe(503)
    const rTal503 = createMockRes()
    await talleresHandler({ method: 'POST', headers: { authorization: `Bearer ${coordToken}` }, body: { name: 'Err' } } as any, rTal503)
    expect(rTal503.statusCode).toBe(503)
    const rTalDel503 = createMockRes()
    await talleresHandler({ method: 'DELETE', query: { id: validUuid }, headers: { authorization: `Bearer ${coordToken}` } } as any, rTalDel503)
    expect(rTalDel503.statusCode).toBe(503)
    const rUsrPatch503 = createMockRes()
    await usuariosHandler({ method: 'PATCH', headers: { authorization: `Bearer ${adminToken}` }, body: { id: 'u1', activo: false } } as any, rUsrPatch503)
    expect(rUsrPatch503.statusCode).toBe(503)
    const rUsrDel503 = createMockRes()
    await usuariosHandler({ method: 'DELETE', query: { id: 'u1' }, headers: { authorization: `Bearer ${adminToken}` } } as any, rUsrDel503)
    expect(rUsrDel503.statusCode).toBe(503)
    const rNotifInvalidTopic = createMockRes()
    await notificarHandler({ method: 'POST', headers: { authorization: `Bearer ${adminToken}` }, body: { topic: 'bad!!', message: 'Hi' } } as any, rNotifInvalidTopic)
    expect(rNotifInvalidTopic.statusCode).toBe(400)

    delete process.env.SUPABASE_KEY
    const rUsr503 = createMockRes()
    await usuariosHandler({ method: 'GET', headers: { authorization: `Bearer ${adminToken}` } } as any, rUsr503)
    expect(rUsr503.statusCode).toBe(503)

    // Seguridad 401/403 explícita por endpoint protegido
    const volToken = signSessionJwt({ id: 'v1', email: 'vol@duocuc.cl', roles: ['volunteer'] })
    const attToken = signSessionJwt({ id: 'b1', email: 'vec@duocuc.cl', roles: ['attendee'] })

    const rTal401 = createMockRes()
    await talleresHandler({ method: 'GET', headers: {} } as any, rTal401)
    expect(rTal401.statusCode).toBe(401)

    const rTal403 = createMockRes()
    await talleresHandler({ method: 'POST', headers: { authorization: `Bearer ${volToken}` }, body: { name: 'X' } } as any, rTal403)
    expect(rTal403.statusCode).toBe(403)

    const rAsist403 = createMockRes()
    await asistenciasHandler({ method: 'GET', headers: { authorization: `Bearer ${attToken}` } } as any, rAsist403)
    expect(rAsist403.statusCode).toBe(403)

    const rEnc403 = createMockRes()
    await encuestasHandler({ method: 'GET', headers: { authorization: `Bearer ${volToken}` } } as any, rEnc403)
    expect(rEnc403.statusCode).toBe(403)

    const rUsr403 = createMockRes()
    await usuariosHandler({ method: 'GET', headers: { authorization: `Bearer ${coordToken}` } } as any, rUsr403)
    expect(rUsr403.statusCode).toBe(403)
  })
})
