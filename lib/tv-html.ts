// The club TV pages as plain HTML: no app code needed, so they work on old smart-TV browsers too. Built on the
// server; a small old-style script refreshes the board every few seconds (or the page reloads itself if scripts
// are off), puts up a banner when a result comes in, and can read results out loud.
//
// The board is drawn on a fixed 1280 x 720 "stage" that the script scales to fill the screen, so it looks the same
// on any TV (and on a phone mirrored to one). Live: courts on the left, live standings on the right. Finished: the
// champion card and the 2nd and 3rd medal cards on the left, the final standings on the right.
import type { LiveState } from '@/lib/americano-live-server'
import type { LRow } from '@/lib/americano-live'
import { nextRoundText, roundDoneText } from '@/lib/americano-live'
import { fmtClock } from '@/lib/clock'

export const esc = (s: unknown): string => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]!))
const first = (n: string) => n.split(' ')[0]
export const ordinal = (n: number) => `${n}${n % 100 >= 11 && n % 100 <= 13 ? 'th' : ['th', 'st', 'nd', 'rd'][n % 10] ?? 'th'}`
const LOGO = '/brand/logo-dark.png'

const CSS = `
*{box-sizing:border-box;margin:0;padding:0}
html,body{height:100%;background:#060b1c}
body{color:#fff;font-family:Inter,"Segoe UI",Roboto,Arial,sans-serif;overflow:hidden}
#stage{position:absolute;left:0;top:0;width:1280px;height:720px;overflow:hidden;-webkit-transform-origin:0 0;transform-origin:0 0;background-color:#060b1c;background-image:radial-gradient(ellipse at 20% 30%,rgba(47,107,255,.22) 0%,rgba(6,11,28,0) 55%),radial-gradient(ellipse at 100% 0%,#1d3f94 0%,rgba(6,11,28,0) 55%)}
.fx{display:-webkit-box;display:-webkit-flex;display:flex;-webkit-box-align:center;-webkit-align-items:center;align-items:center}
.abs{position:absolute}
.cap{font-size:13px;font-weight:900;letter-spacing:.2em;text-transform:uppercase}
.hd{left:40px;right:40px;top:26px}
.logo{height:80px;width:auto;display:block}
.tn{border-left:2px solid rgba(255,255,255,.18);padding-left:22px;margin-left:22px;min-width:0}
.name{font-size:30px;font-weight:900;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;max-width:500px}
.club{font-size:16px;color:#b9c6e4;margin-top:2px;white-space:nowrap}
.hr{margin-left:auto}
.rl{text-align:right;margin:0 18px}.rl .cap{color:#9fb4d6}.rn{font-size:40px;font-weight:900;line-height:1;white-space:nowrap}
.pill{font-weight:900;font-size:18px;letter-spacing:.16em;border-radius:999px;padding:9px 18px;white-space:nowrap}
.pill.live{background:#e5484d;box-shadow:0 0 30px rgba(229,72,77,.55)}
.pill.fin{background:#d4f53c;color:#0b1220;box-shadow:0 0 30px rgba(212,245,60,.45)}
.pill.off{background:#24345f}
.dot{display:inline-block;width:12px;height:12px;border-radius:50%;background:#fff;margin-right:10px;vertical-align:1px;-webkit-animation:pulse 1.4s infinite;animation:pulse 1.4s infinite}
@-webkit-keyframes pulse{0%,100%{opacity:1}50%{opacity:.35}}@keyframes pulse{0%,100%{opacity:1}50%{opacity:.35}}
#ro{width:46px;height:46px;border-radius:50%;border:1px solid rgba(255,255,255,.25);background:rgba(255,255,255,.08);color:#fff;cursor:pointer;line-height:0}
#ro.on{background:#d4f53c;color:#0b1220;border-color:#d4f53c}
.court{position:absolute;background:rgba(255,255,255,.07);background:linear-gradient(160deg,rgba(255,255,255,.1),rgba(255,255,255,.03));border:1px solid rgba(255,255,255,.13);border-radius:22px;padding:0 26px}
.court.done{border-color:rgba(212,245,60,.55)}
.ctag{position:absolute;left:22px;top:-11px;font-size:12px;font-weight:900;letter-spacing:.16em;padding:4px 10px;border-radius:999px;background:#1b2a52;color:#cfe0ff;border:1px solid rgba(255,255,255,.18);white-space:nowrap}
.court.done .ctag{background:#d4f53c;color:#0b1220;border-color:#d4f53c}
.red{color:#ff6b70}
.team{-webkit-box-flex:1;-webkit-flex:1;flex:1;font-weight:900;line-height:1.15;min-width:0;overflow:hidden}
.team div{white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.sc{font-weight:900;line-height:1;white-space:nowrap;padding:0 14px}
.sc i{font-style:normal;color:#7f93ba;font-size:.4em;vertical-align:.4em;padding:0 .3em}
.lime{color:#d4f53c}.faded{opacity:.55}
.prog{position:absolute;left:22px;right:22px;bottom:9px;height:4px;border-radius:4px;background:rgba(255,255,255,.08)}
.prog b{display:block;height:100%;border-radius:4px;background:#7cc4ff}
.strip{left:40px;bottom:30px}
.sit{background:#d4f53c;color:#0b1220;border-radius:16px;padding:12px 18px;font-size:19px;font-weight:900;max-width:300px;margin-right:14px}
.sit .cap{font-size:12px;display:block;opacity:.7}
.next{-webkit-box-flex:1;-webkit-flex:1;flex:1;background:rgba(255,255,255,.06);border:1px solid rgba(255,255,255,.12);border-radius:16px;padding:12px 18px;font-size:17px;font-weight:700;color:#d6def0}
.next .cap{font-size:12px;display:block;color:#9fb4d6}
.chance{background:rgba(212,245,60,.12);border-color:rgba(212,245,60,.5);color:#fff;font-size:22px;font-weight:900}
.chance .cap{color:#d4f53c}
.panel{right:40px;top:126px;width:478px;bottom:30px;background:rgba(5,10,26,.55);border:1px solid rgba(255,255,255,.1);border-radius:26px;padding:14px 22px}
.ph{-webkit-box-pack:justify;-webkit-justify-content:space-between;justify-content:space-between;margin-bottom:4px}.ph .cap{color:#9fb4d6}.ph span{font-size:13px;color:#9fb4d6;font-weight:700}
.row{position:relative;font-weight:800}
.bar{position:absolute;left:44px;border-radius:10px;background:linear-gradient(90deg,rgba(124,196,255,.26),rgba(124,196,255,.05))}
.row.one .bar{background:linear-gradient(90deg,rgba(212,245,60,.5),rgba(212,245,60,.08))}
.row.glow .bar{box-shadow:0 0 24px rgba(212,245,60,.45)}
.row.dim{opacity:.45}
.rk{position:relative;width:32px;text-align:right;color:#7f93ba;font-weight:900;margin-right:10px}
.rk svg{display:block;margin-left:auto}
.nm{position:relative;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;max-width:250px}
.mv{position:relative;font-size:15px;font-weight:900;border-radius:8px;padding:2px 7px;margin-left:8px}
.up{background:rgba(61,214,140,.18);color:#3dd68c}.dn{background:rgba(229,72,77,.18);color:#ff6b70}
.pts{position:relative;margin-left:auto;font-weight:900}
.more{color:#9fb4d6;font-size:15px;font-weight:700;padding-left:44px}
.cols2{-webkit-box-align:start;-webkit-align-items:flex-start;align-items:flex-start}.cols2>div{width:250px}.cols2>div+div{margin-left:16px}
.row.cmp .bar{left:34px}.row.cmp .rk{width:26px;margin-right:8px}.row.cmp .nm{max-width:150px}.row.cmp .mv{font-size:12px;padding:1px 4px;margin-left:5px;border-radius:6px}
.cline{-webkit-box-pack:justify;-webkit-justify-content:space-between;justify-content:space-between;width:100%;font-weight:900}
.cline span:first-child{white-space:nowrap;overflow:hidden;text-overflow:ellipsis;min-width:0;margin-right:12px}
.ccol{display:block;width:100%}
.pager{top:110px;color:#9fb4d6;text-align:right}
.pd{display:inline-block;width:9px;height:9px;border-radius:50%;margin-left:6px;background:rgba(255,255,255,.25);vertical-align:1px}.pd.on{background:#d4f53c}
.card{position:absolute;-webkit-transform:skewX(-8deg);transform:skewX(-8deg);border-radius:12px;overflow:hidden;background:rgba(255,255,255,.08);background:linear-gradient(160deg,rgba(255,255,255,.15),rgba(255,255,255,.04))}
.cin{-webkit-transform:skewX(8deg);transform:skewX(8deg);position:relative;height:100%;padding:0 34px}
.big{position:absolute;right:26px;top:50%;margin-top:-118px;font-size:230px;font-weight:900;line-height:1;color:rgba(255,255,255,.05);-webkit-text-stroke:2px rgba(255,255,255,.16)}
.empty{left:40px;top:150px;width:700px;font-size:30px;font-weight:900;line-height:1.3}
.empty div{font-size:18px;font-weight:600;color:#b9c6e4;margin-top:10px}
.conf{position:absolute;width:10px;height:22px;border-radius:2px;opacity:.9}
.in1{-webkit-animation:rise .7s ease-out both;animation:rise .7s ease-out both}
.in2{-webkit-animation:rise .7s .25s ease-out both;animation:rise .7s .25s ease-out both}
.in3{-webkit-animation:rise .7s .45s ease-out both;animation:rise .7s .45s ease-out both}
@-webkit-keyframes rise{from{opacity:0;-webkit-transform:translateY(40px) skewX(-8deg)}to{opacity:1;-webkit-transform:translateY(0) skewX(-8deg)}}
@keyframes rise{from{opacity:0;transform:translateY(40px) skewX(-8deg)}to{opacity:1;transform:translateY(0) skewX(-8deg)}}
.drop{-webkit-animation:drop 1.4s ease-out both;animation:drop 1.4s ease-out both}
@-webkit-keyframes drop{from{opacity:0;margin-top:-160px}to{opacity:.9;margin-top:0}}@keyframes drop{from{opacity:0;margin-top:-160px}to{opacity:.9;margin-top:0}}
#shade{position:absolute;left:0;top:0;width:1280px;height:720px;background:rgba(3,6,16,.55);display:none}
#moment{position:absolute;left:0;width:1280px;top:250px;height:220px;background:#d4f53c;background:linear-gradient(90deg,#c8ef1e,#d4f53c 50%,#e8ff7a);color:#0b1220;-webkit-transform:skewY(-3deg);transform:skewY(-3deg);box-shadow:0 30px 80px rgba(0,0,0,.6);display:none;padding:0 70px}
#moment .fx{height:220px;-webkit-transform:skewY(3deg);transform:skewY(3deg)}
#moment .mc{font-size:18px;font-weight:900;letter-spacing:.2em;opacity:.75;text-transform:uppercase}
#moment .mt{font-size:58px;font-weight:900;letter-spacing:-.02em;line-height:1.05}
#moment .mu{font-size:30px;font-weight:900;margin-top:8px}
#moment .mu b{background:#0b1220;color:#3dd68c;border-radius:10px;padding:2px 12px;font-size:24px;margin-left:12px}
#moment.sweep{-webkit-animation:sweep .5s ease-out both;animation:sweep .5s ease-out both}
@-webkit-keyframes sweep{from{-webkit-transform:translateX(-1300px) skewY(-3deg)}to{-webkit-transform:translateX(0) skewY(-3deg)}}
@keyframes sweep{from{transform:translateX(-1300px) skewY(-3deg)}to{transform:translateX(0) skewY(-3deg)}}
.clock{font-size:56px;font-weight:900;letter-spacing:-.02em;line-height:1;white-space:nowrap}.clock small{font-size:22px;color:#b9c6e4;margin-left:4px;font-weight:800}
.drift{position:absolute;left:-200px;top:-200px;width:900px;height:900px;border-radius:50%;background:radial-gradient(circle,rgba(212,245,60,.10),rgba(212,245,60,0) 60%);-webkit-animation:drift 90s ease-in-out infinite alternate;animation:drift 90s ease-in-out infinite alternate}
@-webkit-keyframes drift{from{-webkit-transform:translate(0,0)}to{-webkit-transform:translate(700px,250px)}}@keyframes drift{from{transform:translate(0,0)}to{transform:translate(700px,250px)}}
.tile{background:rgba(255,255,255,.06);border:1px solid rgba(255,255,255,.12);border-radius:20px;padding:16px 20px}
.ev{margin-bottom:12px}.ev.hot{border-color:rgba(212,245,60,.6);background:rgba(212,245,60,.08)}
.ev .cap{font-size:12px;color:#9fb4d6}.ev.hot .cap{color:#d4f53c}
.evn{font-size:28px;font-weight:900;margin-top:2px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;max-width:470px}
.sp{margin-left:auto;font-size:20px;font-weight:900;white-space:nowrap}.sp i{display:inline-block;width:12px;height:12px;border-radius:50%;margin-right:10px;vertical-align:1px}
.slot{padding:10px 16px;text-align:center;margin-right:10px}.slot b{display:block;font-size:24px}.slot span{font-size:13px;color:#b9c6e4}
.qrp{position:absolute;top:136px;width:400px;bottom:40px;border-radius:26px;background:rgba(212,245,60,.08);background:linear-gradient(160deg,rgba(212,245,60,.2),rgba(212,245,60,.04));border:1px solid rgba(212,245,60,.45);text-align:center;padding:34px 24px 0}
.qrp .qt{font-size:34px;font-weight:900;line-height:1.1}.qrp .qs{font-size:18px;color:#d6def0;font-weight:700;margin-top:8px}
.qrbox{display:inline-block;background:#fff;border-radius:14px;padding:12px;margin:22px 0 14px;line-height:0}
.qrp .qu{font-size:15px;color:#9fb4d6}
.turn{left:0;width:1280px;top:108px;text-align:center}.turn span{display:inline-block;background:rgba(255,255,255,.1);border:1px solid rgba(255,255,255,.16);border-radius:999px;padding:5px 14px;font-size:13px;font-weight:900;letter-spacing:.14em;color:#cfe0ff}
.night{opacity:.5}
.count{font-size:120px;font-weight:900;letter-spacing:-.04em;line-height:1}.count small{font-size:40px;color:#b9c6e4;letter-spacing:0;margin-left:8px}
.who{height:44px;font-size:19px;font-weight:800;border-bottom:1px solid rgba(255,255,255,.07)}
.who i{font-style:normal;width:30px;height:30px;line-height:30px;border-radius:50%;background:rgba(255,255,255,.12);text-align:center;font-size:11px;margin-right:10px;flex:none}
.back{position:fixed;left:10px;bottom:8px;color:rgba(255,255,255,.55);font-size:14px;font-weight:800;text-decoration:none;z-index:5}
body.page{overflow:auto;background-image:radial-gradient(ellipse at top,#1d3f8d 0%,#12234f 45%,#0c1736 80%);padding:2.6vw 3vw}
.form{max-width:640px;margin:4vw auto 0;text-align:center;padding:0 16px}
.form .logo{height:90px;margin:0 auto 3vw}
.h1{font-size:40px;font-size:3.6vw;font-weight:900}.p{font-size:18px;font-size:1.6vw;opacity:.85;margin-top:1vw}
.code{display:block;width:100%;margin-top:2.5vw;text-align:center;border-radius:18px;padding:16px;font-size:56px;font-size:4.6vw;font-weight:900;letter-spacing:.3em;text-transform:uppercase;background:#1a2a57;border:3px solid #4a5f99;color:#ffffff}
.go{display:block;width:100%;margin-top:1.6vw;border:0;border-radius:999px;padding:16px;font-size:24px;font-size:2vw;font-weight:900;background:#d4f53c;color:#0b1220}
.err{margin-top:1.4vw;font-weight:800;color:#ffb547;font-size:18px;font-size:1.6vw}
`

