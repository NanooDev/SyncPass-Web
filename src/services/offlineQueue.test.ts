import { beforeEach, describe, expect, it, vi } from 'vitest'
import {
  STORAGE_KEY_OFFLINE_QUEUE,
  enqueueOfflineRecord,
  loadOfflineMode,
  loadOfflineQueue,
  removeSyncedRecords,
  saveOfflineMode,
} from './offlineQueue.ts'

describe('offlineQueue (Cola persistente en localStorage)', () => {
  beforeEach(() => {
    vi.restoreAllMocks()
    localStorage.clear()
  })

  it('persiste el estado offline y los registros reales entre recargas y solo limpia los sincronizados', () => {
    saveOfflineMode(true)
    expect(loadOfflineMode()).toBe(true)
    saveOfflineMode(false)
    expect(loadOfflineMode()).toBe(false)

    enqueueOfflineRecord({
      id: 'rec-1',
      tallerId: 'T-101',
      rut: '18.111.222-3',
      nombreBeneficiario: 'Vecino Uno',
      metodo: 'QR',
      timestamp: 1700000000000,
      latitud: -33.5015,
      longitud: -70.6887,
      distanciaMetros: 22,
      estadoValidacion: 'valido',
      deviceId: 'WEB-SYNCPASS-PANEL',
    })
    enqueueOfflineRecord({
      id: '',
      tallerId: 'T-101',
      rut: '19.333.444-5',
      nombreBeneficiario: 'Vecino Dos',
      metodo: 'MANUAL',
      timestamp: 0,
      latitud: -33.5015,
      longitud: -70.6887,
      distanciaMetros: 28,
      estadoValidacion: 'valido',
      deviceId: 'WEB-SYNCPASS-PANEL',
    })

    const persisted = loadOfflineQueue()
    expect(persisted).toHaveLength(2)
    expect(persisted[0].id).toMatch(/^[0-9a-f-]{8,}/i)
    expect(persisted.every((item) => item.sincronizado === false)).toBe(true)

    const afterPartialSync = removeSyncedRecords(['rec-1'])
    expect(afterPartialSync).toHaveLength(1)
    expect(afterPartialSync[0].rut).toBe('19.333.444-5')
  })

  it('respalda JSON corrupto en clave separada, filtra entradas inválidas y lanza error claro si quota excede', () => {
    localStorage.setItem(STORAGE_KEY_OFFLINE_QUEUE, '{json-corrupto')
    expect(loadOfflineQueue()).toEqual([])
    expect(localStorage.getItem(`${STORAGE_KEY_OFFLINE_QUEUE}_corrupt`)).toBe('{json-corrupto')

    localStorage.setItem(STORAGE_KEY_OFFLINE_QUEUE, JSON.stringify({ not: 'an-array' }))
    expect(loadOfflineQueue()).toEqual([])

    localStorage.setItem(
      STORAGE_KEY_OFFLINE_QUEUE,
      JSON.stringify([{ id: 'valid-1', rut: '12.345.678-9' }, { broken: true }, null]),
    )
    expect(loadOfflineQueue()).toHaveLength(1)

    const setSpy = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('QuotaExceededError')
    })
    expect(() =>
      enqueueOfflineRecord({
        id: 'rec-fail',
        tallerId: 'T-1',
        rut: '11.111.111-1',
        nombreBeneficiario: 'Err',
        metodo: 'MANUAL',
        timestamp: 1,
        latitud: -33.5,
        longitud: -70.6,
        distanciaMetros: 5,
        estadoValidacion: 'valido',
      }),
    ).toThrow(/QuotaExceededError/)
    setSpy.mockRestore()
  })
})
