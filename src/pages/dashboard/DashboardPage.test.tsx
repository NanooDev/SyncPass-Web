import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import DashboardPage from './DashboardPage.tsx'

let mockRoles = ['admin', 'coordinator', 'volunteer', 'attendee']

vi.mock('../../hooks/use-roles/useRoles.ts', () => ({
  useUserRoles: () => mockRoles,
}))

vi.mock('../../hooks/use-auth/useAuth.ts', () => ({
  useAuth: () => ({
    token: 'header.payload.sig',
    user: { id: 'u1', email: 'admin.test@duocuc.cl', name: 'Mariano Test', roles: mockRoles, authProvider: 'bff' },
    roles: mockRoles,
    isAuthenticated: true,
    isLoading: false,
    authError: null,
  }),
}))

vi.mock('qrcode', () => ({
  default: {
    toCanvas: vi.fn().mockResolvedValue(undefined),
  },
}))

const INITIAL_WORKSHOPS = [
  {
    id: '00000000-0000-0000-0002-000000000001',
    name: 'Alfabetización Digital',
    location: 'Sede Villa El Roble',
    date: 'Hoy, 15:00 hrs',
    attendeesCount: 10,
    capacity: 40,
    status: 'En curso',
    coordinatorName: 'Prof. Mariano',
  },
  {
    id: '00000000-0000-0000-0002-000000000002',
    name: 'Primeros Auxilios Comunitarios',
    location: 'Sede Lo Espejo',
    date: 'Mañana, 10:00 hrs',
    attendeesCount: 30,
    capacity: 30,
    status: 'Activo',
    coordinatorName: 'Prof. Camila',
  },
]

