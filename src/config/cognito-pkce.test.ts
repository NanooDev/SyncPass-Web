import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  exchangeCodeForTokens,
  generateCodeChallenge,
  generateRandomString,
  startCognitoLogin,
} from './cognito-pkce.ts'

describe('cognito-pkce (OAuth 2.0 + PKCE S256)', () => {
  const originalLocation = window.location
  const originalCrypto = window.crypto

  beforeEach(() => {
    vi.restoreAllMocks()
    sessionStorage.clear()
    Object.defineProperty(window, 'location', {
      configurable: true,
      value: { href: 'http://localhost:5173/' },
    })
  })

  afterEach(() => {
    Object.defineProperty(window, 'location', {
      configurable: true,
      value: originalLocation,
    })
    Object.defineProperty(window, 'crypto', {
      configurable: true,
      value: originalCrypto,
    })
    vi.unstubAllGlobals()
  })

  it('genera strings aleatorios RFC 7636 con y sin window.crypto', () => {
    const withCrypto = generateRandomString(48)
    expect(withCrypto).toHaveLength(48)
    expect(withCrypto).toMatch(/^[A-Za-z0-9\-._~]+$/)

    const savedCrypto = window.crypto
    Object.defineProperty(window, 'crypto', { configurable: true, value: undefined })
    const fallbackStr = generateRandomString(24)
    expect(fallbackStr).toHaveLength(24)
    expect(fallbackStr).toMatch(/^[A-Za-z0-9\-._~]+$/)
    Object.defineProperty(window, 'crypto', { configurable: true, value: savedCrypto })
  })

  it('genera desafío S256 y rechaza si Web Crypto subtle no está disponible', async () => {
    const subtleDigest = vi.fn().mockResolvedValue(new Uint8Array([1, 2, 3, 4]).buffer)
    Object.defineProperty(window, 'crypto', {
      configurable: true,
      value: {
        getRandomValues: (arr: Uint8Array) => arr.fill(7),
        subtle: { digest: subtleDigest },
      },
    })

    const challenge = await generateCodeChallenge('verifier-123')
    expect(challenge).toBe('AQIDBA')
    expect(subtleDigest).toHaveBeenCalled()

    Object.defineProperty(window, 'crypto', { configurable: true, value: {} })
    await expect(generateCodeChallenge('verifier-123')).rejects.toThrow(/Web Crypto API/i)
  })

  it('startCognitoLogin persiste state/verifier en sessionStorage y redirige a Cognito', async () => {
    Object.defineProperty(window, 'crypto', {
      configurable: true,
      value: {
        getRandomValues: (arr: Uint8Array) => {
          for (let i = 0; i < arr.length; i++) arr[i] = i + 1
          return arr
        },
        subtle: { digest: vi.fn().mockResolvedValue(new Uint8Array([9, 8, 7]).buffer) },
      },
    })

    await startCognitoLogin('https://auth.example.com', 'client-abc', 'http://localhost:5173/')

    expect(sessionStorage.getItem('cognito_code_verifier')).toHaveLength(64)
    expect(sessionStorage.getItem('cognito_oauth_state')).toHaveLength(32)
    expect(window.location.href).toContain('https://auth.example.com/login?')
    expect(window.location.href).toContain('code_challenge_method=S256')
    expect(window.location.href).toContain('code_challenge=CQgH')
  })

  it('exchangeCodeForTokens valida verifier, maneja errores HTTP y retorna tokens en éxito', async () => {
    await expect(
      exchangeCodeForTokens('https://auth.example.com', 'client-abc', 'http://localhost/', 'code-1', '   '),
    ).rejects.toThrow(/code_verifier PKCE/i)

    vi.stubGlobal(
      'fetch',
      vi
        .fn()
        .mockResolvedValueOnce({ ok: false, status: 400, text: async () => 'invalid_grant' })
        .mockResolvedValueOnce({
          ok: false,
          status: 400,
          text: async () => JSON.stringify({ error: 'invalid_client', error_description: 'invalid_client_secret' }),
        })
        .mockResolvedValueOnce({
          ok: true,
          status: 200,
          json: async () => ({ id_token: 'id-jwt', access_token: 'acc-jwt' }),
        }),
    )

    await expect(
      exchangeCodeForTokens('https://auth.example.com', 'client-abc', 'http://localhost/', 'bad-code', 'ver-1'),
    ).rejects.toThrow(/Cognito token error \(400\): invalid_grant/)

    await expect(
      exchangeCodeForTokens('https://auth.example.com', 'client-abc', 'http://localhost/', 'bad-code', 'ver-1'),
    ).rejects.toThrow(/invalid_client_secret/i)

    const tokens = await exchangeCodeForTokens(
      'https://auth.example.com',
      'client-abc',
      'http://localhost/',
      'good-code',
      'ver-1',
    )
    expect(tokens).toEqual({ id_token: 'id-jwt', access_token: 'acc-jwt' })
  })
})
