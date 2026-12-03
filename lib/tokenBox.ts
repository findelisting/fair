import 'server-only'
import { createCipheriv, createDecipheriv, createHash, randomBytes } from 'node:crypto'

// Keeps a pilot dashboard token readable for the admin page only (ADR 0015, step 4).
// AES-256-GCM with a key derived from DEMO_SESSION_SECRET. The dashboard itself only ever checks the SHA-256.
// If the secret changes, old tokens can no longer be shown; the admin page then offers a new link.

function key(): Buffer {
  const secret = process.env.DEMO_SESSION_SECRET
  if (!secret || secret.length < 16) throw new Error('DEMO_SESSION_SECRET must be set (16+ characters).')
  return createHash('sha256').update(`${secret}:pilot-dashboard-link:v1`).digest()
}

const b64 = (b: Buffer) => b.toString('base64url')

export function sealToken(token: string): string {
  const iv = randomBytes(12)
  const cipher = createCipheriv('aes-256-gcm', key(), iv)
  const body = Buffer.concat([cipher.update(token, 'utf8'), cipher.final()])
  return `v1.${b64(iv)}.${b64(body)}.${b64(cipher.getAuthTag())}`
}

export function openToken(sealed: string | null | undefined): string | null {
  const m = /^v1\.([A-Za-z0-9_-]+)\.([A-Za-z0-9_-]+)\.([A-Za-z0-9_-]+)$/.exec(sealed ?? '')
  if (!m) return null
  try {
    const decipher = createDecipheriv('aes-256-gcm', key(), Buffer.from(m[1], 'base64url'))
    decipher.setAuthTag(Buffer.from(m[3], 'base64url'))
    return Buffer.concat([decipher.update(Buffer.from(m[2], 'base64url')), decipher.final()]).toString('utf8')
  } catch {
    return null
  }
}

/** A new dashboard token: 24 random bytes, 32 base64url characters. */
export const newToken = () => randomBytes(24).toString('base64url')
export const hashToken = (token: string) => createHash('sha256').update(token).digest('hex')
