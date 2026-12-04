import type { ReactNode } from 'react'
import { useAuth0 } from '@auth0/auth0-react'
import { useLocation } from 'wouter'
import { useUserRoles } from '../../hooks/use-roles/useRoles.ts'
import { useAuth } from '../../hooks/use-auth/useAuth.ts'

/** Envuelve rutas que exigen login y, opcionalmente, alguno de los roles de SyncPass. */
export default function RequireAuth({
  roles,
  children,
}: {
  roles?: string[]
  children: ReactNode
}) {
  const auth = useAuth()
  const auth0 = useAuth0()
  const userRoles = useUserRoles()
  const [, setLocation] = useLocation()

  const isLoading = auth.isLoading || auth0.isLoading
  const isAuthenticated = auth.isAuthenticated || auth0.isAuthenticated

  if (isLoading) return <p>Cargando...</p>

  if (!isAuthenticated) {
    return (
      <div style={{ maxWidth: '440px', margin: '2rem auto', textAlign: 'center', padding: '0 1rem' }}>
        <h2 style={{ fontSize: '1.25rem', marginBottom: '0.5rem' }}>
          Acceso restringido
        </h2>
        <p style={{ marginBottom: '1rem', color: 'var(--text)' }}>
          Debes iniciar sesión para ver esta página.
        </p>
        {auth.authError && (
          <div
            role="alert"
            style={{
              background: 'rgba(239, 68, 68, 0.12)',
              border: '1px solid rgba(239, 68, 68, 0.35)',
              color: '#ef4444',
              padding: '0.75rem',
              borderRadius: '10px',
              fontSize: '0.84rem',
              marginBottom: '1rem',
              fontWeight: 600,
              textAlign: 'left',
            }}
          >
            {auth.authError}
          </div>
        )}
        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.65rem', alignItems: 'center' }}>
          <button
            style={{
              background: 'var(--brand-indigo, #4f46e5)',
              color: '#ffffff',
              border: 'none',
              borderRadius: '10px',
              padding: '0.7rem 1.6rem',
              fontWeight: 700,
              cursor: 'pointer',
              width: '100%',
              maxWidth: '280px',
            }}
            onClick={() => setLocation('/login')}
          >
            Iniciar sesión o crear cuenta
          </button>
          <button
            type="button"
            style={{
              background: 'transparent',
              color: 'var(--brand-indigo, #4f46e5)',
              border: '1px solid var(--border, #cbd5e1)',
              borderRadius: '10px',
              padding: '0.6rem 1.4rem',
              fontWeight: 600,
              cursor: 'pointer',
              fontSize: '0.88rem',
              width: '100%',
              maxWidth: '280px',
            }}
            onClick={() => {
              if (auth.loginWithCognito) {
                auth.loginWithCognito()
              } else if (auth0.loginWithRedirect) {
                auth0.loginWithRedirect()
              } else {
                setLocation('/login')
              }
            }}
          >
            Continuar con AWS Cognito
          </button>
        </div>
      </div>
    )
  }

  if (roles && !roles.some((r) => userRoles.includes(r))) {
    return (
      <div style={{ maxWidth: '400px', margin: '2rem auto', textAlign: 'center' }}>
        <p>Acceso denegado: se requiere rol {roles.join(' o ')}.</p>
      </div>
    )
  }

  return <>{children}</>
}
