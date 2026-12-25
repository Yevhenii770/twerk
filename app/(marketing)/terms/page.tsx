import type { Metadata } from 'next'
import { getClassSettings } from '@/lib/dal'
import { classAddress, STUDIO_PHONE } from '@/lib/studio'
import { CLASS_IDS, CLASS_STATIC } from '@/lib/classes'
import { CHALLENGE, CHALLENGE_CANCEL_HOURS, CHALLENGE_REFUND_MINUTES } from '@/lib/challenge'
import { REFUND_CUTOFF_HOURS, REFUND_GRACE_MINUTES } from '@/lib/refundPolicy'

export const metadata: Metadata = {
  title: 'Terms of Service',
  description: 'Terms of Service for bounce lab Dance Studio in Portland, Oregon. Booking policies, cancellation, and studio rules.',
  alternates: { canonical: 'https://bounce-lab.com/terms' },
}

export default async function TermsPage() {
  const settings = await getClassSettings()
  const tel = `tel:+1${STUDIO_PHONE.replace(/\D/g, '')}`
  return (
    <section className="legal-page">
      <div className="legal-header">
        <p className="mk-eyebrow">Legal</p>
        <h1 className="mk-section-title">Terms of Service</h1>
        <p className="legal-updated">Last updated: December 25, 2026</p>
      </div>
      <div className="legal-content">
        <p>Welcome to bounce lab Dance Studio. By using our website (bounce-lab.com) and booking classes, you agree to the following terms.</p>

        <h2>Class Bookings</h2>
        <ul>
          <li>All bookings are subject to availability.</li>
          <li>We recommend booking in advance online to secure your spot.</li>
          <li>Walk-ins are welcome based on availability.</li>
        </ul>

        <h2>Cancellation &amp; Refund Policy</h2>
        <ul>
          <li><strong>Single classes:</strong> cancel up to <strong>{REFUND_CUTOFF_HOURS} hours</strong> before class for a full refund, right from the link in your confirmation email.</li>
          <li><strong>Changed your mind right after booking?</strong> You can cancel for a full refund within <strong>{REFUND_GRACE_MINUTES} minutes</strong> of paying, as long as the class hasn&rsquo;t started.</li>
          <li>Cancellations less than {REFUND_CUTOFF_HOURS} hours before class (after those {REFUND_GRACE_MINUTES} minutes) are non-refundable.</li>
          <li><strong>Monthly Pass:</strong> cancel the whole pass for a full refund up to {REFUND_CUTOFF_HOURS} hours before your first class, or within {REFUND_GRACE_MINUTES} minutes of paying. After that it&rsquo;s non-refundable, but you can text us at <a href={tel}>{STUDIO_PHONE}</a> to move a date or switch to the other class.</li>
          <li>Refunds go back to the card you paid with. No-shows forfeit the class fee.</li>
        </ul>

        <h2>{CHALLENGE.name}</h2>
        <ul>
          <li>{CHALLENGE.classes} classes, any mix of {CLASS_IDS.map(id => CLASS_STATIC[id].label).join(' and ')}. You book and manage your classes on your own challenge page.</li>
          <li>Valid for <strong>{CHALLENGE.validWeeks} weeks</strong> from your first class. Classes not used in that time expire.</li>
          <li>Cancel a booked class up to <strong>{CHALLENGE_CANCEL_HOURS} hours</strong> before it starts and it goes back to your balance.</li>
          <li><strong>Full refund within {CHALLENGE_REFUND_MINUTES} minutes of purchase</strong>, as long as none of your classes has started. One refund per person. After {CHALLENGE_REFUND_MINUTES} minutes the challenge is non-refundable.</li>
          <li>Can&rsquo;t continue? You can pass your remaining classes to a friend from your challenge page. A passed-on challenge can&rsquo;t be refunded.</li>
        </ul>

        <h2>Studio Rules</h2>
        <ul>
          <li>Arrive 5&ndash;10 minutes before class starts.</li>
          <li>Wear appropriate dancewear and footwear for your class.</li>
          <li>Photography and video recording during class require instructor permission.</li>
          <li>bounce lab is a judgment-free zone &mdash; respect all students and staff.</li>
        </ul>

        <h2>Health &amp; Safety</h2>
        <ul>
          <li>You participate in classes at your own risk. Dance involves physical activity that may result in injury.</li>
          <li>Please inform the instructor of any medical conditions or injuries before class.</li>
          <li>If you feel unwell during class, stop and notify the instructor immediately.</li>
        </ul>

        <h2>Intellectual Property</h2>
        <p>All content on bounce-lab.com &mdash; including text, images, videos, logos, and choreography &mdash; is the property of bounce lab Dance Studio and may not be reproduced without written permission.</p>

        <h2>Changes to These Terms</h2>
        <p>We may update these terms from time to time. The most current version will always be available on this page.</p>

        <h2>Contact</h2>
        <p>Questions about these terms? Reach out:</p>
        <ul>
          <li>Phone: <a href={tel}>{STUDIO_PHONE}</a></li>
          {CLASS_IDS.map(id => <li key={id}>{CLASS_STATIC[id].label}: {classAddress(id, settings)}</li>)}
        </ul>
      </div>
    </section>
  )
}
