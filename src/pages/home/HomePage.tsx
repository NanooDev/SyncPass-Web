import { useState, useEffect, useRef } from 'react'
import { useAuth0 } from '@auth0/auth0-react'
import { Link, useLocation } from 'wouter'
import QRCode from 'qrcode'
import { useDocumentTitle } from '../../hooks/use-document-title/useDocumentTitle.ts'
import { useAuth } from '../../hooks/use-auth/useAuth.ts'
import { useUserRoles } from '../../hooks/use-roles/useRoles.ts'
import { ROLE_LABELS } from '../../config/auth.ts'
import styles from './HomePage.module.css'

/** Calcula 2 iniciales legibles para el avatar de credencial SyncPass. */
function getPassInitials(label: string): string {
  const parts = label.trim().split(/[\s._-]+/).filter(Boolean)
  if (parts.length >= 2) {
    return `${parts[0].charAt(0)}${parts[1].charAt(0)}`.toUpperCase()
  }
  const clean = (parts[0] || 'SP').slice(0, 2)
  return clean.toUpperCase() || 'SP'
}

/** Genera un identificador sintético estable por usuario sin exponer datos personales. */
function buildCredentialUid(seed: string): string {
  let hash = 0
  for (let i = 0; i < seed.length; i += 1) {
    hash = ((hash * 31) + seed.charCodeAt(i)) >>> 0
  }
  const code = String(hash % 9000 + 1000)
  return `SP-${code}-SYNCPASS`
}

