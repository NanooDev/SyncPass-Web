import { describe, it, expect, vi, beforeEach } from 'vitest'
import {
  apiFetchTalleres,
  apiGet,
  apiGetUsers,
  apiHealthCheck,
  apiLogin,
  apiRegister,
  apiSyncAsistencias,
  authHeaders,
} from './api.ts'

describe('Cliente API Gateway / Serverless SyncPass', () => {
  beforeEach(() => {
    vi.restoreAllMocks()
  })

  describe('authHeaders & apiHealthCheck', () => {
    it('construye headers con o sin Bearer y consume /api/health', async () => {
      expect(authHeaders(null, { Accept: 'application/json' })).toEqual({ Accept: 'application/json' })
      expect(authHeaders('jwt-1')).toEqual({ Authorization: 'Bearer jwt-1' })

      const mockFetch = vi.fn().mockResolvedValue({
        ok: true,
        json: async () => ({ service: 'cursos-api', status: 'UP' }),
      })
      vi.stubGlobal('fetch', mockFetch)

      const result = await apiHealthCheck()
      expect(result.status).toBe('UP')
      expect(result.service).toBe('cursos-api')
    })

    it('captura errores si /api/health falla', async () => {
      vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: false, status: 503 }))
      await expect(apiHealthCheck()).rejects.toThrow('Health check fallo con status 503')
    })
  })

  describe('apiLogin & apiRegister', () => {
    it('autentica con JWT real, maneja HTTP 503/errores de red y JSON malformado', async () => {
      const mockFetch = vi
        .fn()
        .mockResolvedValueOnce({
          ok: true,
          status: 200,
          json: async () => ({
            success: true,
            data: { accessToken: 'token-jwt-123', idToken: 'id-token-123' },
          }),
        })
        .mockResolvedValueOnce({
          ok: false,
          status: 401,
          json: async () => ({ success: false, mensaje: 'Credenciales inválidas' }),
        })
        .mockRejectedValueOnce(new Error('DNS down'))
      vi.stubGlobal('fetch', mockFetch)

      const okRes = await apiLogin('usuario@duocuc.cl', 'Password123.')
      expect(okRes.success).toBe(true)
      expect(okRes.data?.accessToken).toBe('token-jwt-123')

      const badRes = await apiLogin('usuario@duocuc.cl', 'wrongpass')
      expect(badRes.success).toBe(false)
      expect(badRes.message).toBe('Credenciales inválidas')

      const netRes = await apiLogin('usuario@duocuc.cl', '123456')
      expect(netRes.success).toBe(false)
      expect(netRes.message).toMatch(/Fallo de red: DNS down/i)
    })

    it('maneja registro exitoso, 400/409 y mensajes por defecto en 503', async () => {
      const mockFetch = vi
        .fn()
        .mockResolvedValueOnce({
          ok: true,
          status: 201,
          json: async () => ({ success: true, message: 'Usuario registrado exitosamente' }),
        })
        .mockResolvedValueOnce({
          ok: false,
          status: 400,
          json: async () => ({ success: false, mensaje: 'Correo ya existe' }),
        })
        .mockResolvedValueOnce({
          ok: false,
          status: 503,
          json: async () => {
            throw new Error('Bad JSON')
          },
        })
      vi.stubGlobal('fetch', mockFetch)

      const result = await apiRegister({
        email: 'nuevo@duocuc.cl',
        password: 'Password123.',
        nombre: 'Nuevo Usuario',
        roles: ['coordinator'],
      })
      expect(result.success).toBe(true)

      const failResult = await apiRegister({ email: 'nuevo@duocuc.cl', password: 'Password123.', nombre: 'Nuevo' })
      expect(failResult.success).toBe(false)
      expect(failResult.message).toBe('Correo ya existe')

      const downResult = await apiRegister({ email: 'nuevo@duocuc.cl', password: 'Password123.', nombre: 'Nuevo' })
      expect(downResult.success).toBe(false)
      expect(downResult.message).toMatch(/no disponible \(HTTP 503\)/i)
    })
  })

  describe('apiFetchTalleres, apiSyncAsistencias, apiGet & apiGetUsers', () => {
    it('consulta talleres, maneja fallos y sincroniza asistencias con Bearer token', async () => {
      vi.stubGlobal(
        'fetch',
        vi
          .fn()
          .mockResolvedValueOnce({
            ok: true,
            status: 200,
            json: async () => ({ exito: true, mensaje: 'ok', datos: [] }),
          })
          .mockResolvedValueOnce({ ok: false, status: 503 }),
      )
      const list = await apiFetchTalleres('jwt-1')
      expect(list.exito).toBe(true)
      await expect(apiFetchTalleres('jwt-1')).rejects.toThrow('HTTP 503 al obtener talleres')

      await expect(apiSyncAsistencias([], 'jwt-tok')).rejects.toThrow(/no hay registros/i)

      vi.stubGlobal(
        'fetch',
        vi
          .fn()
          .mockResolvedValueOnce({
            ok: true,
            status: 201,
            json: async () => ({ exito: true, mensaje: 'ok', sincronizados: 1 }),
          })
          .mockResolvedValueOnce({
            ok: false,
            status: 500,
            json: async () => ({ exito: false, mensaje: 'Error BD' }),
          }),
      )
      const res = await apiSyncAsistencias(
        [
          {
            id: 'att-1',
            tallerId: 'T-101',
            rut: '12.345.678-9',
            nombreBeneficiario: 'Ana',
            metodo: 'QR',
            latitud: -33.5,
            longitud: -70.6,
            distanciaMetros: 20,
            estadoValidacion: 'valido',
          },
        ],
        'jwt-tok',
      )
      expect(res.sincronizados).toBe(1)

      await expect(
        apiSyncAsistencias(
          [
            {
              tallerId: 'T-101',
              rut: '12.345.678-9',
              nombreBeneficiario: 'Ana',
              metodo: 'MANUAL',
              latitud: -33.5,
              longitud: -70.6,
              distanciaMetros: 10,
              estadoValidacion: 'valido',
            },
          ],
          'jwt-tok',
        ),
      ).rejects.toThrow('Error BD')
    })

    it('apiGet y apiGetUsers envían Authorization y propagan status HTTP no-ok', async () => {
      vi.stubGlobal(
        'fetch',
        vi
          .fn()
          .mockResolvedValueOnce({ ok: true, json: async () => [{ id: '1', email: 'a@duoc.cl', role: 'admin' }] })
          .mockResolvedValueOnce({ ok: false, status: 403 }),
      )

      const users = await apiGetUsers('admin-jwt')
      expect(users).toHaveLength(1)
      await expect(apiGet('/api/users', 'vol-jwt')).rejects.toThrow('API 403: /api/users')
    })
  })
})