function head(title: string, extra = '') {
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(title)}</title><meta name="robots" content="noindex"><style>${CSS}</style>${extra}</head>`
}

// A medal on a PadelTech ribbon: gold (1), silver (2) or bronze (3), with the place on the front.
const METAL: Record<number, [string, string, string, string]> = {
  1: ['#fff6c4', '#f6c544', '#a8760a', '#4a3200'], 2: ['#ffffff', '#d5dde8', '#7f8ca0', '#262e3b'], 3: ['#ffe0c6', '#e58c4c', '#86461b', '#3a1a05'],
}
let medalId = 0
export function medal(h: number, place: number): string {
  const k = Math.min(Math.max(place, 1), 3), g = METAL[k], id = `md${medalId++}`, w = Math.round(h * 100 / 130)
  return `<svg width="${w}" height="${h}" viewBox="0 0 100 130" role="img" aria-label="${ordinal(k)}" style="overflow:visible">`
    + `<defs><radialGradient id="${id}" cx="35%" cy="30%" r="80%"><stop offset="0" stop-color="${g[0]}"/><stop offset=".45" stop-color="${g[1]}"/><stop offset="1" stop-color="${g[2]}"/></radialGradient>`
    + `<linearGradient id="${id}r" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${g[0]}"/><stop offset=".5" stop-color="${g[2]}"/><stop offset="1" stop-color="${g[1]}"/></linearGradient></defs>`
    + `<polygon points="18,0 44,0 62,60 40,64" fill="#2f6bff"/><polygon points="27,0 35,0 54,62 47,63" fill="#d4f53c"/>`
    + `<polygon points="56,0 82,0 60,64 38,60" fill="#1d47c9"/><polygon points="65,0 73,0 53,63 46,62" fill="#d4f53c" opacity=".8"/>`
    + `<circle cx="50" cy="88" r="40" fill="url(#${id}r)"/><circle cx="50" cy="88" r="33" fill="url(#${id})"/>`
    + `<circle cx="50" cy="88" r="27" fill="none" stroke="${g[2]}" stroke-width="2.2" opacity=".55"/>`
    + `<text x="50" y="101" text-anchor="middle" font-size="36" font-weight="900" fill="${g[3]}" font-family="Inter,Arial,sans-serif">${k}</text>`
    + `<ellipse cx="37" cy="72" rx="12" ry="5.5" fill="#fff" opacity=".4" transform="rotate(-30 37 72)"/></svg>`
}
const TROPHY = (s: number) => `<svg width="${s}" height="${s}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M8 4h8v5a4 4 0 0 1-8 0V4z"/><path d="M8 6H5a3 3 0 0 0 3 4M16 6h3a3 3 0 0 1-3 4"/><path d="M12 13v4M8.5 20h7M10 17h4"/></svg>`
const SPEAKER = `<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 9h4l5-4v14l-5-4H4z"/><path d="M16.5 8.5a5 5 0 0 1 0 7M19 6a8.5 8.5 0 0 1 0 12"/></svg>`

