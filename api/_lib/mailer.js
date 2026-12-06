import nodemailer from 'nodemailer'
import { rawQuery, uid } from './db.js'
import { getSettings } from './settings.js'

const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]))

export const fill = (tpl, vars) => String(tpl || '').replace(/\{\{\s*(\w+)\s*\}\}/g, (_, k) => (vars[k] === undefined || vars[k] === null ? '' : String(vars[k])))

function htmlBody(text, siteName, color) {
  const body = esc(text).replace(/\n/g, '<br>').replace(/(https?:\/\/[^\s<]+)/g, '<a href="$1" style="color:' + color + '">$1</a>')
  return `<div style="font-family:Segoe UI,Arial,sans-serif;background:#f4f4fb;padding:24px"><div style="max-width:560px;margin:auto;background:#fff;border-radius:16px;padding:28px;border-top:4px solid ${color};color:#1c1b2e;line-height:1.55;font-size:15px">${body}</div><p style="text-align:center;color:#888;font-size:12px">${esc(siteName)}</p></div>`
}

async function logMail(event, to, subject, status, error) {
  await rawQuery('INSERT INTO email_log (id, event, to_email, subject, status, error) VALUES ($1,$2,$3,$4,$5,$6)',
    [uid(), event || null, String(to).slice(0, 190), String(subject).slice(0, 255), status, error ? String(error).slice(0, 500) : null]).catch(() => {})
}

// Sends one email with the SMTP settings from the admin dashboard. Never throws: email trouble must not break a payment or signup.
export async function sendMail({ to, subject, text, event }) {
  if (!to) return { ok: false, error: 'No recipient' }
  const s = await getSettings()
  const m = s.email
  if (!m.enabled || !m.host) {
    await logMail(event, to, subject, 'skipped', 'Email sending is not enabled / configured')
    return { ok: false, error: 'Email is not configured' }
  }
  try {
    const t = nodemailer.createTransport({
      host: m.host, port: Number(m.port) || 587, secure: !!m.secure,
      auth: m.user ? { user: m.user, pass: m.pass } : undefined,
      connectionTimeout: 8000, greetingTimeout: 8000, socketTimeout: 12000,
    })
    const from = m.fromEmail || m.user
    await t.sendMail({
      from: m.fromName ? `"${m.fromName.replace(/"/g, '')}" <${from}>` : from,
      to, subject, text,
      html: htmlBody(text, s.general.siteName, s.general.primaryColor || '#6d3ff2'),
    })
    await logMail(event, to, subject, 'sent')
    return { ok: true }
  } catch (e) {
    await logMail(event, to, subject, 'failed', e.message)
    return { ok: false, error: e.message }
  }
}

export function baseUrl(req) {
  const h = req?.headers || {}
  const host = h['x-forwarded-host'] || h.host
  const proto = h['x-forwarded-proto'] || (host && /^localhost|127\./.test(host) ? 'http' : 'https')
  return host ? `${proto}://${host}` : ''
}

export async function publicBase(req) {
  const s = await getSettings()
  return (s.general.publicUrl || baseUrl(req) || '').replace(/\/+$/, '')
}

// Fire the configured notifications for an event: the admin bell, an email to the admins and/or an email to the customer.
//   vars are available to the subject/body templates as {{name}}.
export async function notify(event, vars = {}, { customerEmail, req, link } = {}) {
  try {
    const s = await getSettings()
    const cfg = s.notifications.events[event]
    if (!cfg) return
    const base = await publicBase(req)
    const all = { siteName: s.general.siteName, loginUrl: `${base}/app/`, adminUrl: `${base}/admin`, ...vars }
    const subject = fill(cfg.subject, all)
    const text = fill(cfg.body, all)
    if (cfg.bell) {
      await rawQuery('INSERT INTO notifications (id, type, title, body, link) VALUES ($1,$2,$3,$4,$5)',
        [uid(), event, subject.slice(0, 200), text.slice(0, 500), link || null]).catch(() => {})
    }
    const jobs = []
    if (cfg.admin) {
      const list = String(s.notifications.adminEmails || s.general.supportEmail || '').split(/[,;\s]+/).filter((x) => x.includes('@'))
      for (const to of list) jobs.push(sendMail({ to, subject, text, event }))
    }
    if (cfg.customer && customerEmail) jobs.push(sendMail({ to: customerEmail, subject, text, event }))
    await Promise.all(jobs)
  } catch (e) {
    console.error('notify failed', event, e.message)
  }
}
