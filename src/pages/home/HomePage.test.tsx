import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import HomePage from './HomePage.tsx'

let mockAuthenticated = false
let mockUser: { email: string; name?: string } | null = null
let mockAuthError: string | null = null
const mockLoginWithCognito = vi.fn()
const mockClearAuthError = vi.fn()
const mockLoginWithRedirect = vi.fn()
const mockSetLocation = vi.fn()

vi.mock('wouter', async (importOriginal) => {
  const actual = await importOriginal<typeof import('wouter')>()
  return {
    ...actual,
    useLocation: () => ['/', mockSetLocation],
    Link: ({ href, children, className }: { href: string; children: React.ReactNode; className?: string }) => (
      <a href={href} className={className}>
        {children}
      </a>
    ),
  }
})

vi.mock('@auth0/auth0-react', () => ({
  useAuth0: () => ({
    isAuthenticated: false,
    loginWithRedirect: mockLoginWithRedirect,
  }),
}))

vi.mock('../../hooks/use-auth/useAuth.ts', () => ({
  useAuth: () => ({
    isAuthenticated: mockAuthenticated,
    user: mockUser,
    authError: mockAuthError,
    clearAuthError: mockClearAuthError,
    loginWithCognito: mockLoginWithCognito,
    switchRole: vi.fn(),
  }),
}))

vi.mock('qrcode', () => ({
  default: {
    toCanvas: vi.fn().mockResolvedValue(undefined),
  },
}))

describe('HomePage (Portada Vinculación con el Medio)', () => {
  beforeEach(() => {
    vi.restoreAllMocks()
    mockAuthenticated = false
    mockUser = null
    mockAuthError = null
    mockLoginWithCognito.mockClear()
    mockClearAuthError.mockClear()
    mockLoginWithRedirect.mockClear()
    mockSetLocation.mockClear()
  })

  afterEach(() => {
    cleanup()
  })

  it('muestra propuesta de valor comunitaria, QR interactivo con chime e ingreso con Cognito sin sesión', () => {
    const startOsc = vi.fn()
    const stopOsc = vi.fn()
    vi.stubGlobal(
      'AudioContext',
      vi.fn().mockImplementation(function MockAudio() {
        return {
          currentTime: 0,
          destination: {},
          createOscillator: () => ({
            type: 'sine',
            frequency: { setValueAtTime: vi.fn(), exponentialRampToValueAtTime: vi.fn() },
            connect: vi.fn(),
            start: startOsc,
            stop: stopOsc,
          }),
          createGain: () => ({
            gain: { setValueAtTime: vi.fn(), exponentialRampToValueAtTime: vi.fn() },
            connect: vi.fn(),
          }),
        }
      }),
    )

    render(<HomePage />)
    expect(screen.getByText(/sin planillas de papel ni filas/i)).toBeInTheDocument()
    expect(screen.getByText(/3 sedes/i)).toBeInTheDocument()
    expect(screen.getByText(/Funciona aunque no haya señal en la sede/i)).toBeInTheDocument()
    expect(screen.getByText(/Participante Demo · BEN-00101/i)).toBeInTheDocument()
    expect(screen.getByText(/UID: DEMO-SYNCPASS/i)).toBeInTheDocument()

    // Toggle interactivo de tarjeta QR 3D y síntesis de sonido
    const toggleTarget = screen.getByText(/QR Real: ¡Escanéalo con tu celular!/i)
    fireEvent.click(toggleTarget)
    expect(screen.getByText(/Verificado en 1\.2 segundos/i)).toBeInTheDocument()
    expect(startOsc).toHaveBeenCalled()

    // Login Cognito desde CTA secundario
    fireEvent.click(screen.getByRole('button', { name: /Ingresar con cuenta Duoc/i }))
    expect(mockLoginWithCognito).toHaveBeenCalled()
  })

  it('muestra error de autenticación en HomePage y permite cerrarlo', () => {
    mockAuthError = 'AWS Cognito rechazó el login (invalid_client_secret)'
    render(<HomePage />)
    expect(screen.getByRole('alert')).toHaveTextContent(/invalid_client_secret/i)
    fireEvent.click(screen.getByRole('button', { name: /Cerrar aviso/i }))
    expect(mockClearAuthError).toHaveBeenCalled()
  })

  it('muestra tarjetas de los 4 roles cuando hay sesión activa y redirige a /dashboard', () => {
    mockAuthenticated = true
    mockUser = { email: 'docente@duocuc.cl', name: 'Mariano Docente' }

    render(<HomePage />)
    expect(screen.getByText(/Bienvenido a SyncPass, Mariano Docente/i)).toBeInTheDocument()
    expect(screen.getByText('MD')).toBeInTheDocument()
    expect(screen.getByText('Mariano Docente')).toBeInTheDocument()
    expect(screen.getByText(/IDENTIDAD VALIDADA/i)).toBeInTheDocument()
    expect(screen.getByText('Docente Coordinador')).toBeInTheDocument()
    expect(screen.getByText('Estudiante Voluntario')).toBeInTheDocument()
    expect(screen.getByText('Beneficiario Comunitario')).toBeInTheDocument()
    expect(screen.getByText('Administrador General')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Ingresar con cuenta Duoc/i })).not.toBeInTheDocument()

    fireEvent.click(screen.getByText('Ingresar como Docente'))
    fireEvent.click(screen.getByText('Ingresar como Voluntario'))
    fireEvent.click(screen.getByText('Ingresar como Vecino'))
    fireEvent.click(screen.getByText('Ingresar como Admin'))
    expect(mockSetLocation).toHaveBeenCalledTimes(4)
    expect(mockSetLocation).toHaveBeenCalledWith('/dashboard')
  })
})