// Who can still finish top in the final round: their points plus the most they can still win on court, against
// the most anyone has already made sure of. Null outside the final round.
export function stillInIt(s: LiveState): LRow[] | null {
  if (s.status !== 'in_progress' || s.round !== s.totalRounds || !s.courts.length || !s.rows.length) return null
  const most = new Map<string, number>(), least = new Map<string, number>()
  for (const c of s.courts) {
    if (c.done) continue
    const [a1, a2, b1, b2] = c.ids
    for (const id of [a1, a2]) { most.set(id, Math.max(0, s.target - c.score.b)); least.set(id, c.score.a) }
    for (const id of [b1, b2]) { most.set(id, Math.max(0, s.target - c.score.a)); least.set(id, c.score.b) }
  }
  const safe = Math.max(...s.rows.map(r => r.points + (least.get(r.id) ?? 0)))
  return s.rows.filter(r => r.points + (most.get(r.id) ?? 0) >= safe)
}

export const resultText = (t1: [string, string], t2: [string, string], a: number, b: number) =>
  a === b ? `${t1.map(first).join(' & ')} and ${t2.map(first).join(' & ')} draw ${a}–${b}` : a > b ? `${t1.join(' & ')} win ${a}–${b}` : `${t2.join(' & ')} win ${b}–${a}`

