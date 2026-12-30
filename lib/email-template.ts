// Shared shell for every email PadelTech sends: light, clean, the PadelTech name at the top, one card with a big
// friendly heading, an optional "ticket" for a game (club, day, time, court, players, your share), one lime button
// and a quieter second one, and a footer saying who runs PadelTech. Light on purpose: dark emails render badly in many
// mail apps. It asks to stay light, and asks iPhones not to underline the date and time as links.
//
// Email HTML is old-fashioned on purpose (tables, inline styles, system fonts): Gmail, Outlook and Apple Mail all
// read it the same way.
import { BUSINESS } from '@/lib/business'

const BRAND = {
  bg: '#F1F3F6',          // the page around the card
  surface: '#FFFFFF',     // the card
  border: '#E3E7EC',
  text: '#0F151C',
  textMuted: '#4B5562',
  textSubtle: '#8A929C',
  primary: '#1F5FB5',     // links and accents
  primaryOn: '#FFFFFF',
  lime: '#D4F53C',        // the main button
  limeOn: '#17240A',
  ticket: '#2A5FC0',      // the blue game ticket, the same as in the app (plain blue where a mail app can't draw the fade)
  ticketFade: 'linear-gradient(150deg,#2f6fd6,#1c418f)',
  ticketMuted: '#DBE7FB',
  crimson: '#C8102E',
  green: '#13834F',
}

export type EmailRow = { label: string; value: string }
export type EmailTicket = {
  kicker: string                    // "Pacific Padel Takapuna" or "In 2 hours"
  title: string                     // "Sat, 13 Dec, 9:00–10:30 am"
  sub?: string                      // "Court 2, indoor, 90 min"
  people?: string[]                 // names of the players (shown as initials)
  rowLabel?: string                 // "Your share"
  rowSub?: string                   // under the label: "Your share of $120.00"
  rowValue?: string                 // "$60.00"
  rowAccent?: boolean               // lime value (an amount still to pay)
}