describe('DashboardPage E2E Roles (Docente, Voluntario, Beneficiario, Admin)', () => {
  beforeEach(() => {
    vi.restoreAllMocks()
    localStorage.clear()
    mockRoles = ['admin', 'coordinator', 'volunteer', 'attendee']
  })

  afterEach(() => {
    cleanup()
    vi.unstubAllGlobals()
  })

  it('cubre ciclo completo Docente CRUD/QR/Filtros, Voluntario offline+cámara+QR+sync, Beneficiario encuesta y Admin push', async () => {
    vi.stubGlobal('confirm', vi.fn().mockReturnValue(true))
    const clipboardWrite = vi.fn().mockResolvedValue(undefined)
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: { writeText: clipboardWrite },
    })

    const stopTrack = vi.fn()
    Object.defineProperty(navigator, 'mediaDevices', {
      configurable: true,
      value: {
        getUserMedia: vi
          .fn()
          .mockResolvedValueOnce({ getTracks: () => [{ stop: stopTrack }] })
          .mockRejectedValueOnce(new Error('Permission denied')),
      },
    })

    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input)
      if (url.startsWith('/api/talleres') && (!init?.method || init.method === 'GET')) {
        return {
          ok: true,
          status: 200,
          json: async () => ({ exito: true, datos: INITIAL_WORKSHOPS }),
        }
      }
      if (url.startsWith('/api/talleres') && init?.method === 'POST') {
        return {
          ok: false,
          status: 503,
          json: async () => ({ exito: false, mensaje: 'Base de datos Supabase inaccesible por DNS' }),
        }
      }
      if (url.startsWith('/api/talleres') && init?.method === 'PUT') {
        return {
          ok: true,
          status: 200,
          json: async () => ({ exito: true, talleres: INITIAL_WORKSHOPS }),
        }
      }
      if (url.startsWith('/api/talleres') && init?.method === 'DELETE') {
        return { ok: true, status: 200, json: async () => ({ exito: true, talleres: INITIAL_WORKSHOPS.slice(0, 1) }) }
      }
      if (url.startsWith('/api/asistencias/sync') && init?.method === 'POST') {
        return { ok: true, status: 201, json: async () => ({ exito: true, sincronizados: 2, datos: [] }) }
      }
      if (url.startsWith('/api/asistencias') && init?.method === 'POST') {
        return { ok: true, status: 201, json: async () => ({ exito: true }) }
      }
      if (url.startsWith('/api/asistencias')) {
        return {
          ok: true,
          status: 200,
          json: async () => ({
            exito: true,
            datos: [{ rut: 'BEN-PREV', timestamp: Date.now(), metodo: 'QR' }],
          }),
        }
      }
      if (url.startsWith('/api/encuestas') && init?.method === 'POST') {
        return { ok: true, status: 201, json: async () => ({ exito: true, mensaje: 'Guardada' }) }
      }
      if (url.includes('/api/notificar')) {
        return { ok: true, status: 200, json: async () => ({ exito: true, topic: 'app_vibe_123' }) }
      }
      return { ok: false, status: 404, json: async () => ({}) }
    })
    vi.stubGlobal('fetch', fetchMock)

    render(<DashboardPage />)

    // 1. Docente: nube conectada, filtros, edición, borrado, actualizar y modal QR
    expect(await screen.findByText('Conectado con la nube')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Docente' }))
    expect(screen.getAllByText('Alfabetización Digital').length).toBeGreaterThanOrEqual(1)

    const searchBox = screen.getByPlaceholderText(/Buscar taller por nombre/i)
    fireEvent.change(searchBox, { target: { value: 'Roble' } })
    expect(screen.getAllByText('Primeros Auxilios Comunitarios')).toHaveLength(1)
    fireEvent.change(searchBox, { target: { value: '' } })
    expect(screen.getAllByText('Primeros Auxilios Comunitarios')).toHaveLength(2)
    fireEvent.click(screen.getByRole('button', { name: 'Activo' }))
    fireEvent.click(screen.getByRole('button', { name: /^Todos/i }))

    fireEvent.click(screen.getByRole('button', { name: /Actualizar Talleres/i }))
    await waitFor(() => expect(screen.getByText(/Talleres sincronizados desde la base de datos/i)).toBeInTheDocument())

    // Crear taller con 503
    fireEvent.click(screen.getByRole('button', { name: /Nueva Iniciativa/i }))
    fireEvent.change(screen.getByPlaceholderText(/Taller de Robótica/i), { target: { value: 'Taller E2E Ciudadano' } })
    fireEvent.change(screen.getByPlaceholderText(/Sede Vecinal/i), { target: { value: 'Sede Maipú' } })
    fireEvent.click(screen.getByRole('button', { name: /Crear en Mantenedor/i }))
    expect(await screen.findByText(/Creado en caché local.*Supabase inaccesible/i)).toBeInTheDocument()

    // Editar segundo taller (el de la nube: cupo 40, estado En curso), probar inputs y cancelar antes de guardar
    fireEvent.click(screen.getAllByRole('button', { name: 'Editar' })[1])
    fireEvent.change(screen.getByDisplayValue('40'), { target: { value: '55' } })
    fireEvent.change(screen.getByDisplayValue('En curso'), { target: { value: 'Finalizado' } })
    fireEvent.change(screen.getByDisplayValue('Hoy, 15:00 hrs'), { target: { value: 'Viernes 18:00' } })
    fireEvent.click(screen.getByRole('button', { name: 'Cancelar' }))

    fireEvent.click(screen.getAllByRole('button', { name: 'Editar' })[0])
    fireEvent.click(screen.getByRole('button', { name: /Guardar Cambios/i }))
    expect(await screen.findByText(/actualizado en PostgreSQL/i)).toBeInTheDocument()

    // Clic en segunda estación radar + cerrar toast + botón X para limpiar búsqueda
    fireEvent.click(screen.getAllByTitle(/Haz clic para enfocar/i)[1])
    fireEvent.change(searchBox, { target: { value: 'Filtro' } })
    const clearSearchBtn = searchBox.parentElement?.querySelector('button')
    if (clearSearchBtn) fireEvent.click(clearSearchBtn)

    fireEvent.click(screen.getAllByRole('button', { name: 'Eliminar' })[0])
    expect(await screen.findByText(/eliminada de la base de datos/i)).toBeInTheDocument()
    const dismissToast = screen.getByText(/eliminada de la base de datos/i).parentElement?.querySelector('button')
    if (dismissToast) fireEvent.click(dismissToast)

    // Modal QR Docente: Descargar PNG + Copiar Enlace + Cerrar
    fireEvent.click(screen.getByRole('button', { name: /Generar Pase QR del Taller/i }))
    vi.spyOn(HTMLCanvasElement.prototype, 'toDataURL').mockReturnValue('data:image/png;base64,abc')
    fireEvent.click(screen.getByRole('button', { name: /Descargar PNG/i }))
    fireEvent.click(screen.getByRole('button', { name: /Copiar Enlace/i }))
    expect(clipboardWrite).toHaveBeenCalled()
    fireEvent.click(screen.getByRole('button', { name: /Cerrar Pase/i }))

    // 2. Voluntario: cámara activa/error, modo offline, acreditación manual + QR simulado + sync
    fireEvent.click(screen.getByRole('button', { name: 'Voluntario' }))
    fireEvent.click(screen.getByRole('button', { name: /Activar Cámara/i }))
    expect(await screen.findByRole('button', { name: /Apagar Cámara/i })).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: /Apagar Cámara/i }))
    expect(stopTrack).toHaveBeenCalled()
    fireEvent.click(screen.getByRole('button', { name: /Activar Cámara/i }))
    expect(await screen.findByText(/No se pudo acceder a la cámara física/i)).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: /En Línea/i }))
    expect(screen.getByText(/Modo Offline Activo/i)).toBeInTheDocument()

    const rutInput = screen.getByPlaceholderText(/19\.823\.456-7/i)
    fireEvent.change(rutInput, { target: { value: '19.823.456-7' } })
    fireEvent.submit(rutInput.closest('form')!)
    fireEvent.click(screen.getByRole('button', { name: /Escanear Pase QR/i }))
    expect(await screen.findByText(/Sincronizar 2 pendientes/i)).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: /Sincronizar 2 pendientes/i }))
    expect(await screen.findByText(/Se sincronizaron 2 asistencia\(s\)/i)).toBeInTheDocument()

    // 3. Beneficiario: credencial dinámica del usuario conectado + puntuar y resetear encuesta
    fireEvent.click(screen.getByRole('button', { name: 'Beneficiario' }))
    expect(screen.getByText('Mariano Test')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: '4 pts' }))
    fireEvent.change(screen.getByPlaceholderText(/contenido fue muy claro/i), { target: { value: 'Excelente guía' } })
    fireEvent.submit(screen.getByRole('button', { name: '5 pts' }).closest('form')!)
    expect(await screen.findByText(/¡Muchas gracias por tu valoración!/i)).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: /Evaluar otro taller/i }))
    expect(screen.getByRole('button', { name: /Enviar Encuesta/i })).toBeInTheDocument()

    // 4. Admin: notificación push exitosa
    fireEvent.click(screen.getByRole('button', { name: 'Admin' }))
    fireEvent.click(screen.getByRole('button', { name: /Enviar Notificación/i }))
    await waitFor(() =>
      expect(screen.getByText(/Notificación enviada exitosamente/i)).toBeInTheDocument(),
    )
  }, 15000)

  it('mantiene cola offline si falla /api/asistencias/sync, respalda en errores HTTP y maneja errores de encuesta/push', async () => {
    mockRoles = ['volunteer', 'attendee']
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input)
        if (url.startsWith('/api/talleres')) {
          return { ok: false, status: 503, json: async () => ({ mensaje: 'Supabase pausado' }) }
        }
        if (url.startsWith('/api/asistencias/sync')) {
          return { ok: false, status: 503, json: async () => ({ exito: false, mensaje: 'Supabase offline' }) }
        }
        if (url.startsWith('/api/asistencias') && init?.method === 'POST') {
          return { ok: false, status: 500, json: async () => ({ mensaje: 'Error interno' }) }
        }
        if (url.startsWith('/api/encuestas') && init?.method === 'POST') {
          return { ok: false, status: 500, json: async () => ({ mensaje: 'Error al guardar encuesta' }) }
        }
        if (url.includes('/api/notificar')) {
          return { ok: false, status: 403, json: async () => ({ mensaje: 'Prohibido' }) }
        }
        return { ok: false, status: 500, json: async () => ({}) }
      }),
    )

    const { unmount } = render(<DashboardPage />)
    expect(await screen.findByText('Modo local (nube no disponible)')).toBeInTheDocument()

    // Voluntario sin permisos de Docente ni Admin no ve esas pestañas (RBAC real)
    expect(screen.queryByRole('button', { name: 'Docente' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Admin' })).not.toBeInTheDocument()
    const rutInput = screen.getByPlaceholderText(/19\.823\.456-7/i)
    fireEvent.change(rutInput, { target: { value: '12.345.678-9' } })
    fireEvent.submit(rutInput.closest('form')!)
    expect(await screen.findByText(/Sincronizar 1 pendientes/i)).toBeInTheDocument()

    // Sincronizar falla -> cola intacta
    fireEvent.click(screen.getByRole('button', { name: /Sincronizar 1 pendientes/i }))
    expect(await screen.findByText(/registros siguen guardados localmente/i)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /Sincronizar 1 pendientes/i })).toBeInTheDocument()

    // Beneficiario error encuesta (como attendee puro)
    unmount()
    mockRoles = ['attendee']
    const benView = render(<DashboardPage />)
    await screen.findByText('Modo local (nube no disponible)')
    fireEvent.submit(screen.getByRole('button', { name: '5 pts' }).closest('form')!)
    expect(await screen.findByText(/Error al guardar encuesta/i)).toBeInTheDocument()
    benView.unmount()

    // Admin error push
    mockRoles = ['admin']
    render(<DashboardPage />)
    await screen.findByText('Modo local (nube no disponible)')
    fireEvent.click(screen.getByRole('button', { name: /Enviar Notificación/i }))
    expect(await screen.findByText(/No se pudo enviar la notificación/i)).toBeInTheDocument()
  })
})