function header(s: LiveState): string {
  const done = s.status === 'completed', live = s.status === 'in_progress' && s.round > 0
  const label = done ? ['All rounds', 'Final result'] : live ? [s.round === s.totalRounds ? 'Final round' : 'Round', `${s.round} of ${s.totalRounds}`] : ['Starting soon', 'Not started']
  const pill = done ? '<span class="pill fin" data-testid="live-pill">FINISHED</span>'
    : live ? '<span class="pill live" data-testid="live-pill"><span class="dot"></span>LIVE</span>' : '<span class="pill off" data-testid="live-pill">SOON</span>'
  return `<div class="abs hd fx"><img class="logo" src="${LOGO}" alt="PadelTech"><div class="tn"><div class="name">${esc(s.name)}</div><div class="club">${esc(s.club)}${s.target ? ` &middot; games to ${s.target}` : ''}</div></div>`
    + `<div class="hr fx"><button type="button" id="ro" data-testid="readouts-toggle" aria-label="Read out on this screen" title="Read out on this screen">${SPEAKER}</button>`
    + `<div class="rl"><div class="cap">${label[0]}</div><div class="rn">${label[1]}</div></div>${pill}</div></div>`
}

// Up to 16 players: one column of big rows. More: two columns in a wider panel, so everyone stays on screen
// (up to 48). The courts share whatever room is left on the left.
const WIDE = 16, MAXROWS = 48
const isWide = (s: LiveState) => s.rows.length > WIDE
const leftWidth = (s: LiveState) => (isWide(s) ? 620 : 700)

function standingsPanel(s: LiveState, glow: Set<string> | null): string {
  if (isWide(s)) return widePanel(s, glow)
  const done = s.status === 'completed'
  const max = Math.max(1, ...s.rows.map(r => r.points))
  const room = 530, cap = 24
  const shown = s.rows.length > cap ? s.rows.slice(0, cap - 1) : s.rows
  const extra = s.rows.length - shown.length
  const h = Math.min(43, Math.floor(room / Math.max(1, shown.length + (extra ? 1 : 0))))
  const fs = Math.min(21, Math.round(h * 0.5)), md = Math.min(38, Math.round(h * 0.9))
  const rows = shown.map(r => {
    const cls = ['row', 'fx', r.rank === 1 && r.points > 0 ? 'one' : '', glow ? (glow.has(r.id) ? 'glow' : 'dim') : ''].filter(Boolean).join(' ')
    const mv = !done && r.move ? `<span class="mv ${r.move > 0 ? 'up' : 'dn'}">${r.move > 0 ? '&#9650;' : '&#9660;'}${Math.abs(r.move)}</span>` : ''
    return `<div class="${cls}" style="height:${h}px;font-size:${fs}px" data-testid="live-row" data-pid="${esc(r.id)}" data-rank="${r.rank}">`
      + `<span class="bar" style="top:${Math.round(h * 0.17)}px;bottom:${Math.round(h * 0.17)}px;width:${Math.max(6, Math.round(r.points / max * 320))}px"></span>`
      + `<span class="rk">${r.rank <= 3 && r.points > 0 ? medal(md, r.rank) : r.rank}</span><span class="nm">${esc(r.name)}</span>${mv}<span class="pts" style="font-size:${fs + 2}px">${r.points}</span></div>`
  }).join('')
  return `<div class="abs panel"><div class="ph fx"><span class="cap">${done ? 'Final standings' : 'Live standings'}</span><span>points</span></div>`
    + (rows || '<div class="more" style="padding:10px 0">No players yet.</div>')
    + (extra ? `<div class="more" style="height:${h}px;line-height:${h}px">+ ${extra} more</div>` : '') + '</div>'
}

function widePanel(s: LiveState, glow: Set<string> | null): string {
  const done = s.status === 'completed'
  const max = Math.max(1, ...s.rows.map(r => r.points))
  const shown = s.rows.length > MAXROWS ? s.rows.slice(0, MAXROWS - 1) : s.rows
  const extra = s.rows.length - shown.length
  const per = Math.ceil((shown.length + (extra ? 1 : 0)) / 2)
  const h = Math.min(34, Math.floor(530 / per)), fs = Math.min(17, Math.round(h * 0.55)), md = Math.min(30, Math.round(h * 0.88))
  const row = (r: LRow) => {
    const cls = ['row', 'fx', 'cmp', r.rank === 1 && r.points > 0 ? 'one' : '', glow ? (glow.has(r.id) ? 'glow' : 'dim') : ''].filter(Boolean).join(' ')
    const mv = !done && r.move ? `<span class="mv ${r.move > 0 ? 'up' : 'dn'}">${r.move > 0 ? '&#9650;' : '&#9660;'}${Math.abs(r.move)}</span>` : ''
    return `<div class="${cls}" style="height:${h}px;font-size:${fs}px" data-testid="live-row" data-pid="${esc(r.id)}" data-rank="${r.rank}">`
      + `<span class="bar" style="top:${Math.round(h * 0.15)}px;bottom:${Math.round(h * 0.15)}px;width:${Math.max(6, Math.round(r.points / max * 190))}px"></span>`
      + `<span class="rk">${r.rank <= 3 && r.points > 0 ? medal(md, r.rank) : r.rank}</span><span class="nm">${esc(r.name)}</span>${mv}<span class="pts" style="font-size:${fs + 1}px">${r.points}</span></div>`
  }
  const more = extra ? `<div class="more" style="height:${h}px;line-height:${h}px;padding-left:34px">+ ${extra} more</div>` : ''
  return `<div class="abs panel" style="width:560px"><div class="ph fx"><span class="cap">${done ? 'Final standings' : 'Live standings'} &middot; ${s.rows.length} players</span><span>points</span></div>`
    + `<div class="fx cols2"><div>${shown.slice(0, per).map(row).join('')}</div><div>${shown.slice(per).map(row).join('')}${more}</div></div></div>`
}

