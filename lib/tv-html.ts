// The club TV pages as plain HTML: no app code needed, so they work on old smart-TV browsers too. Built on the
// server; a small old-style script refreshes the board every few seconds (or the page reloads itself if scripts
// are off), and can read results out loud.
import type { LiveState } from '@/lib/americano-live-server'
import { nextRoundText, roundDoneText } from '@/lib/americano-live'

export const esc = (s: unknown): string => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]!))
const first = (n: string) => n.split(' ')[0]
const initials = (n: string) => n.split(' ').map(x => x[0]).join('').slice(0, 2).toUpperCase()

const CSS = `
*{box-sizing:border-box;margin:0;padding:0}
html,body{min-height:100%}
body{background-color:#0c1736;background-image:radial-gradient(ellipse at top,#1d3f8d 0%,#12234f 45%,#0c1736 80%);color:#ffffff;font-family:Inter,"Segoe UI",Roboto,Arial,sans-serif;padding:2.6vw 3vw}
a{color:#ffffffcc;color:rgba(255,255,255,.8);text-decoration:none;font-weight:800;font-size:16px;font-size:1.3vw}
.top{display:-webkit-box;display:flex;-webkit-box-pack:justify;justify-content:space-between;-webkit-box-align:center;align-items:center;margin:1vw 0 2vw}
.name{font-size:36px;font-size:2.7vw;font-weight:900}.club{font-size:16px;font-size:1.25vw;opacity:.8;margin-top:.3vw}
.pill{border-radius:999px;padding:10px 18px;padding:.8vw 1.4vw;font-size:15px;font-size:1.1vw;font-weight:800;letter-spacing:.08em;background:#e5484d;white-space:nowrap}
.pill.off{background:#2a3a66}
.cols{display:-webkit-box;display:flex}
.left{width:55%;margin-right:3%}.right{width:42%}
.row{display:-webkit-box;display:flex;-webkit-box-align:center;align-items:center;border-bottom:1px solid #2a3a66;padding:.7vw 0;font-size:21px;font-size:1.65vw}
.rk{width:2.6vw;font-weight:900}.rk.one{color:#d4f53c}
.av{width:3vw;height:3vw;line-height:3vw;border-radius:50%;background:#2a3a66;text-align:center;font-size:.95vw;font-weight:800;margin-right:1vw}
.nm{font-weight:600;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;max-width:22vw}
.mv{width:3vw;margin-left:.8vw;font-size:1.05vw;font-weight:800}.up{color:#22b06c}.dn{color:#e5484d}
.pts{margin-left:auto;font-weight:900;font-size:26px;font-size:2vw}
.court{background:#1a2a57;border:1px solid #2d3f73;border-radius:16px;padding:1vw 1.3vw;margin-bottom:1vw}
.ck{font-size:13px;font-size:.95vw;letter-spacing:.12em;opacity:.75;font-weight:800}
.cl{display:-webkit-box;display:flex;-webkit-box-pack:justify;justify-content:space-between;-webkit-box-align:center;align-items:center;font-size:19px;font-size:1.5vw;font-weight:700;margin-top:.3vw}
.cs{font-weight:900;font-size:34px;font-size:2.6vw}.lead{color:#d4f53c}
.lime{background:#d4f53c;color:#0b1220;border-radius:16px;padding:1vw 1.3vw;font-weight:800;font-size:17px;font-size:1.3vw;margin-bottom:1vw}
.win{text-align:center;font-size:24px;font-size:2vw;font-weight:900}
.podium{display:-webkit-box;display:flex;-webkit-box-pack:center;justify-content:center;-webkit-box-align:end;align-items:flex-end;margin-bottom:1.4vw}
.pod{width:11vw;margin:0 .6vw;text-align:center}
.pav{width:4.4vw;height:4.4vw;line-height:4.4vw;border-radius:50%;margin:0 auto;font-weight:900;font-size:1.6vw;color:#0b1220}
.pav.one{width:5.4vw;height:5.4vw;line-height:5.4vw;font-size:2vw}
.pnm{font-weight:900;font-size:1.45vw;margin-top:.5vw;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}.ppt{font-size:1.05vw;opacity:.8}
.pblk{margin-top:.5vw;border-radius:14px 14px 0 0;color:#0b1220;font-weight:900;font-size:2.6vw;text-align:center}
.rest .row{font-size:1.4vw;padding:.45vw 0}.rest .pts{font-size:1.6vw}
.live{background:#e5484d;color:#fff;border-radius:999px;padding:.15vw .7vw;font-size:.85vw;font-weight:900;letter-spacing:.06em;float:right}
.fin{background:#2a3a66;color:#fff;border-radius:999px;padding:.15vw .7vw;font-size:.85vw;font-weight:900;letter-spacing:.06em;float:right}
.btn{display:block;width:100%;border-radius:999px;border:2px solid #ffffff;background:transparent;color:#ffffff;padding:.8vw;font-size:15px;font-size:1.1vw;font-weight:800;margin-top:.5vw}
.btn.on{background:#d4f53c;color:#0b1220;border-color:#d4f53c}
.form{max-width:640px;margin:6vw auto 0;text-align:center}
.h1{font-size:40px;font-size:3.6vw;font-weight:900}.p{font-size:18px;font-size:1.6vw;opacity:.85;margin-top:1vw}
.code{display:block;width:100%;margin-top:2.5vw;text-align:center;border-radius:18px;padding:16px;font-size:56px;font-size:4.6vw;font-weight:900;letter-spacing:.3em;text-transform:uppercase;background:#1a2a57;border:3px solid #4a5f99;color:#ffffff}
.go{display:block;width:100%;margin-top:1.6vw;border:0;border-radius:999px;padding:16px;font-size:24px;font-size:2vw;font-weight:900;background:#d4f53c;color:#0b1220}
.err{margin-top:1.4vw;font-weight:800;color:#ffb547;font-size:18px;font-size:1.6vw}
`

