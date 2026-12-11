import { getSettings } from './settings.js'
import { HttpError } from './auth.js'

// Verifies a Google Identity Services ID token (the "credential") with Google and checks it was
// issued for OUR client id. Returns { email, name } for a verified email.
export async function verifyGoogle(credential) {
  const { google } = await getSettings()
  if (!google.enabled || !google.clientId) throw new HttpError(400, 'Google sign-in is not enabled')
  if (!credential || typeof credential !== 'string') throw new HttpError(400, 'Missing Google credential')
  let r
  try { r = await fetch(`https://oauth2.googleapis.com/tokeninfo?id_token=${encodeURIComponent(credential)}`) }
  catch { throw new HttpError(502, 'Could not reach Google. Try again.') }
  const d = await r.json().catch(() => ({}))
  if (!r.ok || d.aud !== google.clientId || !/^(https:\/\/)?accounts\.google\.com$/.test(d.iss || '')
      || String(d.email_verified) !== 'true' || !d.email || Number(d.exp) * 1000 < Date.now()) {
    throw new HttpError(401, 'Google sign-in could not be verified')
  }
  return { email: String(d.email).toLowerCase(), name: d.name || '' }
}