function courtsArea(s: LiveState, now: number): string {
  const n = s.courts.length
  if (!n) {
    const mid = s.status === 'in_progress'
    return `<div class="abs empty">${mid ? 'Next round coming up' : 'Starting soon'}<div>${mid ? 'It is drawn when the organiser starts it.' : 'Courts and live scores appear here as soon as the first round starts.'}</div></div>`
  }
  // Up to 8 courts at once; more than that take turns, a page every 12 seconds (chosen on the server, so it
  // turns even on TVs without scripts).
  const pages = Math.ceil(n / 8), per = Math.ceil(n / pages), page = Math.floor(now / 12000) % pages
  const list = s.courts.slice(page * per, page * per + per), m = list.length
  const width = leftWidth(s), cols = m <= 3 ? 1 : 2, rowsN = Math.ceil(m / cols)
  const top = 138, area = 462, gapY = cols === 1 ? 22 : 18, gapX = 16
  const h = Math.min(160, Math.floor((area - gapY * (rowsN - 1)) / rowsN)), w = Math.floor((width - gapX * (cols - 1)) / cols)
  const pager = pages > 1 ? `<div class="abs cap pager" style="left:40px;width:${width}px" data-testid="court-pager">Courts ${page * per + 1}&ndash;${page * per + m} of ${n}${Array.from({ length: pages }, (_, i) => `<span class="pd${i === page ? ' on' : ''}"></span>`).join('')}</div>` : ''
  return pager + list.map((c, i) => {
    const x = 40 + (i % cols) * (w + gapX), y = top + Math.floor(i / cols) * (h + gapY)
    const aw = c.done && c.score.a > c.score.b, bw = c.done && c.score.b > c.score.a
    const tag = c.done ? 'FINAL &#10003;' : c.started ? '<span class="red">&#9679;</span> PLAYING' : 'STARTING'
    const prog = c.done ? '' : `<div class="prog"><b style="width:${Math.min(100, Math.round((c.score.a + c.score.b) / Math.max(1, s.target) * 100))}%"></b></div>`
    const open = `<div class="court fx${c.done ? ' done' : ''}" data-testid="live-court" style="left:${x}px;top:${y}px;width:${w}px;height:${h}px${cols > 1 ? ';padding:0 20px' : ''}"><span class="ctag">${esc(c.court.toUpperCase())} &middot; ${tag}</span>`
    if (cols === 1) {
      const team = 26, score = Math.min(78, Math.round(h * 0.56))
      return open
        + `<div class="team${bw ? ' faded' : ''}" style="font-size:${team}px"><div>${esc(c.t1[0])}</div><div>${esc(c.t1[1])}</div></div>`
        + `<div class="sc" style="font-size:${score}px"><span${aw ? ' class="lime"' : ''}>${c.score.a}</span><i>&ndash;</i><span${bw ? ' class="lime"' : ''}>${c.score.b}</span></div>`
        + `<div class="team${aw ? ' faded' : ''}" style="font-size:${team}px;text-align:right"><div>${esc(c.t2[0])}</div><div>${esc(c.t2[1])}</div></div>`
        + prog + '</div>'
    }
    // Two lines: each pair with its score on the right, so full names fit
    const fs = Math.min(19, Math.round(h * 0.19)), sc = Math.min(40, Math.round(h * 0.34))
    const line = (t: [string, string], pts: number, win: boolean, lose: boolean) =>
      `<div class="cline fx${lose ? ' faded' : ''}" style="font-size:${fs}px"><span>${esc(t[0])} &amp; ${esc(t[1])}</span><span style="font-size:${sc}px;line-height:1"${win ? ' class="lime"' : ''}>${pts}</span></div>`
    return open + `<div class="ccol" style="margin-top:${cols > 1 ? 4 : 0}px">${line(c.t1, c.score.a, aw, bw)}<div style="height:${Math.max(2, Math.round(h * 0.04))}px"></div>${line(c.t2, c.score.b, bw, aw)}</div>` + prog + '</div>'
  }).join('')
}

function bottomStrip(s: LiveState, chance: LRow[] | null): string {
  if (s.status !== 'in_progress' || !s.courts.length) return ''
  const sit = s.sitting.length ? `<div class="sit"${s.sitting.length > 2 ? ' style="font-size:15px"' : ''}><span class="cap">Sitting out</span>${esc(s.sitting.join(', '))}</div>` : ''
  if (chance && chance.length) {
    const one = chance.length === 1, open = chance.length > 4
    const label = one ? 'Can’t be caught' : open ? 'Still wide open' : 'Still in with a chance'
    const who = open ? `${chance.length} players can still win it` : chance.map(r => esc(r.name)).join(' &middot; ')
    return `<div class="abs strip fx" style="width:${leftWidth(s)}px">${sit}<div class="next chance fx" data-testid="still-in"><span class="lime" style="margin-right:14px;line-height:0">${TROPHY(34)}</span><div><span class="cap">${label}</span>${who}</div></div></div>`
  }
  const left = s.courts.filter(c => !c.done).length
  const when = left === 0 ? 'when the organiser starts it' : left === 1 ? 'when the last court finishes' : `when all ${left} courts finish`
  const next = s.round < s.totalRounds ? `<div class="next"><span class="cap">Up next &middot; Round ${s.round + 1}</span>Drawn ${when}</div>` : ''
  return sit || next ? `<div class="abs strip fx" style="width:${leftWidth(s)}px">${sit}${next}</div>` : ''
}

function finishedCards(s: LiveState): string {
  const [one, two, three] = s.rows
  const W = leftWidth(s), cw = Math.round((W - 40) / 2)
  if (!one) return ''
  const joint = !!two && two.rank === 1
  const tie = two && two.points === one.points
    ? (joint ? `Level on points and wins with ${esc(first(two.name))}` : `Level on ${one.points} with ${esc(first(two.name))} — ${esc(first(one.name))} won more matches`) : ''
  const wins = (r: LRow) => `${r.won} ${r.won === 1 ? 'win' : 'wins'}`
  const colours = ['#d4f53c', '#ffffff', '#f6c544', '#7cc4ff', '#c4a8ff']
  let seed = 7
  const rnd = () => { seed = (seed * 9301 + 49297) % 233280; return seed / 233280 }
  const confetti = Array.from({ length: 30 }, (_, i) => {
    const rot = Math.round(rnd() * 180), delay = (rnd() * 0.6).toFixed(2)
    return `<span class="conf drop" style="left:${Math.round(420 + rnd() * (W - 360))}px;top:${Math.round(108 + rnd() * 26)}px;background:${colours[i % 5]};-webkit-transform:rotate(${rot}deg);transform:rotate(${rot}deg);-webkit-animation-delay:${delay}s;animation-delay:${delay}s"></span>`
  }).join('')
  const small = (r: LRow | undefined, left: number, cls: string) => {
    if (!r) return ''
    const acc = r.rank === 1 ? '#f6c544' : r.rank === 2 ? '#dbe3ee' : '#f0a36b'
    return `<div class="card ${cls}" style="left:${left}px;top:466px;width:${cw}px;height:220px;border-top:6px solid ${acc}"><div class="cin fx" style="padding:0 26px">`
      + `<div class="big" style="font-size:170px;margin-top:-88px">${Math.min(r.rank, 9)}</div>${medal(104, r.rank)}<div style="margin-left:18px;min-width:0;position:relative">`
      + `<div class="cap" style="color:${acc};font-size:15px">${s.rows.filter(x => x.rank === r.rank).length > 1 ? 'Joint ' : ''}${ordinal(r.rank)}</div>`
      + `<div style="font-size:${cw < 320 ? (r.name.length > 9 ? 22 : 26) : 30}px;font-weight:900;line-height:1.1;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;max-width:${cw - 150}px">${esc(r.name)}</div>`
      + `<div><span style="font-size:40px;font-weight:900;color:${acc}">${r.points}</span> <span style="font-size:14px;font-weight:800;color:#b9c6e4;letter-spacing:.1em">PTS</span></div>`
      + `<div style="font-size:15px;color:#d6def0;font-weight:600">${wins(r)}</div></div></div></div>`
  }
  return confetti
    + `<div class="card in1" data-testid="live-winner" style="left:52px;top:140px;width:${W - 10}px;height:300px;border-top:7px solid #d4f53c;box-shadow:0 0 60px rgba(212,245,60,.18)"><div class="cin fx">`
    + `<div class="big">1</div>${medal(190, 1)}<div style="margin-left:24px;min-width:0;position:relative">`
    + `<div class="fx lime">${TROPHY(42)}<span style="font-size:${joint ? 32 : 42}px;font-weight:900;letter-spacing:.14em;line-height:1;margin-left:12px">${joint ? 'JOINT CHAMPION' : 'CHAMPION'}</span></div>`
    + `<div style="font-size:${one.name.length > 13 ? 50 : 66}px;font-weight:900;letter-spacing:-.03em;line-height:1.05;margin-top:6px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;max-width:${W - 300}px">${esc(one.name)}</div>`
    + `<div><span style="font-size:52px;font-weight:900;color:#d4f53c;line-height:1">${one.points}</span> <span style="font-size:17px;font-weight:800;color:#b9c6e4;letter-spacing:.1em">PTS</span><span style="font-size:17px;font-weight:700;color:#d6def0;margin-left:14px">${wins(one)}</span></div>`
    + (tie ? `<div style="font-size:16px;color:#d6def0;font-weight:600;margin-top:8px">${tie}</div>` : '') + '</div></div></div>'
    + small(two, 40, 'in2') + small(three, 40 + cw + 30, 'in3')
}