function head(title: string, extra = '') {
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(title)}</title><meta name="robots" content="noindex"><style>${CSS}</style>${extra}</head>`
}

// The board itself (also what the refresh fetches). Carries the words the announcer reads out.
export function tvBoard(s: LiveState): string {
  const firstRows = s.rows.map(r => ({ ...r, name: s.firstNames[r.id] ?? first(r.name) }))
  const next = s.round > 0 && s.courts.length ? nextRoundText(s.round, s.courts.map(c => ({ court: c.court, t1: c.f1, t2: c.f2 })), s.sitting.map(first)) : ''
  const doneBefore = s.round > 1 ? roundDoneText(s.round - 1, firstRows, false) : ''
  const fin = s.status === 'completed' ? roundDoneText(s.round, firstRows, true) : ''
  const pill = s.status === 'completed' ? 'FINISHED' : s.round > 0 ? `&#9679; ROUND ${s.round} OF ${s.totalRounds}` : 'NOT STARTED'
  // T1 · the top three on a podium (gold, silver, bronze), everyone else beneath.
  const MED = ['#f5c542', '#c9d3e0', '#e0965a'], H = [12, 8.6, 6.6]
  const scored = s.rows.some(r => r.points > 0)
  const top = scored ? s.rows.slice(0, 3) : []
  const pod = top.length ? `<div class="podium">${[1, 0, 2].filter(i => top[i]).map(i => { const r = top[i]
    return `<div class="pod" data-testid="live-row"><div class="pav${i === 0 ? ' one' : ''}" style="background:${MED[i]}">${esc(initials(r.name))}</div><div class="pnm">${esc(r.name)}</div><div class="ppt">${r.points} pts</div><div class="pblk" style="height:${H[i]}vw;line-height:${H[i]}vw;background:${i === 0 ? '#d4f53c' : MED[i]}">${i + 1}</div></div>` }).join('')}</div>` : ''
  const rows = pod + `<div class="rest">` + s.rows.slice(top.length, 12).map(r => `<div class="row" data-testid="live-row"><span class="rk">${r.rank}</span><span class="av">${esc(initials(r.name))}</span><span class="nm">${esc(r.name)}</span><span class="mv ${r.move > 0 ? 'up' : 'dn'}">${r.move ? (r.move > 0 ? '&#9650;' : '&#9660;') + Math.abs(r.move) : ''}</span><span class="pts">${r.points}</span></div>`).join('') + `</div>`
  const courts = s.courts.map(c => {
    const lead = c.score.a === c.score.b ? 0 : c.score.a > c.score.b ? 1 : 2
    return `<div class="court" data-testid="live-court"><div class="ck">${esc(c.court.toUpperCase())}<span class="${c.done || !c.started ? 'fin' : 'live'}">${c.done ? 'FINAL' : c.started ? '&#9679; LIVE' : 'STARTING'}</span></div>`
      + `<div class="cl"><span>${esc(first(c.t1[0]))} &amp; ${esc(first(c.t1[1]))}</span><span class="cs${lead === 1 ? ' lead' : ''}">${c.score.a}</span></div>`
      + `<div class="cl"><span>${esc(first(c.t2[0]))} &amp; ${esc(first(c.t2[1]))}</span><span class="cs${lead === 2 ? ' lead' : ''}">${c.score.b}</span></div></div>`
  }).join('')
  const sitting = s.sitting.length ? `<div class="lime">Sitting out: ${esc(s.sitting.join(', '))}</div>` : ''
  const left = s.courts.filter(c => !c.done).length
  const nextUp = s.status === 'in_progress' && s.round < s.totalRounds && s.courts.length ? `<div class="lime">Next up: Round ${s.round + 1} &middot; drawn when ${left === 0 ? 'the organiser starts it' : left === 1 ? 'the last court finishes' : `all ${left} courts finish`}</div>` : ''
  const winner = s.status === 'completed' && s.rows[0] ? `<div class="lime win" data-testid="live-winner">&#127942; ${esc(s.rows[0].name)} wins!</div>` : ''
  return `<div id="board" data-round="${s.round}" data-status="${esc(s.status)}" data-next="${esc(next)}" data-done="${esc(doneBefore)}" data-final="${esc(fin)}">`
    + `<div class="top"><div><div class="name">${esc(s.name)}</div><div class="club">${esc(s.club)}</div></div><span class="pill${s.status === 'in_progress' ? '' : ' off'}" data-testid="live-pill">${pill}</span></div>`
    + `<div class="cols"><div class="left">${rows || '<div class="p">No players yet.</div>'}</div><div class="right">${courts}${sitting}${nextUp}${winner}</div></div></div>`
}

