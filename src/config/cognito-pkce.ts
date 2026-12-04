/**
 * Utilidades para el flujo OAuth 2.0 Authorization Code Grant con PKCE (RFC 7636)
 * para cliente SPA público (sin client_secret expuesto en el navegador).
 */

export function generateRandomString(length = 64): string {
  const charset =
    'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-._~'
  let result = ''
  if (typeof window !== 'undefined' && window.crypto) {
    const values = new Uint8Array(length)
    window.crypto.getRandomValues(values)
    for (let i = 0; i < length; i++) {
      result += charset[values[i] % charset.length]
    }
  } else {
    for (let i = 0; i < length; i++) {
      result += charset[Math.floor(Math.random() * charset.length)]
    }
  }
  return result
}

export async function generateCodeChallenge(verifier: string): Promise<string> {
  if (typeof window === 'undefined' || !window.crypto?.subtle) {
    throw new Error('Web Crypto API requerida para generar desafío PKCE S256')
  }
  const encoder = new TextEncoder()
  const data = encoder.encode(verifier)
  const digest = await window.crypto.subtle.digest('SHA-256', data)
  return btoa(String.fromCharCode(...new Uint8Array(digest)))
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '')
}

export async function startCognitoLogin(
  domain: string,
  clientId: string,
  redirectUri: string,
): Promise<void> {
  const verifier = generateRandomString(64)
  const state = generateRandomString(32)
  sessionStorage.setItem('cognito_code_verifier', verifier)
  sessionStorage.setItem('cognito_oauth_state', state)
  const challenge = await generateCodeChallenge(verifier)

  const params = new URLSearchParams({
    client_id: clientId,
    response_type: 'code',
    scope: 'email openid phone',
    redirect_uri: redirectUri,
    state,
    code_challenge_method: 'S256',
    code_challenge: challenge,
  })

  window.location.href = `${domain}/login?${params.toString()}`
}

export async function exchangeCodeForTokens(
  domain: string,
  clientId: string,
  redirectUri: string,
  code: string,
  verifier: string,
): Promise<{ id_token: string; access_token: string }> {
  const trimmedVerifier = verifier.trim()
  if (!trimmedVerifier) {
    throw new Error('Falta code_verifier PKCE para intercambiar el código de Cognito')
  }

  const params = new URLSearchParams({
    grant_type: 'authorization_code',
    client_id: clientId,
    code,
    redirect_uri: redirectUri,
    code_verifier: trimmedVerifier,
  })

  const res = await fetch(`${domain}/oauth2/token`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/x-www-form-urlencoded',
    },
    body: params.toString(),
  })

  if (!res.ok) {
    const errorBody = await res.text()
    let parsedError = ''
    let parsedDesc = ''
    try {
      const parsed = JSON.parse(errorBody) as { error?: string; error_description?: string }
      parsedError = parsed.error || ''
      parsedDesc = parsed.error_description || ''
    } catch {
      // Cuerpo en texto plano
    }
    if (parsedError === 'invalid_client' || /client_secret/i.test(parsedDesc || errorBody)) {
      throw new Error(
        'AWS Cognito rechazó el login (invalid_client_secret): el App Client en AWS tiene secreto activado y no permite PKCE SPA sin secreto. Ingresa con correo arriba o crea un Public Client sin secreto en AWS Cognito.',
      )
    }
    const detail = parsedDesc || parsedError || errorBody
    throw new Error(`Cognito token error (${res.status}): ${detail}`)
  }

  return res.json() as Promise<{ id_token: string; access_token: string }>
}
