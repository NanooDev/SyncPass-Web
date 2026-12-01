import { describe, it, expect, vi, beforeEach } from 'vitest'
import { deriveNtfyTopic, sendPushNotification, getTopicFromBff } from './ntfy.ts'

describe('Servicio de Notificaciones Push ntfy.sh y BFF', () => {
  beforeEach(() => {
    vi.restoreAllMocks()
  })

  describe('deriveNtfyTopic', () => {
    it('genera el tópico exacto, normaliza espacios y cae a default si está vacío o falla WebCrypto', async () => {
      expect(await deriveNtfyTopic('docente.dev@gmail.com')).toBe('app_vibe_8e63635b0c5401804b4b')
      expect(await deriveNtfyTopic('  DOCENTE.DEV@GMAIL.COM  ')).toBe('app_vibe_8e63635b0c5401804b4b')
      expect(await deriveNtfyTopic('')).toBe('app_vibe_default')

      const digestSpy = vi.spyOn(crypto.subtle, 'digest').mockRejectedValueOnce(new Error('No subtle'))
      expect(await deriveNtfyTopic('error@duocuc.cl')).toBe('app_vibe_default')
      digestSpy.mockRestore()
    })
  })

  describe('sendPushNotification', () => {
    it('publica hacia ntfy.sh directo con tags/prioridad y captura error HTTP o red', async () => {
      const mockFetch = vi
        .fn()
        .mockResolvedValueOnce({ ok: true, status: 200 })
        .mockResolvedValueOnce({ ok: false, status: 429 })
        .mockRejectedValueOnce(new Error('Fallo de red simulado'))
      vi.stubGlobal('fetch', mockFetch)

      const okRes = await sendPushNotification({
        email: 'docente.dev@gmail.com',
        title: 'Prueba SyncPass',
        message: 'Contenido de la notificacion',
        priority: 'high',
        tags: ['warning', 'syncpass'],
      })
      expect(okRes).toEqual({
        success: true,
        topic: 'app_vibe_8e63635b0c5401804b4b',
        source: 'ntfy_direct',
      })
      expect(mockFetch).toHaveBeenCalledWith(
        expect.stringContaining('/app_vibe_8e63635b0c5401804b4b'),
        expect.objectContaining({
          headers: expect.objectContaining({ Tags: 'warning,syncpass', Priority: 'high' }),
        }),
      )

      const rateRes = await sendPushNotification({
        title: 'Rate Limit',
        message: 'Aviso sin email',
      })
      expect(rateRes.success).toBe(false)
      expect(rateRes.topic).toBe('app_vibe_default')
      expect(rateRes.error).toBe('Error HTTP 429')

      const netRes = await sendPushNotification({
        email: 'docente.dev@gmail.com',
        title: 'Error Test',
        message: 'Mensaje fallido',
      })
      expect(netRes.success).toBe(false)
      expect(netRes.error).toContain('Fallo de red simulado')
    })

    it('emite via BFF, bloquea en 401/403 sin pasar a fallback, y hace fallback a /api/notificar en error de red', async () => {
      const mockFetch = vi
        .fn()
        .mockResolvedValueOnce({ ok: true, status: 200 })
        .mockResolvedValueOnce({ ok: false, status: 403 })
        .mockRejectedValueOnce(new Error('BFF timeout'))
        .mockResolvedValueOnce({ ok: true, status: 200 })
        .mockRejectedValueOnce(new Error('BFF timeout 2'))
        .mockResolvedValueOnce({ ok: false, status: 502 })
        .mockRejectedValueOnce(new Error('BFF timeout 3'))
        .mockRejectedValueOnce(new Error('Serverless down'))
      vi.stubGlobal('fetch', mockFetch)

      const bffOk = await sendPushNotification({
        email: 'docente@duocuc.cl',
        title: 'Min',
        message: 'Msg',
        priority: 'min',
        useBff: true,
        token: 'jwt-1',
      })
      expect(bffOk.success).toBe(true)
      expect(bffOk.source).toBe('bff')

      const forbidden = await sendPushNotification({
        email: 'docente@duocuc.cl',
        title: 'Denied',
        message: 'Msg',
        priority: 'low',
        useBff: true,
        token: 'jwt-vol',
      })
      expect(forbidden.success).toBe(false)
      expect(forbidden.error).toContain('HTTP 403')

      const fallbackOk = await sendPushNotification({
        email: 'docente@duocuc.cl',
        title: 'Fallback',
        message: 'Msg',
        priority: 'default',
        useBff: true,
        token: 'jwt-admin',
      })
      expect(fallbackOk.success).toBe(true)
      expect(fallbackOk.source).toBe('bff')

      const fallbackHttpErr = await sendPushNotification({
        email: 'docente@duocuc.cl',
        title: 'Fallback Err',
        message: 'Msg',
        priority: 'urgent',
        useBff: true,
      })
      expect(fallbackHttpErr.success).toBe(false)
      expect(fallbackHttpErr.error).toContain('HTTP 502')

      const fallbackNetErr = await sendPushNotification({
        email: 'docente@duocuc.cl',
        title: 'Fallback Net Err',
        message: 'Msg',
        useBff: true,
      })
      expect(fallbackNetErr.success).toBe(false)
      expect(fallbackNetErr.error).toContain('Serverless down')
    })
  })

  describe('getTopicFromBff', () => {
    it('usa /api/notificar/topic y cae a deriveNtfyTopic local si falla BFF', async () => {
      vi.stubGlobal(
        'fetch',
        vi
          .fn()
          .mockResolvedValueOnce({
            ok: true,
            status: 200,
            json: async () => ({ success: true, data: 'app_vibe_custom_topic' }),
          })
          .mockRejectedValueOnce(new Error('Offline')),
      )

      expect(await getTopicFromBff('docente.dev@gmail.com', 'jwt')).toBe('app_vibe_custom_topic')
      expect(await getTopicFromBff('docente.dev@gmail.com')).toBe('app_vibe_8e63635b0c5401804b4b')
    })
  })
})
