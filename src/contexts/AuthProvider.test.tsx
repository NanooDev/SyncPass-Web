import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { useAuth } from '../hooks/use-auth/useAuth.ts'
import { AuthProvider } from './AuthProvider.tsx'
import * as pkce from '../config/cognito-pkce.ts'

function encodeJwt(payload: Record<string, unknown>): string {
  const b64 = (obj: unknown) =>
    btoa(JSON.stringify(obj)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
  return `${b64({ alg: 'HS256', typ: 'JWT' })}.${b64(payload)}.signature`
}

function AuthConsumerProbe() {
  const auth = useAuth()
  return (
    <div>
      <span data-testid="auth-state">{auth.isAuthenticated ? 'auth' : 'guest'}</span>
      <span data-testid="auth-email">{auth.user?.email || ''}</span>
      <span data-testid="auth-roles">{auth.roles.join(',')}</span>
      <span data-testid="auth-err">{auth.authError || ''}</span>
      <button onClick={() => auth.loginWithCognito()}>Cognito</button>
      <button onClick={() => auth.clearAuthError()}>ClearErr</button>
      <button onClick={() => auth.logout()}>Logout</button>
      <button
        onClick={() =>
          auth.loginWithToken(
            encodeJwt({
              sub: 'u9',
              email: 'docente@duocuc.cl',
              name: 'Docente Demo',
              'cognito:groups': ['coordinator'],
              exp: Math.floor(Date.now() / 1000) + 3600,
            }),
            {},
            'cognito',
          )
        }
      >
        LoginValid
      </button>
      <button onClick={() => auth.loginWithToken('bad.jwt.token')}>LoginInvalid</button>
    </div>
  )
}

describe('AuthProvider (JWT Restore, PKCE Callback y Protección CSRF)', () => {
  const originalLocation = window.location

  beforeEach(() => {
    vi.restoreAllMocks()
    localStorage.clear()
    sessionStorage.clear()
    window.history.replaceState(null, '', '/')
  })

  afterEach(() => {
    cleanup()
    vi.unstubAllGlobals()
    Object.defineProperty(window, 'location', {
      configurable: true,
      value: originalLocation,
    })
    window.history.replaceState(null, '', '/')
  })

  it('restaura sesión JWT vigente y limpia storage si encuentra JSON corrupto o token expirado', () => {
    // JWT estructuralmente válido pero expirado -> rechaza sin sesión fantasma y limpia storage
    const expiredTok = encodeJwt({
      sub: 'u-exp',
      email: 'exp@duocuc.cl',
      roles: ['admin'],
      exp: Math.floor(Date.now() / 1000) - 120,
    })
    localStorage.setItem('syncpass_token', expiredTok)
    localStorage.setItem('syncpass_user', JSON.stringify({ id: 'u-exp', email: 'exp@duocuc.cl', roles: ['admin'] }))
    const expiredMount = render(
      <AuthProvider>
        <AuthConsumerProbe />
      </AuthProvider>,
    )
    expect(screen.getByTestId('auth-state')).toHaveTextContent('guest')
    expect(localStorage.getItem('syncpass_token')).toBeNull()
    expiredMount.unmount()

    localStorage.setItem('syncpass_token', 'not-a-jwt')
    localStorage.setItem('syncpass_user', '{corrupt-json')
    const { unmount } = render(
      <AuthProvider>
        <AuthConsumerProbe />
      </AuthProvider>,
    )
    expect(screen.getByTestId('auth-state')).toHaveTextContent('guest')
    expect(localStorage.getItem('syncpass_token')).toBeNull()
    unmount()

    // Token válido con roles alias español
    const validTok = encodeJwt({
      sub: 'u1',
      email: 'admin@duocuc.cl',
      roles: ['administrador', 'voluntario'],
      exp: Math.floor(Date.now() / 1000) + 3600,
    })
    localStorage.setItem('syncpass_token', validTok)
    localStorage.setItem(
      'syncpass_user',
      JSON.stringify({ id: 'u1', email: 'admin@duocuc.cl', roles: ['admin'], authProvider: 'bff' }),
    )
    render(
      <AuthProvider>
        <AuthConsumerProbe />
      </AuthProvider>,
    )
    expect(screen.getByTestId('auth-state')).toHaveTextContent('auth')
    expect(screen.getByTestId('auth-roles')).toHaveTextContent('admin,volunteer')

    fireEvent.click(screen.getByText('LoginInvalid'))
    expect(screen.getByTestId('auth-state')).toHaveTextContent('guest')
    expect(screen.getByTestId('auth-err')).toHaveTextContent(/inválido o ha expirado/i)

    fireEvent.click(screen.getByText('ClearErr'))
    expect(screen.getByTestId('auth-err')).toHaveTextContent('')

    fireEvent.click(screen.getByText('LoginValid'))
    expect(screen.getByTestId('auth-roles')).toHaveTextContent('coordinator')

    const startSpy = vi.spyOn(pkce, 'startCognitoLogin').mockResolvedValue(undefined)
    fireEvent.click(screen.getByText('Cognito'))
    expect(startSpy).toHaveBeenCalledWith(expect.stringContaining('https://'), expect.any(String), expect.any(String))
  })

  it('rechaza callback PKCE cuando falta state o no coincide (CSRF) y limpia credenciales', async () => {
    sessionStorage.setItem('cognito_oauth_state', 'expected-state')
    sessionStorage.setItem('cognito_code_verifier', 'verifier-xyz')
    window.history.replaceState(null, '', '/?code=abc&state=forged-state')

    render(
      <AuthProvider>
        <AuthConsumerProbe />
      </AuthProvider>,
    )

    await waitFor(() =>
      expect(screen.getByTestId('auth-err')).toHaveTextContent(/estado OAuth inválida o ausente/i),
    )
    expect(screen.getByTestId('auth-state')).toHaveTextContent('guest')
    expect(sessionStorage.getItem('cognito_oauth_state')).toBeNull()
    expect(sessionStorage.getItem('cognito_code_verifier')).toBeNull()
  })

  it('muestra authError cuando Cognito redirige con ?error= o #error_description= y limpia la URL', async () => {
    window.history.replaceState(null, '', '/?error=invalid_scope&error_description=Bad+scope')

    const { unmount } = render(
      <AuthProvider>
        <AuthConsumerProbe />
      </AuthProvider>,
    )

    await waitFor(() =>
      expect(screen.getByTestId('auth-err')).toHaveTextContent(/AWS Cognito rechazó el inicio de sesión: Bad scope/i),
    )
    expect(window.location.search).toBe('')
    unmount()

    window.history.replaceState(null, '', '/#error_description=Link+expired')
    render(
      <AuthProvider>
        <AuthConsumerProbe />
      </AuthProvider>,
    )
    await waitFor(() =>
      expect(screen.getByTestId('auth-err')).toHaveTextContent(/Error de verificación en el enlace: Link expired/i),
    )
  })

  it('completa intercambio PKCE válido en callback sin redirigir cuando está en ruta distinta y permite logout', async () => {
    const idToken = encodeJwt({
      sub: 'cog-sub-1',
      email: 'vecino@duocuc.cl',
      name: 'Vecino Cognito',
      'cognito:groups': ['beneficiario'],
      exp: Math.floor(Date.now() / 1000) + 3600,
    })
    sessionStorage.setItem('cognito_oauth_state', 'st-123')
    sessionStorage.setItem('cognito_code_verifier', 'ver-123')
    window.history.replaceState(null, '', '/callback?code=ok-code&state=st-123')

    const exSpy = vi.spyOn(pkce, 'exchangeCodeForTokens').mockResolvedValue({
      id_token: idToken,
      access_token: idToken,
    })

    render(
      <AuthProvider>
        <AuthConsumerProbe />
      </AuthProvider>,
    )

    await waitFor(() => expect(screen.getByTestId('auth-state')).toHaveTextContent('auth'))
    expect(exSpy).toHaveBeenCalled()
    expect(screen.getByTestId('auth-email')).toHaveTextContent('vecino@duocuc.cl')
    expect(screen.getByTestId('auth-roles')).toHaveTextContent('attendee')

    const originalLoc = window.location
    Object.defineProperty(window, 'location', {
      configurable: true,
      value: { ...originalLoc, href: 'http://localhost:5173/dashboard', pathname: '/dashboard', search: '' },
    })
    fireEvent.click(screen.getByText('Logout'))
    expect(screen.getByTestId('auth-state')).toHaveTextContent('guest')
    expect(localStorage.getItem('syncpass_token')).toBeNull()
    expect(window.location.href).toContain('logout')
    Object.defineProperty(window, 'location', { configurable: true, value: originalLoc })
  })
})
