import Link from 'next/link'
import { Manrope } from 'next/font/google'
import styles from './Landing.module.css'
import { Logo } from '@/components/ui/BrandMark'
import RoleDoors from './RoleDoors'
import ChatLink from './ChatLink'
import Slogan from '@/components/ui/Slogan'
import { BUSINESS, LEGAL_LINKS } from '@/lib/business'

const manrope = Manrope({ subsets: ['latin'], weight: ['500', '700', '800'] })

export default function Landing() {
  return (
    <div className={`${styles.field} ${manrope.className}`}>
      <nav className={styles.nav}>
        <div className={styles.brand}>
          <Logo height={60} tone="dark" className={styles.brandlogo} />
        </div>
        <div className={styles.navActions}>
          <Link href="/auth/login" className={`${styles.btn} ${styles.btnLime} ${styles.btnNav}`} data-testid="landing-signin">Log in</Link>
        </div>
      </nav>

      <div className={styles.wrap}>
        <section style={{ padding: '36px 0 44px', textAlign: 'center', color: 'var(--ink)' }} id="choose" aria-label="Choose how you use PadelTech" data-testid="two-doors">
          <h1 style={{ fontSize: 'clamp(30px, 5vw, 46px)', lineHeight: 1.1, fontWeight: 800, margin: 0, color: 'var(--ink)', border: 'none', padding: 0 }}><Slogan /></h1>
          <p style={{ opacity: 0.75, margin: '12px auto 28px', maxWidth: 480 }}>Pick one and we&apos;ll show you what&apos;s in it for you.</p>
          <RoleDoors />
          <p className="note-under" style={{ color: 'inherit', opacity: 0.75 }}><a href="#everything" style={{ textDecoration: 'none' }}>See how it works ↓</a></p>
        </section>

        {/* The look people liked (big two-line title, four feature tiles), tightened up: no phone pictures, shorter gaps. */}
        <section className={styles.hero} id="everything" data-testid="landing-hero">
          <div>
            <h2 className={styles.heroTitle}>Less admin.<br /><span className={styles.accent}>More padel.</span></h2>
            <p className={styles.heroSub}>Find a court, split the bill, and track every match — all in one app built for padel clubs.</p>
            <div className={styles.featGrid}>
              <div className={styles.feat}>
                <div className={styles.featIcon} style={{ background: 'var(--blue)' }}>
                  <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4"><rect x="3" y="4" width="18" height="17" rx="2"/><path d="M3 9h18M8 3v4M16 3v4"/></svg>
                </div>
                <div className={styles.featText}><b>Smart booking</b><span>Live availability, instant confirmation</span></div>
              </div>
              <div className={styles.feat}>
                <div className={styles.featIcon} style={{ background: 'var(--teal)' }}>
                  <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4"><circle cx="9" cy="8" r="3.2"/><path d="M2 20c0-3.3 3.1-6 7-6s7 2.7 7 6"/><path d="M17 8a3 3 0 110 6M22 20c0-2.6-2-4.8-5-5.6"/></svg>
                </div>
                <div className={styles.featText}><b>Invite &amp; split</b><span>Bring friends, split the cost fairly</span></div>
              </div>
              <div className={styles.feat}>
                <div className={styles.featIcon} style={{ background: 'var(--violet)' }}>
                  <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4"><rect x="2" y="6" width="20" height="13" rx="2"/><path d="M2 10h20"/></svg>
                </div>
                <div className={styles.featText}><b>Secure payments</b><span>Card, credits or membership — your call</span></div>
              </div>
              <div className={styles.feat}>
                <div className={styles.featIcon} style={{ background: 'var(--coral)' }}>
                  <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4"><path d="M3 3v18h18"/><path d="M7 15l4-5 3 3 5-7"/></svg>
                </div>
                <div className={styles.featText}><b>Track stats</b><span>Every score, streak and rank in one place</span></div>
              </div>
            </div>
          </div>
        </section>

        <section id="clubs" className={styles.how} data-testid="how-it-works">
          {/* What owners get, in the app's own blue so it stands out; owners start from Club owner at the top. */}
          <div className={styles.clubCard}>
            <div className={styles.kicker}>For clubs</div>
            <h2 className={styles.howTitle}>Your club, <span style={{ color: 'var(--lime)' }}>full.</span></h2>
            <p className={styles.clubLead}>Bookings, payments and your team in one place. Paid straight to your bank.</p>
            <ul className={styles.clubTicks}>
              <li>No monthly fee: we only earn when you do</li>
              <li>Set up in about 5 minutes</li>
              <li>Players book and pay on their phones</li>
            </ul>
          </div>
          {/* This part only shows what the app does; everyone starts at the top, as a Player or a Club owner. */}
          <p className="note-under" style={{ textAlign: 'center', color: 'var(--ink-muted)' }}><a href="#choose" data-testid="back-to-doors" style={{ color: 'var(--ink)', fontWeight: 800, textDecoration: 'underline' }}>Get started: Player or Club owner ↑</a></p>
        </section>

        {/* One quiet footer, centred, one size: the trust line, then the links, then the company. Live chat is a link
            here instead of a floating bubble on this page. */}
        <style>{'.support-chat-float{display:none!important}'}</style>
        <footer data-testid="landing-legal" className={styles.footer}>
          <div className={styles.footTrust}>Clubs in NZ, Australia &amp; South Africa · Secure payments · <ChatLink className={styles.footLink} /></div>
          <nav className={styles.footLinks}>{LEGAL_LINKS.map(l => <Link key={l.href} href={l.href} className={styles.footLink}>{l.label}</Link>)}</nav>
          <div className={styles.footCo}>© {BUSINESS.legalName}</div>
        </footer>
      </div>
    </div>
  )
}