export default function HomePage() {
  useDocumentTitle('Sync Pass | Vinculación Territorial Duoc UC')

  const auth = useAuth()
  const auth0 = useAuth0()
  const userRoles = useUserRoles()
  const [, setLocation] = useLocation()

  const isAuthenticated = auth.isAuthenticated || auth0.isAuthenticated
  const user = auth.user
  const activeEmail = user?.email || auth0.user?.email || ''
  const rawDisplayName = user?.name?.trim() || auth0.user?.name?.trim() || activeEmail.split('@')[0] || ''
  const passName = isAuthenticated && rawDisplayName ? rawDisplayName : 'Participante Demo · BEN-00101'
  const primaryRoleSlug = userRoles[0] || 'attendee'
  const passRoleLabel = isAuthenticated
    ? `${ROLE_LABELS[primaryRoleSlug] ?? 'Participante Comunitario'} · Duoc UC`
    : 'Ejemplo de Credencial · Duoc UC'
  const passInitials = isAuthenticated && rawDisplayName ? getPassInitials(rawDisplayName) : 'SP'
  const passUid = isAuthenticated ? buildCredentialUid(activeEmail || passName) : 'DEMO-SYNCPASS'
  const passStatusLabel = isAuthenticated ? 'IDENTIDAD VALIDADA' : 'VISTA PREVIA QR'

  // Simulador de escaneo en la tarjeta 3D interactiva
  const [scannedPass, setScannedPass] = useState(false)
  const [scannedTime, setScannedTime] = useState<string>(() => {
    const d = new Date()
    return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`
  })
  const qrCanvasRef = useRef<HTMLCanvasElement | null>(null)

  // Sintetizador de audio nativo (Web Audio API) para feedback de escaneo
  const playChime = () => {
    try {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext
      if (!AudioCtx) return
      const ctx = new AudioCtx()
      const osc = ctx.createOscillator()
      const gain = ctx.createGain()
      osc.type = 'sine'
      osc.frequency.setValueAtTime(880, ctx.currentTime)
      osc.frequency.exponentialRampToValueAtTime(1760, ctx.currentTime + 0.12)
      gain.gain.setValueAtTime(0.12, ctx.currentTime)
      gain.gain.exponentialRampToValueAtTime(0.01, ctx.currentTime + 0.12)
      osc.connect(gain)
      gain.connect(ctx.destination)
      osc.start()
      osc.stop(ctx.currentTime + 0.13)
    } catch {
      // Ignorar si el navegador bloquea audio sin interacción previa
    }
  }

  // Generar código QR real y 100% escaneable por teléfonos
  useEffect(() => {
    if (!qrCanvasRef.current) return
    const payload = `${window.location.origin}/dashboard?verified=true&uid=${encodeURIComponent(passUid)}&titular=${encodeURIComponent(passName)}&taller=Alfabetizacion+Digital`
    QRCode.toCanvas(qrCanvasRef.current, payload, {
      width: 154,
      margin: 1,
      color: {
        dark: '#0f172a',
        light: '#ffffff',
      },
    }).catch(() => {})
  }, [passName, passUid])

  const handleTogglePass = () => {
    setScannedPass((prev) => {
      const next = !prev
      if (next) {
        const d = new Date()
        setScannedTime(`${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`)
      }
      return next
    })
    playChime()
  }

  const handleCognitoLogin = () => {
    if (auth.loginWithCognito) {
      auth.loginWithCognito()
    } else if (auth0.loginWithRedirect) {
      auth0.loginWithRedirect()
    } else {
      window.location.href = '/login'
    }
  }

  const handleSelectRole = () => {
    setLocation(isAuthenticated ? '/dashboard' : '/login')
  }

  return (
    <div className={styles.homeContainer}>
      {/* Luces Ambientales y Grid Flotante (Inspiración Muzli) */}
      <div className={styles.ambientOrb1} />
      <div className={styles.ambientOrb2} />
      <div className={styles.gridBackground} />

      {/* HERO SECTION SPLIT: Headline + Interactive 3D Pass Simulator */}
      <section className={styles.hero}>
        <div className={styles.heroLeft}>
          <div className={styles.pillBadge}>
            <span className={styles.radarDot} />
            <span>Duoc UC · Vinculación con el Medio</span>
          </div>

          <h1 className={styles.heroTitle}>
            Tus talleres en sede,{' '}
            <span className={styles.heroGradient}>sin planillas de papel ni filas</span>
          </h1>

          <p className={styles.heroDescription}>
            Desde juntas de vecinos en Maipú y Lo Espejo hasta recintos sin cobertura móvil: pasa lista con código QR o RUT en dos segundos, guarda todo en el teléfono y sincroniza cuando vuelva la señal.
          </p>

          {auth.authError && (
            <div
              role="alert"
              style={{
                background: 'rgba(239, 68, 68, 0.12)',
                border: '1px solid rgba(239, 68, 68, 0.45)',
                color: '#ef4444',
                padding: '0.85rem 1rem',
                borderRadius: '12px',
                fontSize: '0.88rem',
                marginBottom: '1rem',
                fontWeight: 600,
                display: 'flex',
                flexDirection: 'column',
                gap: '0.5rem',
              }}
            >
              <span>{auth.authError}</span>
              <div style={{ display: 'flex', gap: '0.75rem', flexWrap: 'wrap', alignItems: 'center' }}>
                <Link href="/login" style={{ color: '#059669', textDecoration: 'underline', fontWeight: 700 }}>
                  Ingresar con correo o crear cuenta
                </Link>
                {auth.clearAuthError && (
                  <button
                    type="button"
                    onClick={() => auth.clearAuthError?.()}
                    style={{
                      background: 'transparent',
                      border: '1px solid rgba(239, 68, 68, 0.4)',
                      color: '#ef4444',
                      borderRadius: '6px',
                      padding: '0.2rem 0.55rem',
                      fontSize: '0.78rem',
                      cursor: 'pointer',
                    }}
                  >
                    Cerrar aviso
                  </button>
                )}
              </div>
            </div>
          )}

          <div className={styles.actions}>
            {isAuthenticated ? (
              <Link href="/dashboard" className={styles.primaryBtn}>
                <span>Abrir Panel de Sede</span>
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
                  <path d="M5 12h14" />
                  <path d="m12 5 7 7-7 7" />
                </svg>
              </Link>
            ) : (
              <>
                <Link href="/login" className={styles.primaryBtn}>
                  <span>Iniciar sesión / Crear cuenta</span>
                  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
                    <path d="M5 12h14" />
                    <path d="m12 5 7 7-7 7" />
                  </svg>
                </Link>

                <button onClick={handleCognitoLogin} className={styles.secondaryBtn}>
                  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                    <path d="M15 3h4a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2h-4" />
                    <polyline points="10 17 15 12 10 7" />
                    <line x1="15" y1="12" x2="3" y2="12" />
                  </svg>
                  <span>Ingresar con cuenta Duoc</span>
                </button>
              </>
            )}
          </div>

          {/* Indicadores de Operación en Terreno */}
          <div className={styles.metricsRibbon}>
            <div className={styles.metricItem}>
              <div className={styles.metricValue} style={{ color: '#10b981' }}>
                &lt; 2 seg
              </div>
              <div className={styles.metricLabel}>Ingreso por vecino</div>
            </div>

            <div className={styles.metricItem}>
              <div className={styles.metricValue} style={{ color: '#38bdf8' }}>
                3 sedes
              </div>
              <div className={styles.metricLabel}>Maipú · Lo Espejo · San Bernardo</div>
            </div>

            <div className={styles.metricItem}>
              <div className={styles.metricValue} style={{ color: '#818cf8' }}>
                Sin señal
              </div>
              <div className={styles.metricLabel}>Guarda en el teléfono</div>
            </div>

            <div className={styles.metricItem}>
              <div className={styles.metricValue} style={{ color: '#f59e0b' }}>
                Acta CSV
              </div>
              <div className={styles.metricLabel}>Lista al cerrar jornada</div>
            </div>
          </div>
        </div>

        {/* HERO RIGHT: Interactive 3D Credential Card (QR 100% Real Escaneable) */}
        <div className={styles.heroRight}>
          <div
            className={styles.pass3dCard}
            onClick={handleTogglePass}
            title="Pase QR real. Puedes escanearlo con la cámara de tu celular o hacer clic para simular la acreditación."
          >
            <div className={styles.passCardGlow} />

            <div className={styles.passCardHeader}>
              <div className={styles.passCardBrand}>
                <div className={styles.passCardBrandDot} />
                <span>SyncPass Credential</span>
              </div>
              <span className={styles.passCardPill}>
                {scannedPass ? `ACREDITADO ${scannedTime} HRS` : 'Pase Activo'}
              </span>
            </div>

            <div className={styles.passCardUser}>
              <div className={styles.passUserAvatar}>{passInitials}</div>
              <div className={styles.passUserInfo}>
                <h4>{passName}</h4>
                <p>{passRoleLabel}</p>
                <p style={{ color: '#34d399', fontWeight: 700, marginTop: '2px' }}>
                  Alfabetización Digital N°14
                </p>
              </div>
            </div>

            <div className={styles.passQrContainer}>
              {/* Código QR Real 100% Funcional y Escaneable por cualquier cámara de celular */}
              <canvas
                ref={qrCanvasRef}
                style={{
                  width: '154px',
                  height: '154px',
                  borderRadius: '10px',
                  background: '#ffffff',
                  display: 'block',
                }}
              />
              <div className={styles.passScanSpeed}>
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
                  <path d="M13 2 3 14h9l-1 8 10-12h-9l1-8z" />
                </svg>
                <span>{scannedPass ? 'Verificado en 1.2 segundos' : 'QR Real: ¡Escanéalo con tu celular!'}</span>
              </div>
            </div>

            <div className={styles.passCardFooter}>
              <span>UID: {passUid}</span>
              <span>{passStatusLabel}</span>
            </div>
          </div>
        </div>
      </section>

      {/* SECCIÓN POST-LOGIN: Selección de Perfil Operativo (4 Roles del Caso) */}
      {isAuthenticated && (
        <section className={styles.roleSelectionSection}>
          <div className={styles.roleSelectionHeader}>
            <div className={styles.authBadgeSuccess}>
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
                <polyline points="20 6 9 17 4 12" />
              </svg>
              <span>Sesión Verificada · {auth.user?.authProvider === 'bff' ? 'SyncPass JWT' : 'AWS Cognito / OIDC'}</span>
            </div>
            <h2>Bienvenido a SyncPass, {user?.name || user?.email?.split('@')[0] || 'Participante'}</h2>
            <p>
              Sesión activa con el correo <b style={{ color: 'var(--text-main)' }}>{activeEmail || 'usuario@duocuc.cl'}</b>.
              Selecciona el rol con el que deseas operar:
            </p>
          </div>

          <div className={styles.roleCardsGrid}>
            {/* 1. Docente / Coordinador */}
            <div className={styles.roleCard} onClick={() => handleSelectRole()}>
              <div className={styles.roleCardTop}>
                <div className={styles.roleIconWrapper} style={{ background: 'var(--brand-emerald-light)', color: 'var(--brand-emerald)' }}>
                  <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                    <path d="M22 10v6M2 10l10-5 10 5-10 5z" />
                    <path d="M6 12v5c3 3 9 3 12 0v-5" />
                  </svg>
                </div>
                <span className={styles.rolePillBadge} style={{ background: 'var(--brand-emerald-light)', color: 'var(--brand-emerald)' }}>
                  Quórum & Reportes
                </span>
              </div>
              <h3>Docente Coordinador</h3>
              <p>
                Crea fichas de proyectos, asigna cupos máximos, supervisa el quórum en vivo y redacta informes semestrales.
              </p>
              <button
                type="button"
                className={styles.roleCardBtn}
                style={{ background: 'var(--brand-emerald)', color: '#ffffff' }}
              >
                <span>Ingresar como Docente</span>
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
                  <path d="M5 12h14" />
                  <path d="m12 5 7 7-7 7" />
                </svg>
              </button>
            </div>

            {/* 2. Estudiante Voluntario */}
            <div className={styles.roleCard} onClick={() => handleSelectRole()}>
              <div className={styles.roleCardTop}>
                <div className={styles.roleIconWrapper} style={{ background: 'var(--brand-indigo-light)', color: 'var(--brand-indigo)' }}>
                  <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                    <rect x="3" y="3" width="7" height="7" />
                    <rect x="14" y="3" width="7" height="7" />
                    <rect x="3" y="14" width="7" height="7" />
                    <rect x="14" y="14" width="7" height="7" />
                  </svg>
                </div>
                <span className={styles.rolePillBadge} style={{ background: 'var(--brand-indigo-light)', color: 'var(--brand-indigo)' }}>
                  Horas de Voluntariado
                </span>
              </div>
              <h3>Estudiante Voluntario</h3>
              <p>
                Alumnos que van a sedes vecinales a dictar talleres. Acreditan beneficiarios en 2s y certifican sus horas académicas.
              </p>
              <button
                type="button"
                className={styles.roleCardBtn}
                style={{ background: 'var(--brand-indigo)', color: '#ffffff' }}
              >
                <span>Ingresar como Voluntario</span>
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
                  <path d="M5 12h14" />
                  <path d="m12 5 7 7-7 7" />
                </svg>
              </button>
            </div>

            {/* 3. Beneficiario Comunitario */}
            <div className={styles.roleCard} onClick={() => handleSelectRole()}>
              <div className={styles.roleCardTop}>
                <div className={styles.roleIconWrapper} style={{ background: 'var(--brand-amber-light)', color: 'var(--brand-amber)' }}>
                  <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                    <path d="M19 21v-2a4 4 0 0 0-4-4H9a4 4 0 0 0-4 4v2" />
                    <circle cx="12" cy="7" r="4" />
                  </svg>
                </div>
                <span className={styles.rolePillBadge} style={{ background: 'var(--brand-amber-light)', color: 'var(--brand-amber)' }}>
                  Acceso Ciudadano
                </span>
              </div>
              <h3>Beneficiario Comunitario</h3>
              <p>
                Vecinos y asistentes al taller. Ingresan con su credencial QR y responden la encuesta de satisfacción al terminar.
              </p>
              <button
                type="button"
                className={styles.roleCardBtn}
                style={{ background: 'var(--brand-amber)', color: '#ffffff' }}
              >
                <span>Ingresar como Vecino</span>
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
                  <path d="M5 12h14" />
                  <path d="m12 5 7 7-7 7" />
                </svg>
              </button>
            </div>

            {/* 4. Administrador General */}
            <div className={styles.roleCard} onClick={() => handleSelectRole()}>
              <div className={styles.roleCardTop}>
                <div className={styles.roleIconWrapper} style={{ background: 'var(--brand-cyan-light)', color: 'var(--brand-cyan)' }}>
                  <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                    <rect x="3" y="11" width="18" height="11" rx="2" ry="2" />
                    <path d="M7 11V7a5 5 0 0 1 10 0v4" />
                  </svg>
                </div>
                <span className={styles.rolePillBadge} style={{ background: 'var(--brand-cyan-light)', color: 'var(--brand-cyan)' }}>
                  Infraestructura Cloud
                </span>
              </div>
              <h3>Administrador General</h3>
              <p>
                Supervisión institucional, estado de AWS EC2 y PostgreSQL, y emisión de alertas push territoriales.
              </p>
              <button
                type="button"
                className={styles.roleCardBtn}
                style={{ background: 'var(--brand-cyan)', color: '#ffffff' }}
              >
                <span>Ingresar como Admin</span>
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
                  <path d="M5 12h14" />
                  <path d="m12 5 7 7-7 7" />
                </svg>
              </button>
            </div>
          </div>
        </section>
      )}

      {/* 3 Tarjetas de Valor en Terreno */}
      <section className={styles.featureGrid}>
        <article className={styles.featureCard}>
          <div className={styles.iconWrapper} style={{ background: 'var(--brand-indigo-light)', color: 'var(--brand-indigo)' }}>
            <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <path d="M12 2v20M17 5H9.5a3.5 3.5 0 0 0 0 7h5a3.5 3.5 0 0 1 0 7H6" />
            </svg>
          </div>
          <h2 style={{ fontSize: '1.2rem', fontWeight: 800, color: 'var(--text-main)', marginBottom: '0.5rem' }}>
            Funciona aunque no haya señal en la sede
          </h2>
          <p style={{ fontSize: '0.88rem', color: 'var(--text-muted)', lineHeight: 1.55 }}>
            Si en la junta de vecinos se cae el internet, cada asistencia queda guardada en la memoria del teléfono y se sube en un toque cuando recuperas conexión.
          </p>
        </article>

        <article className={styles.featureCard}>
          <div className={styles.iconWrapper} style={{ background: 'var(--brand-emerald-light)', color: 'var(--brand-emerald)' }}>
            <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" />
            </svg>
          </div>
          <h2 style={{ fontSize: '1.2rem', fontWeight: 800, color: 'var(--text-main)', marginBottom: '0.5rem' }}>
            Pase QR y respaldo rápido por RUT
          </h2>
          <p style={{ fontSize: '0.88rem', color: 'var(--text-muted)', lineHeight: 1.55 }}>
            Los vecinos ingresan mostrando su código QR desde el celular o credencial impresa; y si alguien la olvidó, el voluntario lo registra por RUT en segundos.
          </p>
        </article>

        <article className={styles.featureCard}>
          <div className={styles.iconWrapper} style={{ background: 'var(--brand-cyan-light)', color: 'var(--brand-cyan)' }}>
            <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <rect x="2" y="3" width="20" height="14" rx="2" ry="2" />
              <line x1="8" y1="21" x2="16" y2="21" />
              <line x1="12" y1="17" x2="12" y2="21" />
            </svg>
          </div>
          <h2 style={{ fontSize: '1.2rem', fontWeight: 800, color: 'var(--text-main)', marginBottom: '0.5rem' }}>
            Acta CSV y encuesta al terminar la jornada
          </h2>
          <p style={{ fontSize: '0.88rem', color: 'var(--text-muted)', lineHeight: 1.55 }}>
            Al finalizar el taller, los asistentes valoran la actividad desde su teléfono y el docente descarga la nómina completa en CSV lista para su informe.
          </p>
        </article>
      </section>
    </div>
  )
}