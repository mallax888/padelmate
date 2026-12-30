import Link from 'next/link'
import { LegalPage, H2, P, UL, B, Note } from '@/components/legal/LegalPage'
import { BUSINESS } from '@/lib/business'

export const metadata = { title: 'Refunds and cancellations' }

export default function RefundsPage() {
  return (
    <LegalPage title="Refunds and cancellations">
      <P>This page explains what you get back when you cancel or change a booking. It follows the rules built into the app, so what you read here is what happens. It sits alongside, and does not limit, your rights under the Consumer Guarantees Act 1993 and the Fair Trading Act 1986.</P>

      <H2>If you cancel a booking</H2>
      <P>Each club sets how much notice gets a full refund (2, 6, 12, 24 or 48 hours) and what happens after that. You see that club&apos;s rule when you book, on your booking and in your confirmation email. If a club changes its rule later, games you have already booked keep the one they were booked under. Unless a club has set its own, it is:</P>
      <UL>
        <li><B>24 hours or more before it starts:</B> a full refund. You choose: back to the card you paid with (usually within 5–10 business days), or into your Padel Wallet, ready to use straight away. Anything you paid from your wallet goes back there.</li>
        <li><B>Less than 24 hours before it starts:</B> 50% of what you paid comes back as credit in your Padel Wallet, to use on a future booking at that club. (Some clubs keep the payment instead; their rule says so.)</li>
        <li><B>Not paid yet:</B> cancel at any time with no charge.</li>
      </UL>
      <P>To cancel, open <B>My bookings</B>, choose the booking and tap <B>Cancel</B>. The app shows you what you will get back before you confirm.</P>

      <H2>Changing the day, time or court</H2>
      <P>You can change a booking to another free time or court at the same club, any time before the 24-hour mark (or your club&apos;s own). There is no fee for changing. If the new time costs more, you pay the difference before the booking moves. If it costs less, the difference comes back to you: into your Padel Wallet or back to your card, whichever you choose. Friends who have already paid their share never pay more because of a change you make, and get their part of any saving back on their card.</P>

      <H2>Split bookings</H2>
      <UL>
        <li>If the person who booked cancels, <B>everyone else on the booking is refunded in full</B>, whatever the notice.</li>
        <li>If the court is released because some shares were not paid in time, <B>everyone who had paid is refunded in full</B>, including the person who booked.</li>
        <li>Unpaid shares are simply withdrawn. No one is charged for a share they didn&apos;t pay.</li>
      </UL>

      <H2>Weekly regulars</H2>
      <P>Each held week is paid separately, by the date shown (48 hours before play). A week that isn&apos;t paid is released with no charge. You can skip a week with at least 24 hours&apos; notice, and the normal cancellation rules above apply to weeks you have already paid for.</P>

      <H2>If the club or we cancel</H2>
      <P>If a court isn&apos;t available because the club or {BUSINESS.tradingName} cancels or can&apos;t provide it, you get a <B>full refund</B>, or a free move to another time if you prefer.</P>

      <H2>Padel Wallet</H2>
      <UL>
        <li>Your wallet holds credit to play with: gift cards, packs, money back you chose to keep as credit, and credit other players send you. It comes off your next booking at that club by itself, unless you switch it off when you pay.</li>
        <li>Credit belongs to the club it came from and is spent there.</li>
        <li><B>Gift cards and packs last 3 years.</B> Credit from a cancelled or changed booking lasts 1 year. Credit passed on to another player keeps its own date. We tell you about a month before any of it runs out.</li>
        <li>Credit is for playing and can&apos;t be turned back into money, unless the law says otherwise or something has gone wrong. If a pack isn&apos;t what was described, or the club can&apos;t provide courts, contact us and we&apos;ll put it right.</li>
      </UL>

      <H2>Memberships</H2>
      <P>If a membership isn&apos;t what was described, or something went wrong when you bought it, contact us and we&apos;ll put it right.</P>

      <H2>When something goes wrong</H2>
      <P>If a booking doesn&apos;t match what you paid for (for example a double-booked court, or one that wasn&apos;t ready), you are entitled to have it put right, to a price reduction, or to a refund under New Zealand consumer law. That is in addition to anything on this page. Please tell us or the club as soon as you can.</P>

      <H2>How refunds are paid</H2>
      <P>Refunds go back to the original payment method through Stripe, our payment provider. Your bank decides how fast it shows on your statement, which is normally 5–10 business days. If a refund hasn&apos;t arrived after that, <Link href="/contact" style={{ color: 'var(--brand-primary-text)' }}>contact us</Link> and we&apos;ll chase it.</P>

      <Note>Please contact us before asking your bank to reverse a payment. We can usually sort it out faster.</Note>
    </LegalPage>
  )
}
