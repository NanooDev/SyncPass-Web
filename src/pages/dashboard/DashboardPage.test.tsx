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

describe('DashboardPage E2E Roles (Docente, Voluntario, Beneficiario, Admin)', () => {
  beforeEach(() => {
    vi.restoreAllMocks()
    localStorage.clear()
    mockRoles = ['admin', 'coordinator', 'volunteer', 'attendee']
  })

  afterEach(() => {
    cleanup()
  })

  it('refleja estado real de la nube, permite crear taller como Docente, encolar asistencias offline como Voluntario, enviar encuesta y notificar como Admin', async () => {
    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input)
      if (url.startsWith('/api/talleres') && (!init?.method || init.method === 'GET')) {
        return {
          ok: true,
          status: 200,
          json: async () => ({
            exito: true,
            datos: [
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
            ],
          }),
        }
      }
      if (url.startsWith('/api/talleres') && init?.method === 'POST') {
        return {
          ok: false,
          status: 503,
          json: async () => ({ exito: false, mensaje: 'Base de datos Supabase inaccesible por DNS' }),
        }
      }
      if (url.startsWith('/api/asistencias') && (!init?.method || init.method === 'GET')) {
        return { ok: true, status: 200, json: async () => ({ exito: true, datos: [] }) }
      }
      if (url.startsWith('/api/asistencias/sync') && init?.method === 'POST') {
        return { ok: true, status: 201, json: async () => ({ exito: true, sincronizados: 1, datos: [] }) }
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

    // 1. Estado nube conectado tras GET /api/talleres 200; ir a vista Docente
    expect(await screen.findByText('Conectado con la nube')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Docente' }))
    expect(screen.getAllByText('Alfabetización Digital').length).toBeGreaterThanOrEqual(1)

    // 2. Docente crea taller cuando servidor retorna 503 -> informa caché local con motivo real
    fireEvent.click(screen.getByRole('button', { name: /Nueva Iniciativa/i }))
    fireEvent.change(screen.getByPlaceholderText(/Taller de Robótica/i), { target: { value: 'Taller E2E Ciudadano' } })
    fireEvent.change(screen.getByPlaceholderText(/Sede Vecinal/i), { target: { value: 'Sede Maipú' } })
    fireEvent.click(screen.getByRole('button', { name: /Crear en Mantenedor/i }))

    expect(await screen.findByText(/Creado en caché local.*Supabase inaccesible/i)).toBeInTheDocument()
    expect(screen.getAllByText('Taller E2E Ciudadano').length).toBeGreaterThanOrEqual(1)

    // 3. Voluntario: activa modo offline, acredita RUT manualmente y luego sincroniza lote
    fireEvent.click(screen.getByRole('button', { name: 'Voluntario' }))
    fireEvent.click(screen.getByRole('button', { name: /En Línea/i }))
    expect(screen.getByText(/Modo Offline Activo/i)).toBeInTheDocument()

    const rutInput = screen.getByPlaceholderText(/19\.823\.456-7/i)
    fireEvent.change(rutInput, { target: { value: '19.823.456-7' } })
    fireEvent.submit(rutInput.closest('form')!)
    expect(await screen.findByText(/Sincronizar 1 pendientes/i)).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: /Sincronizar 1 pendientes/i }))
    expect(await screen.findByText(/Se sincronizaron 1 asistencia\(s\)/i)).toBeInTheDocument()

    // 4. Beneficiario: responde encuesta y puede evaluar otro taller
    fireEvent.click(screen.getByRole('button', { name: 'Beneficiario' }))
    fireEvent.submit(screen.getByRole('button', { name: '5 pts' }).closest('form')!)
    expect(await screen.findByText(/¡Muchas gracias por tu valoración!/i)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /Evaluar otro taller/i })).toBeInTheDocument()

    // 5. Admin: envía notificación push
    fireEvent.click(screen.getByRole('button', { name: 'Admin' }))
    fireEvent.click(screen.getByRole('button', { name: /Enviar Notificación/i }))
    await waitFor(() =>
      expect(screen.getByText(/Notificación enviada exitosamente/i)).toBeInTheDocument(),
    )
  })

  it('muestra indicador honesto Modo local cuando /api/talleres devuelve 503', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({
        ok: false,
        status: 503,
        json: async () => ({ exito: false, mensaje: 'Base de datos Supabase inaccesible' }),
      }),
    )

    render(<DashboardPage />)
    expect(await screen.findByText(/Modo local \(nube no disponible\)/i)).toBeInTheDocument()
  })
})