// Every result from this round and the last, so the screen can put up a banner for each new one.
function results(s: LiveState): string {
  const items = s.rounds.filter(r => r.round >= s.round - 1).flatMap(r => r.matches.filter(m => m.done && m.a != null && m.b != null).map(m =>
    `<i data-m="${esc(m.matchId)}" data-c="${esc(m.court)}" data-t="${esc(resultText(m.t1, m.t2, m.a!, m.b!))}" data-ids="${esc((m.ids ?? []).join(','))}"></i>`))
  return `<div id="res" style="display:none">${items.join('')}</div>`
}

// A short fingerprint of the board, so the screen only redraws (and replays the finish) when something changed.
const sig = (t: string) => { let x = 5381; for (let i = 0; i < t.length; i++) x = ((x << 5) + x + t.charCodeAt(i)) | 0; return (x >>> 0).toString(36) }

// The board itself (also what the refresh fetches). Carries the words the announcer reads out.
export function tvBoard(s: LiveState, now = Date.now()): string {
  medalId = 0
  const firstRows = s.rows.map(r => ({ ...r, name: s.firstNames[r.id] ?? first(r.name) }))
  const next = s.round > 0 && s.courts.length ? nextRoundText(s.round, s.courts.map(c => ({ court: c.court, t1: c.f1, t2: c.f2 })), s.sitting.map(first)) : ''
  const doneBefore = s.round > 1 ? roundDoneText(s.round - 1, firstRows, false) : ''
  const fin = s.status === 'completed' ? roundDoneText(s.round, firstRows, true) : ''
  const chance = stillInIt(s)
  const glow = chance && chance.length && chance.length <= 4 ? new Set(chance.map(r => r.id)) : null
  const left = s.status === 'completed' ? finishedCards(s) : courtsArea(s, now) + bottomStrip(s, chance)
  const names = JSON.stringify(Object.fromEntries(s.rows.map(r => [r.id, r.name])))
  const inner = header(s) + left + standingsPanel(s, glow) + results(s)
  return `<div id="board" data-tid="${esc(s.id)}" data-poll="3000" data-sig="${sig(inner + s.status + s.round)}" data-round="${s.round}" data-status="${esc(s.status)}" data-next="${esc(next)}" data-done="${esc(doneBefore)}" data-final="${esc(fin)}" data-names="${esc(names)}">` + inner + '</div>'
}

// ------------------------------------------------------------------ the club TV address (/tv/<club>)

const initials = (n: string) => n.replace(/\./g, '').split(/\s+/).slice(0, 2).map(w => w[0] ?? '').join('').toUpperCase()

// "1 of 2" when two events take turns on the screen.
export function turnPill(i: number, n: number): string {
  if (n <= 1) return ''
  return `<div class="abs turn" data-testid="tv-turn"><span>EVENT ${i + 1} OF ${n}${Array.from({ length: n }, (_, k) => `<span class="pd${k === i ? ' on' : ''}" style="padding:0;border:0"></span>`).join('')}</span></div>`
}
// Put the "1 of 2" pill inside a board, and check sooner so the turns come round on time.
export const withTurn = (board: string, i: number, n: number): string =>
  n <= 1 ? board : board.replace(/data-poll="\d+"/, 'data-poll="5000"').replace(/<\/div>$/, turnPill(i, n) + '</div>')

export type ClubScreen = {
  slug: string; name: string; dateWords: string; minutes: number
  show: { events: boolean; courts: boolean; qr: boolean }
  events: { id: string; name: string; when: string; spots: { text: string; tone: 'hot' | 'open' | 'full' | 'members' } }[]
  free: { time: string; free: number }[] | null // null: closed today
  champion: { name: string; points: number; event: string; when: string } | null
  qr: { svg: string; title: string; sub: string; url: string } | null
  flip: boolean
  night: string | null // the line under the clock after closing
}

const clockHtml = (minutes: number, big = 56) => {
  const h = Math.floor(minutes / 60), m = minutes % 60
  return `<div id="clock" class="clock" data-min="${minutes}" style="font-size:${big}px">${h % 12 === 0 ? 12 : h % 12}:${String(m).padStart(2, '0')}<small>${h < 12 ? 'am' : 'pm'}</small></div>`
}