// The PadelTech logo as a picture (most mail apps won't draw SVG): dark words for the light emails, white words for
// the dark header bars (briefing, monthly report). Without a known web address, the name in plain text stands in.
export function logoImg(tone: 'light' | 'dark' = 'light', height = 44): string {
  const base = (process.env.NEXT_PUBLIC_APP_URL || (process.env.VERCEL_PROJECT_PRODUCTION_URL ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}` : '')).replace(/\/$/, '')
  const width = Math.round(height * 800 / 318)
  return base
    ? `<img src="${base}/brand/logo-${tone}.png" width="${width}" height="${height}" alt="PadelTech" style="display:block;width:${width}px;height:${height}px;border:0">`
    : `<span style="font-weight:800;color:${tone === 'light' ? '#0F151C' : '#FFFFFF'}">Padel<span style="color:#9BC21A">Tech</span></span>`
}

const esc = (s: string) => s.replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c] as string))
const FONT = `-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif`
const AVATAR = ['#1F5FB5', '#13834F', '#8A5A00', '#7C3AED', '#C2410C', '#0E7490']
const initials = (n: string) => n.trim().split(/\s+/).slice(0, 2).map(w => w[0]?.toUpperCase() ?? '').join('') || '?'

function ticketHtml(t: EmailTicket): string {
  const people = (t.people ?? []).filter(Boolean).slice(0, 6)
  return `
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin-top:18px;background-color:${BRAND.ticket};background-image:${BRAND.ticketFade};border-radius:18px">
        <tr><td style="padding:18px">
          <div style="font-size:14px;font-weight:700;color:${BRAND.ticketMuted}">${esc(t.kicker)}</div>
          <div style="font-size:20px;font-weight:800;color:#FFFFFF;margin-top:3px">${esc(t.title)}</div>
          ${t.sub ? `<div style="font-size:14px;color:${BRAND.ticketMuted};margin-top:3px">${esc(t.sub)}</div>` : ''}
          ${people.length ? `<div style="margin-top:12px">${people.map((p, i) => `<span title="${esc(p)}" style="display:inline-block;width:28px;height:28px;line-height:28px;border:2px solid #FFFFFF;border-radius:16px;background:${AVATAR[i % AVATAR.length]};color:#FFFFFF;font-size:11px;font-weight:800;text-align:center;margin-right:4px">${esc(initials(p))}</span>`).join('')}</div>` : ''}
          ${t.rowLabel ? `
          <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin-top:14px;border-top:2px dashed rgba(255,255,255,0.35)">
            <tr><td style="padding-top:12px;font-size:14px;line-height:1.4;color:${BRAND.ticketMuted}">${esc(t.rowLabel)}${t.rowSub ? `<br><span style="font-size:12.5px">${esc(t.rowSub)}</span>` : ''}</td>
            <td style="padding-top:12px;font-size:24px;line-height:1.2;font-weight:800;text-align:right;white-space:nowrap;color:${t.rowAccent ? BRAND.lime : '#FFFFFF'}">${esc(t.rowValue ?? '')}</td></tr>
          </table>` : ''}
        </td></tr>
      </table>`
}

const button = (text: string, url: string, main: boolean) => `
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin-top:${main ? 18 : 8}px"><tr><td align="center" style="border-radius:12px;${main ? `background:${BRAND.lime}` : `border:1.5px solid #D5DAE1`}">
        <a href="${url}" style="display:block;padding:${main ? 14 : 11}px 18px;font-size:${main ? 15 : 13.5}px;font-weight:800;color:${main ? BRAND.limeOn : BRAND.text};text-decoration:none;font-family:${FONT}">${text}</a>
      </td></tr></table>`

export function renderEmailShell({
  heading,
  intro,
  rows = [],
  ticket,
  extraHtml = '',
  ctaText,
  ctaUrl,
  secondText,
  secondUrl,
  note,
  footer,
  settingsUrl,
  settingsText = 'Email settings',
  preheader,
}: {
  // Kept for older callers; the new design has one accent everywhere.
  accentColor?: string
  accentOn?: string
  heading: string
  intro: string
  rows?: EmailRow[]
  ticket?: EmailTicket
  extraHtml?: string
  ctaText?: string
  ctaUrl?: string
  secondText?: string
  secondUrl?: string
  note?: string            // a small line under the card, e.g. the cancellation rule
  footer: string
  settingsUrl?: string
  settingsText?: string
  preheader?: string       // the grey preview line mail apps show next to the subject
}): string {
  const rowsHtml = emailRows(rows)
  const company = `${BUSINESS.tradingName} is run by ${BUSINESS.legalName}${BUSINESS.address ? ` · ${esc(BUSINESS.address)}` : ''}`
  return `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="light only"><meta name="supported-color-schemes" content="light"><meta name="format-detection" content="telephone=no,date=no,address=no,email=no,url=no"><style>a[x-apple-data-detectors]{color:inherit!important;text-decoration:none!important;font-size:inherit!important;font-weight:inherit!important}</style></head>
<body style="margin:0;padding:0;background:${BRAND.bg}">
  ${preheader ? `<div style="display:none;max-height:0;overflow:hidden;opacity:0">${esc(preheader)}</div>` : ''}
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:${BRAND.bg};font-family:${FONT}">
    <tr><td align="center" style="padding:24px 14px">
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:520px">
        <tr><td style="padding:0 4px 14px;font-size:14px;font-weight:800;letter-spacing:0.08em;color:${BRAND.text}">
          ${logoImg('light', 44)}
        </td></tr>
        <tr><td style="background:${BRAND.surface};border:1px solid ${BRAND.border};border-radius:16px;padding:24px 22px">
          <h1 style="margin:0;font-size:24px;line-height:1.2;font-weight:800;color:${BRAND.text}">${heading}</h1>
          <p style="margin:9px 0 0;font-size:15px;line-height:1.55;color:${BRAND.textMuted}">${intro}</p>
          ${ticket ? ticketHtml(ticket) : ''}
          ${rowsHtml}
          ${extraHtml}
          ${ctaText && ctaUrl ? button(ctaText, ctaUrl, true) : ''}
          ${secondText && secondUrl ? button(secondText, secondUrl, false) : ''}
        </td></tr>
        <tr><td style="padding:14px 10px 0;text-align:center;font-size:12px;line-height:1.6;color:${BRAND.textSubtle}">
          ${note ? `${note}<br>` : ''}${footer ? `${footer}<br>` : ''}${company}${settingsUrl ? `<br><a href="${settingsUrl}" style="color:${BRAND.textMuted};text-decoration:underline">${settingsText}</a>` : ''}
        </td></tr>
      </table>
    </td></tr>
  </table>
</body></html>`
}

// Label · value lines, for anywhere in the card (the shell puts `rows` straight after the ticket).
export function emailRows(rows: EmailRow[]): string {
  return rows.length ? `
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin-top:16px">
        ${rows.map(r => `<tr><td style="padding:9px 0;border-top:1px solid ${BRAND.border};font-size:14px;color:${BRAND.textMuted}">${r.label}</td><td style="padding:9px 0;border-top:1px solid ${BRAND.border};font-size:14px;font-weight:700;text-align:right;color:${BRAND.text}">${r.value}</td></tr>`).join('')}
      </table>` : ''
}

// A small box for a short list or tip inside the card (e.g. "Your first jobs").
export const emailTip = (html: string) =>
  `<div style="margin-top:16px;background:#F4F8FE;border-radius:12px;padding:13px 15px;font-size:13.5px;line-height:1.55;color:#1B3D6B">${html}</div>`

export const EMAIL_BRAND = BRAND