// Old-style script (no modern syntax) so it runs on old TV browsers.
const SCRIPT = `(function(){
var wrap=document.getElementById('wrap'),on=false,btn=document.getElementById('ro');
function att(n){var b=document.getElementById('board');return b?b.getAttribute(n):''}
function say(t){if(!on||!t||!window.speechSynthesis)return;try{var u=new SpeechSynthesisUtterance(t);u.lang='en-NZ';window.speechSynthesis.speak(u)}catch(e){}}
if(btn){if(!window.speechSynthesis){btn.style.display='none'}btn.onclick=function(){on=!on;btn.className=on?'btn on':'btn';btn.innerHTML=on?'&#128266; Read-outs on &middot; press to stop':'&#128264; Read out on this screen';if(on){say('Read-outs are on.')}else{try{window.speechSynthesis.cancel()}catch(e){}}}}
function tick(){var x=new XMLHttpRequest();x.open('GET',location.pathname+'?fragment=1&t='+new Date().getTime(),true);
x.onreadystatechange=function(){if(x.readyState!==4||x.status!==200)return;var r0=+att('data-round'),s0=att('data-status');wrap.innerHTML=x.responseText;
var r1=+att('data-round'),s1=att('data-status');if(r1>r0){say(att('data-done'));say(att('data-next'))}else if(s1==='completed'&&s0!=='completed'){say(att('data-final'))}};x.send()}
setInterval(tick,3000)})();`

export function tvPage(s: LiveState): string {
  return head(`${s.name} · Live`, '<noscript><meta http-equiv="refresh" content="5"></noscript>')
    + `<body data-testid="live-tv"><a href="/tournaments/${esc(s.id)}" data-testid="page-back">&#8249; Back</a>`
    + `<div id="wrap">${tvBoard(s)}</div>`
    + `<div style="position:fixed;right:2.5vw;bottom:1.5vw;width:30%"><button type="button" id="ro" class="btn" data-testid="readouts-toggle">&#128264; Read out on this screen</button></div>`
    + `<script>${SCRIPT}</script></body></html>`
}

export function tvNotFound(): string {
  return head('Live · PadelTech') + `<body><a href="/tv">&#8249; Back</a><div class="form"><div class="h1">This tournament isn't available</div><div class="p">Check the code on the organiser's phone and try again.</div></div></body></html>`
}

// The code page: a plain form, so it works on any TV browser.
export function tvCodePage(error = '', code = ''): string {
  return head('Show a tournament · PadelTech')
    + `<body><a href="/tournaments" data-testid="page-back">&#8249; Back</a><form class="form" method="get" action="/tv" data-testid="tv-code-page">`
    + `<div class="h1">Show a tournament on this screen</div><div class="p">Type the code from the organiser's phone (Show on a screen).</div>`
    + `<input class="code" name="code" value="${esc(code)}" maxlength="8" autocomplete="off" autocapitalize="characters" spellcheck="false" placeholder="ABC123" aria-label="Screen code" data-testid="tv-code" autofocus>`
    + (error ? `<div class="err" role="alert">${esc(error)}</div>` : '')
    + `<button class="go" type="submit" data-testid="tv-code-go">Show it</button></form></body></html>`
}

export const htmlResponse = (body: string, status = 200) =>
  new Response(body, { status, headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' } })