export function clubBoard(c: ClubScreen): string {
  medalId = 0
  const headHtml = `<div class="abs hd fx"><img class="logo" src="${LOGO}" alt="PadelTech"><div class="tn"><div class="name">${esc(c.name)}</div><div class="club">${esc(c.dateWords)}</div></div><div class="hr">${clockHtml(c.minutes)}</div></div>`
  if (c.night) {
    const inner = `<div class="night"><div class="abs" style="left:0;width:1280px;top:250px;text-align:center"><img class="logo" src="${LOGO}" alt="PadelTech" style="height:110px;margin:0 auto 26px">`
      + `${clockHtml(c.minutes, 120)}<div style="font-size:26px;font-weight:800;color:#b9c6e4;margin-top:14px">${esc(c.name)} &middot; ${esc(c.night)}</div></div></div>`
    return `<div id="board" data-tid="" data-poll="60000" data-sig="${sig(inner)}" data-testid="tv-night">${inner}</div>`
  }
  const tone = { hot: '#d4f53c', open: '#7cc4ff', full: '#9fb4d6', members: '#c4a8ff' }
  const W = c.show.qr && c.qr ? 740 : 1200
  const leftX = c.flip && c.show.qr && c.qr ? 500 : 40
  const parts: string[] = []
  if (c.show.events && c.events.length) {
    parts.push(`<div class="cap" style="color:#9fb4d6;margin-bottom:10px">Coming up</div>` + c.events.slice(0, 3).map((e, i) =>
      `<div class="tile ev fx${i === 0 && e.spots.tone === 'hot' ? ' hot' : ''}" data-testid="tv-event"><div style="min-width:0"><div class="cap">${esc(e.when)}</div><div class="evn" style="max-width:${W - 270}px">${esc(e.name)}</div></div><div class="sp" style="color:${tone[e.spots.tone]}"><i style="background:${tone[e.spots.tone]}"></i>${esc(e.spots.text)}</div></div>`).join(''))
  }
  if (c.show.courts) {
    parts.push(`<div class="cap" style="color:#9fb4d6;margin:${parts.length ? 18 : 0}px 0 10px">Free courts today</div>`
      + (c.free === null ? `<div class="tile" style="font-size:22px;font-weight:800;display:inline-block">Closed today</div>`
        : c.free.length ? `<div class="fx" data-testid="tv-free">${c.free.map(f => `<div class="tile slot"><b>${esc(fmtClock(f.time).replace(':00 ', ' '))}</b><span>${f.free} ${f.free === 1 ? 'court' : 'courts'}</span></div>`).join('')}</div>`
        : `<div class="tile" style="font-size:22px;font-weight:800;display:inline-block" data-testid="tv-free">Fully booked today</div>`))
  }
  if (c.champion) {
    parts.push(`<div class="tile fx" style="margin-top:${parts.length ? 22 : 0}px">${medal(74, 1)}<div style="margin-left:18px;min-width:0"><div class="cap" style="color:#f6c544;font-size:12px">${esc(c.champion.when)} champion &middot; ${esc(c.champion.event)}</div><div style="font-size:30px;font-weight:900">${esc(c.champion.name)} <span style="font-size:18px;color:#b9c6e4;font-weight:700">${c.champion.points} pts</span></div></div></div>`)
  }
  if (!parts.length) parts.push(`<div style="font-size:54px;font-weight:900;line-height:1.1;margin-top:60px">Welcome to<br><span class="lime">${esc(c.name)}</span></div>`)
  const left = `<div class="abs" style="left:${leftX}px;top:136px;width:${W}px">${parts.join('')}</div>`
  const qr = c.show.qr && c.qr ? `<div class="qrp" style="left:${c.flip ? 40 : 840}px" data-testid="tv-qr"><div class="qt">${esc(c.qr.title)}</div><div class="qs">${esc(c.qr.sub)}</div><div class="qrbox">${c.qr.svg}</div><div class="qs" style="margin-top:0">Scan with your phone camera</div>${/\/c\//.test(c.qr.url) ? `<div class="qu">${esc(c.qr.url.replace(/^https?:\/\//, ''))}</div>` : ''}</div>` : ''
  const inner = `<div class="drift"></div>` + headHtml + left + qr
  return `<div id="board" data-tid="" data-poll="60000" data-sig="${sig(inner.replace(/data-min="\d+"/, '').replace(/<div id="clock"[^]*?<\/div>/, ''))}" data-testid="tv-club">${inner}</div>`
}

// 30 minutes before: the countdown, who's in, and a QR code if there are spots left.
export function soonBoard(s: LiveState, o: { startTime: string; minutesToGo: number; spots: string | null; qr: { svg: string } | null }): string {
  medalId = 0
  const headHtml = `<div class="abs hd fx"><img class="logo" src="${LOGO}" alt="PadelTech"><div class="tn"><div class="name">${esc(s.name)}</div><div class="club">${esc(s.club)}${s.target ? ` &middot; games to ${s.target}` : ''}</div></div>`
    + `<div class="hr fx"><div class="rl"><div class="cap">Starts at</div><div class="rn">${esc(fmtClock(o.startTime))}</div></div><span class="pill off" data-testid="live-pill">SOON</span></div></div>`
  const count = o.minutesToGo > 0 ? `<div class="count">${o.minutesToGo}<small>min</small></div>` : `<div class="count" style="font-size:84px">Any minute now</div>`
  const facts = [`${s.rows.length} ${s.rows.length === 1 ? 'player' : 'players'}`, s.totalRounds ? `${s.totalRounds} rounds` : ''].filter(Boolean).join(' &middot; ')
  const qr = o.qr && o.spots ? `<div class="fx" style="margin-top:24px"><div class="qrbox" style="margin:0;padding:8px">${o.qr.svg.replace(/width="\d+"/, 'width="90"').replace(/height="\d+"/, 'height="90"')}</div><div style="margin-left:16px;font-size:22px;font-weight:900">${esc(o.spots)}<div style="font-size:16px;color:#b9c6e4;font-weight:600">Scan to grab one</div></div></div>` : ''
  const left = `<div class="abs" style="left:40px;top:150px;width:700px"><div class="cap lime" style="font-size:16px">Starting soon</div>${count}<div style="font-size:24px;font-weight:700;color:#d6def0;margin-top:12px">${facts}</div>`
    + `<div class="tile fx" style="margin-top:28px"><span class="lime" style="line-height:0;margin-right:16px">${TROPHY(40)}</span><div><div style="font-size:22px;font-weight:900">Round 1 is drawn when the organiser starts</div><div style="font-size:16px;color:#b9c6e4">Courts and partners will show here</div></div></div>${qr}</div>`
  const names = s.rows.map(r => r.name).sort((a, b) => a.localeCompare(b))
  const per = Math.max(10, Math.ceil(names.length / 2)), h = Math.min(44, Math.floor(520 / per))
  const col = (xs: string[]) => `<div style="flex:1;min-width:0">${xs.map(n => `<div class="who fx" style="height:${h}px;font-size:${Math.min(19, Math.round(h * 0.45))}px"><i>${esc(initials(n))}</i>${esc(n)}</div>`).join('')}</div>`
  const right = `<div class="abs panel"><div class="ph fx"><span class="cap">Who's in &middot; ${s.rows.length}</span></div><div class="fx" style="-webkit-box-align:start;align-items:flex-start">${col(names.slice(0, per))}<div style="width:14px"></div>${col(names.slice(per))}</div></div>`
  const inner = `<div class="drift"></div>` + headHtml + left + right
  return `<div id="board" data-tid="${esc(s.id)}" data-poll="10000" data-sig="${sig(inner)}" data-testid="tv-soon">${inner}</div>`
}

// Old-style script (no modern syntax) so it runs on old TV browsers. Only swaps the board when something changed,
// so the finish animation plays once.
const SCRIPT = `(function(){
var stage=document.getElementById('stage'),wrap=document.getElementById('wrap'),on=false,seen={},known={},queue=[],showing=false,clockBase=0,clockMin=0;
function fit(){var w=window.innerWidth||document.documentElement.clientWidth,h=window.innerHeight||document.documentElement.clientHeight,s=Math.min(w/1280,h/720),x=Math.max(0,(w-1280*s)/2),y=Math.max(0,(h-720*s)/2),t='translate('+x+'px,'+y+'px) scale('+s+')';stage.style.webkitTransform=t;stage.style.transform=t}
fit();window.onresize=fit;
function h(t){return String(t||'').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;')}
function att(n){var b=document.getElementById('board');return b?b.getAttribute(n):''}
function say(t){if(!on||!t||!window.speechSynthesis)return;try{var u=new SpeechSynthesisUtterance(t);u.lang='en-NZ';window.speechSynthesis.speak(u)}catch(e){}}
function paintRo(){var b=document.getElementById('ro');if(!b)return;if(!window.speechSynthesis){b.style.display='none';return}b.className=on?'on':'';b.setAttribute('aria-pressed',on?'true':'false')}
document.onclick=function(e){var t=(e||window.event).target||(e||window.event).srcElement;while(t&&t.id!=='ro')t=t.parentNode;if(!t)return;on=!on;paintRo();if(on){say('Read-outs are on.')}else{try{window.speechSynthesis.cancel()}catch(x){}}};
function ranks(){var m={},r=wrap.querySelectorAll('[data-pid]');for(var i=0;i<r.length;i++)m[r[i].getAttribute('data-pid')]=+r[i].getAttribute('data-rank');return m}
function results(){var o=[],r=wrap.querySelectorAll('#res i');for(var i=0;i<r.length;i++)o.push({m:r[i].getAttribute('data-m'),c:r[i].getAttribute('data-c'),t:r[i].getAttribute('data-t'),ids:(r[i].getAttribute('data-ids')||'').split(',')});return o}
function ord(n){var s=['th','st','nd','rd'],v=n%100;return n+(v>=11&&v<=13?'th':(s[n%10]||'th'))}
function learn(){var r=results();for(var i=0;i<r.length;i++)seen[r[i].m]=1;known[att('data-tid')]=1}learn();
function two(n){return (n<10?'0':'')+n}
function paintClock(){var c=document.getElementById('clock');if(!c)return;var m=(clockMin+Math.floor((new Date().getTime()-clockBase)/60000))%1440,hh=Math.floor(m/60);c.innerHTML=(hh%12===0?12:hh%12)+':'+two(m%60)+'<small>'+(hh<12?'am':'pm')+'</small>'}
function startClock(){var c=document.getElementById('clock');if(!c)return;clockMin=+c.getAttribute('data-min');clockBase=new Date().getTime();paintClock()}
startClock();setInterval(paintClock,10000);
function next(){if(showing||!queue.length)return;var q=queue.shift(),el=document.getElementById('moment'),sh=document.getElementById('shade');showing=true;
el.innerHTML='<div class="fx"><div><div class="mc">'+h(q.c)+' &middot; Final</div><div class="mt">'+h(q.t)+'</div>'+(q.u?'<div class="mu">'+q.u+'</div>':'')+'</div></div>';
el.className='';el.style.display='block';sh.style.display='block';void el.offsetWidth;el.className='sweep';
setTimeout(function(){el.style.display='none';sh.style.display='none';showing=false;next()},6000)}
function tick(){var x=new XMLHttpRequest();x.open('GET',location.pathname+'?fragment=1&t='+new Date().getTime(),true);
x.onreadystatechange=function(){if(x.readyState!==4||x.status!==200)return;var g=x.responseText.match(/data-sig="([0-9a-z]+)"/);if(g&&g[1]===att('data-sig'))return;
var r0=+att('data-round'),s0=att('data-status'),t0=att('data-tid'),before=ranks();wrap.innerHTML=x.responseText;paintRo();startClock();var t1=att('data-tid');
if(t1!==t0){before={};if(!t1||!known[t1]){learn();return}}
var after=ranks(),names={};try{names=JSON.parse(att('data-names'))}catch(e){}
var res=results();for(var i=0;i<res.length;i++){var q=res[i];if(seen[q.m])continue;seen[q.m]=1;var best=null,gain=0;
for(var j=0;j<q.ids.length;j++){var id=q.ids[j];if(before[id]&&after[id]&&before[id]-after[id]>gain){gain=before[id]-after[id];best=id}}
q.u=best?h(names[best]||'')+(after[best]===1?' goes top':' moves up to '+ord(after[best]))+'<b>&#9650;'+gain+'</b>':'';
say(q.c+'. '+q.t.replace(/\\u2013/g,' to ')+'.');queue.push(q)}next();
if(t1!==t0)return;var r1=+att('data-round'),s1=att('data-status');if(r1>r0){say(att('data-done'));say(att('data-next'))}else if(s1==='completed'&&s0!=='completed'){say(att('data-final'))}};x.send()}
function loop(){tick();setTimeout(loop,Math.max(2000,+att('data-poll')||3000))}
paintRo();setTimeout(loop,Math.max(2000,+att('data-poll')||3000))})();`

export function tvShell(title: string, board: string, back: string, refreshSeconds = 5): string {
  return head(title, `<noscript><meta http-equiv="refresh" content="${refreshSeconds}"></noscript>`)
    + `<body data-testid="live-tv"><div id="stage"><div id="wrap">${board}</div><div id="shade"></div><div id="moment" data-testid="live-moment"></div></div>`
    + `<a class="back" href="${esc(back)}" data-testid="page-back">&#8249; Back</a>`
    + `<script>${SCRIPT}</script></body></html>`
}
export const tvPage = (s: LiveState): string => tvShell(`${s.name} · Live`, tvBoard(s), `/tournaments/${s.id}`)

export function tvNotFound(): string {
  return head('Live · PadelTech') + `<body class="page"><a class="back" href="/tv">&#8249; Back</a><div class="form"><img class="logo" src="${LOGO}" alt="PadelTech"><div class="h1">This tournament isn't available</div><div class="p">Check the code on the organiser's phone and try again.</div></div></body></html>`
}

// The code page: a plain form, so it works on any TV browser.
export function tvCodePage(error = '', code = ''): string {
  return head('Show a tournament · PadelTech')
    + `<body class="page"><a class="back" href="/tournaments" data-testid="page-back">&#8249; Back</a><form class="form" method="get" action="/tv" data-testid="tv-code-page">`
    + `<img class="logo" src="${LOGO}" alt="PadelTech"><div class="h1">Show a tournament on this screen</div><div class="p">Type the code from the organiser's phone (Show on a screen).</div>`
    + `<input class="code" name="code" value="${esc(code)}" maxlength="8" autocomplete="off" autocapitalize="characters" spellcheck="false" placeholder="ABC123" aria-label="Screen code" data-testid="tv-code" autofocus>`
    + (error ? `<div class="err" role="alert">${esc(error)}</div>` : '')
    + `<button class="go" type="submit" data-testid="tv-code-go">Show it</button></form></body></html>`
}

export const htmlResponse = (body: string, status = 200) =>
  new Response(body, { status, headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' } })
