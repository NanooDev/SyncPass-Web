import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { ROLES_CLAIM, AUTH0_AUDIENCE } from '../../config/auth.ts'
import UsersPage from './UsersPage.tsx'

const mockGetToken = vi.fn()
const mockLoginRedirect = vi.fn()
let mockAuthToken: string | null = null

vi.mock('../../hooks/use-auth/useAuth.ts', () => ({
  useAuth: () => ({
    token: mockAuthToken,
  }),
}))

vi.mock('@auth0/auth0-react', () => ({
  useAuth0: () => ({
    getAccessTokenSilently: mockGetToken,
    loginWithRedirect: mockLoginRedirect,
    user: { email: 'a@test.cl', [ROLES_CLAIM]: ['admin'] },
  }),
}))

const BFF_USERS = [
  { id: '1', nombre: 'Admin Uno', email: 'admin@sync-pass.test', role: 'admin', activo: true },
  { id: '2', nombre: 'Vol Uno', email: 'voluntario@sync-pass.test', role: 'volunteer', activo: false },
]

describe('UsersPage', () => {
  afterEach(() => {
    cleanup()
    mockAuthToken = null
    vi.unstubAllGlobals()
    vi.clearAllMocks()
  })

  it('pide el token, muestra usuarios con Bearer y permite crear, pausar, reactivar, sincronizar y eliminar cuentas', async () => {
    mockGetToken.mockResolvedValue('tok-auth0')
    vi.stubGlobal('confirm', vi.fn().mockReturnValue(true))
    const mockFetch = vi.fn().mockResolvedValue({ ok: true, json: async () => BFF_USERS })
    vi.stubGlobal('fetch', mockFetch)

    render(<UsersPage />)
    expect(await screen.findByText('admin@sync-pass.test')).toBeInTheDocument()
    expect(screen.getByText('voluntario@sync-pass.test')).toBeInTheDocument()
    expect(mockGetToken).toHaveBeenCalledWith({
      authorizationParams: { audience: AUTH0_AUDIENCE },
    })

    // Botón sincronizar lista manual
    fireEvent.click(screen.getByRole('button', { name: /Sincronizar lista/i }))
    await waitFor(() =>
      expect(screen.getByText(/Directorio de personas actualizado desde la base de datos/i)).toBeInTheDocument(),
    )

    // Cancelar modal y luego crear nuevo usuario
    fireEvent.click(screen.getByText('+ Agregar persona'))
    fireEvent.click(screen.getByRole('button', { name: 'Cancelar' }))
    expect(screen.queryByText(/Agregar persona al equipo/i)).not.toBeInTheDocument()

    fireEvent.click(screen.getByText('+ Agregar persona'))
    fireEvent.change(screen.getByPlaceholderText('Ej. Camila Rojas'), { target: { value: 'Camila Rojas' } })
    fireEvent.change(screen.getByPlaceholderText('camila.rojas@duocuc.cl'), { target: { value: 'camila@duocuc.cl' } })
    fireEvent.click(screen.getByText('Guardar'))
    expect(await screen.findByText(/Se agregó a "Camila Rojas"/i)).toBeInTheDocument()

    // Pausar, reactivar y quitar usuario
    fireEvent.click(screen.getByRole('button', { name: 'Pausar' }))
    expect(await screen.findByText(/pausada/i)).toBeInTheDocument()
    fireEvent.click(screen.getAllByRole('button', { name: 'Reactivar' })[0])
    expect(await screen.findByText(/reactivada/i)).toBeInTheDocument()

    // Cancelar eliminación (confirm false) no elimina
    vi.stubGlobal('confirm', vi.fn().mockReturnValueOnce(false).mockReturnValueOnce(true))
    fireEvent.click(screen.getAllByText('Quitar')[0])
    expect(screen.queryByText(/eliminada/i)).not.toBeInTheDocument()

    fireEvent.click(screen.getAllByText('Quitar')[0])
    expect(await screen.findByText(/eliminada/i)).toBeInTheDocument()
  })

  it('maneja errores HTTP y de red en creación, actualización y borrado sin mentir al usuario', async () => {
    mockAuthToken = 'tok-session'
    vi.stubGlobal('confirm', vi.fn().mockReturnValue(true))
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce({ ok: true, json: async () => ({ datos: BFF_USERS }) })
      .mockResolvedValueOnce({ ok: false, status: 409, json: async () => ({ mensaje: 'Correo duplicado' }) })
      .mockResolvedValueOnce({ ok: false, status: 503, json: async () => ({ mensaje: 'Supabase pausado' }) })
      .mockRejectedValueOnce(new Error('Network down'))
    vi.stubGlobal('fetch', fetchMock)

    render(<UsersPage />)
    expect(await screen.findByText('admin@sync-pass.test')).toBeInTheDocument()

    fireEvent.click(screen.getByText('+ Agregar persona'))
    fireEvent.change(screen.getByPlaceholderText('Ej. Camila Rojas'), { target: { value: 'Dup' } })
    fireEvent.change(screen.getByPlaceholderText('camila.rojas@duocuc.cl'), { target: { value: 'dup@duocuc.cl' } })
    fireEvent.click(screen.getByText('Guardar'))
    expect(await screen.findByText('Correo duplicado')).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Pausar' }))
    expect(await screen.findByText('Supabase pausado')).toBeInTheDocument()

    fireEvent.click(screen.getAllByText('Quitar')[0])
    expect(await screen.findByText(/Error de red al eliminar usuario/i)).toBeInTheDocument()
  })

  it('muestra error explícito si falla carga inicial o redirige en consent_required', async () => {
    mockAuthToken = 'tok-session'
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('Network fail')))
    const { unmount } = render(<UsersPage />)
    expect(await screen.findByText(/no se pudo cargar/i)).toBeInTheDocument()
    unmount()

    mockAuthToken = null
    mockGetToken.mockRejectedValue(
      Object.assign(new Error('Consent required'), { error: 'consent_required' }),
    )
    mockLoginRedirect.mockResolvedValue(undefined)
    render(<UsersPage />)
    await vi.waitFor(() =>
      expect(mockLoginRedirect).toHaveBeenCalledWith({
        authorizationParams: { audience: AUTH0_AUDIENCE },
      }),
    )
  })
})
