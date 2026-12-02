// @vitest-environment node
import { afterEach, describe, expect, it, vi } from 'vitest'
import { signSessionJwt } from './_lib/auth.js'
import usuariosHandler from './usuarios.js'
import authHandler from './auth.js'
import talleresHandler from './talleres.js'
import asistenciasHandler from './asistencias.js'
import encuestasHandler from './encuestas.js'
import notificarHandler from './notificar.js'

function createMockRes() {
  const headers: Record<string, string> = {}
  const res: any = {
    statusCode: 200,
    body: null as any,
    setHeader(k: string, v: string) {
      headers[k] = v
    },
    getHeader(k: string) {
      return headers[k]
    },
    status(code: number) {
      res.statusCode = code
      return res
    },
    json(data: unknown) {
      res.body = data
      return res
    },
    end() {
      return res
    },
    headers,
  }
  return res
}

describe('Seguridad uniforme y RBAC en Vercel API (/api/*)', () => {
  const prevSupabaseKey = process.env.SUPABASE_KEY
  const prevGatewaySecret = process.env.API_GATEWAY_SECRET

  afterEach(() => {
    vi.restoreAllMocks()
    process.env.SUPABASE_KEY = prevSupabaseKey
    if (prevGatewaySecret === undefined) {
      delete process.env.API_GATEWAY_SECRET
    } else {
      process.env.API_GATEWAY_SECRET = prevGatewaySecret
    }
  })

  it('rechaza con 401 peticiones sin Bearer token o con token falso en todos los endpoints protegidos', async () => {
    const handlers = [usuariosHandler, talleresHandler, asistenciasHandler, encuestasHandler, notificarHandler]
    for (const h of handlers) {
      const reqNoAuth: any = { method: 'GET', headers: { origin: 'http://localhost:5173' } }
      const resNoAuth = createMockRes()
      await h(reqNoAuth, resNoAuth)
      expect(resNoAuth.statusCode).toBe(401)
      expect(resNoAuth.headers['Access-Control-Allow-Origin']).toBe('http://localhost:5173')

      const reqFakeTok: any = {
        method: 'GET',
        headers: { authorization: 'Bearer mock-token-123456', origin: 'https://evil-sync-pass.vercel.app' },
      }
      const resFakeTok = createMockRes()
      await h(reqFakeTok, resFakeTok)
      expect(resFakeTok.statusCode).toBe(401)
      expect(resFakeTok.headers['Access-Control-Allow-Origin']).toBeUndefined()
    }
  })

  it('aplica RBAC por rol: voluntario recibe 403 en /api/usuarios, POST /api/talleres y /api/notificar', async () => {
    const volToken = signSessionJwt({ id: 'v1', email: 'vol@duocuc.cl', roles: ['volunteer'] })

    const resUsers = createMockRes()
    await usuariosHandler({ method: 'GET', headers: { authorization: `Bearer ${volToken}` } } as any, resUsers)
    expect(resUsers.statusCode).toBe(403)

    const resTallerPost = createMockRes()
    await talleresHandler(
      { method: 'POST', headers: { authorization: `Bearer ${volToken}` }, body: { name: 'T' } } as any,
      resTallerPost,
    )
    expect(resTallerPost.statusCode).toBe(403)

    const resNotify = createMockRes()
    await notificarHandler(
      { method: 'POST', headers: { authorization: `Bearer ${volToken}` }, body: { message: 'hola' } } as any,
      resNotify,
    )
    expect(resNotify.statusCode).toBe(403)
  })

  it('acepta sincronización batch real con JWT válido de voluntario y rechaza lotes vacíos con 400', async () => {
    process.env.SUPABASE_KEY = 'test-server-key'
    const volToken = signSessionJwt({ id: 'v1', email: 'vol@duocuc.cl', roles: ['volunteer'] })

    const resEmpty = createMockRes()
    await asistenciasHandler(
      { method: 'POST', headers: { authorization: `Bearer ${volToken}` }, body: { registros: [] } } as any,
      resEmpty,
    )
    expect(resEmpty.statusCode).toBe(400)

    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({
        ok: true,
        status: 200,
        json: async () => [{ id_beneficiario: '00000000-0000-0000-0003-000000000001' }],
      }),
    )

    const resValid = createMockRes()
    await asistenciasHandler(
      {
        method: 'POST',
        headers: { authorization: `Bearer ${volToken}` },
        body: {
          registros: [
            {
              tallerId: '00000000-0000-0000-0002-000000000001',
              rut: '18.111.222-3',
              nombreBeneficiario: 'Ana',
              distanciaMetros: 20,
            },
          ],
        },
      } as any,
      resValid,
    )
    expect(resValid.statusCode).toBe(201)
    expect(resValid.body.exito).toBe(true)
    expect(resValid.body.sincronizados).toBe(1)
  })

  it('asigna estrictamente attendee en registro público aunque soliciten coordinator o admin', async () => {
    process.env.SUPABASE_KEY = 'test-server-key'
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        json: async () => ({
          access_token: 'supa-tok',
          user: { id: 'u-new-1' },
        }),
      })
      .mockResolvedValueOnce({
        ok: true,
        status: 201,
        json: async () => ({}),
      })
    vi.stubGlobal('fetch', fetchMock)

    const resReg = createMockRes()
    await authHandler(
      {
        method: 'POST',
        url: '/api/auth/registro',
        headers: { origin: 'http://localhost:5173' },
        body: {
          nombre: 'Usuario Prueba',
          email: 'nuevo@duocuc.cl',
          password: 'Password123',
          roles: ['coordinator'],
        },
      } as any,
      resReg,
    )

    expect(resReg.statusCode).toBe(201)
    expect(resReg.body.data.user.roles).toEqual(['attendee'])
  })

  it('devuelve 503 claro (no 500 fetch failed) cuando Supabase falla por DNS ENOTFOUND y mapea errores de registro/notificar', async () => {
    process.env.SUPABASE_KEY = 'test-server-key'
    const dnsError = Object.assign(new TypeError('fetch failed'), {
      cause: { code: 'ENOTFOUND' },
    })
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(dnsError))

    const resRegDns = createMockRes()
    await authHandler(
      {
        method: 'POST',
        url: '/api/auth',
        body: { action: 'register', nombre: 'Mariano Acevedo', email: 'mariano@duocuc.cl', password: 'Password123' },
      } as any,
      resRegDns,
    )
    expect(resRegDns.statusCode).toBe(503)
    expect(resRegDns.body.mensaje).toMatch(/DNS|pausado|Supabase/i)

    const resLoginDns = createMockRes()
    await authHandler(
      {
        method: 'POST',
        url: '/api/auth/login',
        body: { email: 'mariano@duocuc.cl', password: 'Password123' },
      } as any,
      resLoginDns,
    )
    expect(resLoginDns.statusCode).toBe(503)
    expect(resLoginDns.body.mensaje).toMatch(/DNS|pausado|Supabase/i)

    const adminToken = signSessionJwt({ id: 'a1', email: 'admin@duocuc.cl', roles: ['admin'] })
    const resTalleresDns = createMockRes()
    await talleresHandler(
      { method: 'GET', headers: { authorization: `Bearer ${adminToken}` } } as any,
      resTalleresDns,
    )
    expect(resTalleresDns.statusCode).toBe(503)

    // Registro duplicado -> HTTP 409
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({
        ok: false,
        status: 422,
        json: async () => ({ error_code: 'user_already_exists', msg: 'User already registered' }),
      }),
    )
    const resDup = createMockRes()
    await authHandler(
      {
        method: 'POST',
        url: '/api/auth/registro',
        body: { nombre: 'Mariano', email: 'mariano@duocuc.cl', password: 'Password123' },
      } as any,
      resDup,
    )
    expect(resDup.statusCode).toBe(409)
    expect(resDup.body.mensaje).toMatch(/ya existe/i)

    // Prioridad numérica en /api/notificar
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: true, status: 200 }))
    const resNotifyNum = createMockRes()
    await notificarHandler(
      {
        method: 'POST',
        headers: { authorization: `Bearer ${adminToken}` },
        body: { email: 'vol@duocuc.cl', title: 'Aviso', message: 'Reunion', priority: 4 },
      } as any,
      resNotifyNum,
    )
    expect(resNotifyNum.statusCode).toBe(200)
  })

  it('valida header X-Api-Token / X-Gateway-Secret cuando API_GATEWAY_SECRET está configurado', async () => {
    process.env.API_GATEWAY_SECRET = 'gw-token-prod-2026'
    process.env.SUPABASE_KEY = 'fake-service-role-key'
    const adminToken = signSessionJwt({ id: 'a1', email: 'admin@duocuc.cl', roles: ['admin'] })

    const resMissing = createMockRes()
    await talleresHandler(
      { method: 'GET', headers: { authorization: `Bearer ${adminToken}` } } as any,
      resMissing,
    )
    expect(resMissing.statusCode).toBe(401)
    expect(resMissing.body.mensaje).toMatch(/API Gateway/i)

    const resWrong = createMockRes()
    await talleresHandler(
      {
        method: 'GET',
        headers: { authorization: `Bearer ${adminToken}`, 'x-api-token': 'bad-secret' },
      } as any,
      resWrong,
    )
    expect(resWrong.statusCode).toBe(401)

    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({ ok: true, json: async () => [] }),
    )
    const resValid = createMockRes()
    await talleresHandler(
      {
        method: 'GET',
        headers: { authorization: `Bearer ${adminToken}`, 'x-api-token': 'gw-token-prod-2026' },
      } as any,
      resValid,
    )
    expect(resValid.statusCode).toBe(200)
  })

  it('normaliza rol cliente a attendee y rechaza JSON malformado en /api/auth sin HTTP 500', async () => {
    process.env.SUPABASE_KEY = 'fake-service-role-key'
    const clientToken = signSessionJwt({ id: 'c1', email: 'cliente@duocuc.cl', roles: ['cliente'] })

    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({ ok: true, json: async () => [] }),
    )
    const resTalleres = createMockRes()
    await talleresHandler(
      { method: 'GET', headers: { authorization: `Bearer ${clientToken}` } } as any,
      resTalleres,
    )
    expect(resTalleres.statusCode).toBe(200)

    const resPostTaller = createMockRes()
    await talleresHandler(
      { method: 'POST', headers: { authorization: `Bearer ${clientToken}` }, body: { name: 'X' } } as any,
      resPostTaller,
    )
    expect(resPostTaller.statusCode).toBe(403)

    const resBadJson = createMockRes()
    await authHandler(
      { method: 'POST', url: '/api/auth/login', headers: {}, body: '{broken-json' } as any,
      resBadJson,
    )
    expect(resBadJson.statusCode).toBe(400)
    expect(resBadJson.body.success).toBe(false)
  })
})
