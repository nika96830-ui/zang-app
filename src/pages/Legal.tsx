import { Link } from 'react-router-dom';

type Section = { title: string; paragraphs?: string[]; items?: string[] };
type Doc = { title: string; updated: string; sections: Section[] };

const EMAIL = 'zamanovarasha@gmail.com';
const DOMAIN = 'seyra-chi.vercel.app';

const docs: Record<'terms' | 'privacy' | 'refund', Doc> = {
  terms: {
    title: 'Terms of Service — ZANG',
    updated: 'Last updated: November 2026',
    sections: [
      { title: '1. Acceptance of Terms', paragraphs: ['By accessing or using ZANG (' + DOMAIN + '), an AI-powered meeting assistant operated by an Individual Entrepreneur (VÖEN, Azerbaijan), you agree to be bound by these Terms of Service.'] },
      { title: '2. Description of Service', paragraphs: ['ZANG provides audio recording, speech-to-text transcription, AI-generated summaries, and task extraction for meetings. The service is offered under a Free tier and paid monthly subscription plans (such as Freelance).'] },
      { title: '3. Payments & Merchant of Record', paragraphs: ['Our order process is conducted by our online reseller PayPro Global. PayPro Global is the Merchant of Record for all our orders. PayPro Global provides all customer service inquiries and handles returns. Subscriptions automatically renew monthly unless canceled prior to the renewal date.'] },
      { title: '4. User Responsibilities', paragraphs: ['You are solely responsible for obtaining all necessary consents from meeting participants before recording any conversation using ZANG. You agree not to use the service for any unlawful purposes.'] },
      { title: '5. Limitation of Liability', paragraphs: ['AI-generated transcripts and summaries may contain inaccuracies. ZANG is provided "as is" without warranties of any kind.'] },
      { title: '6. Contact', paragraphs: ['For support or legal inquiries, contact us at: ' + EMAIL + '.'] },
    ],
  },
  privacy: {
    title: 'Privacy Policy — ZANG',
    updated: 'Last updated: November 2026',
    sections: [
      { title: '1. Data We Collect', paragraphs: ['We collect your email address and account profile (via Google Sign-In or email registration), as well as audio recordings, transcripts, and meeting notes that you explicitly upload or record in ZANG.'] },
      { title: '2. How We Use Your Data', paragraphs: ['Your data is used solely to provide core ZANG features: storing your meetings, transcribing audio, and generating summaries and action items. We do not sell your personal data.'] },
      { title: '3. Third-Party Processors', paragraphs: ['To deliver the service, we use trusted infrastructure providers:'], items: ['Supabase (authentication, database, and encrypted file storage)', 'OpenAI (AI audio transcription and text summarization)', 'PayPro Global (payment processing and billing; we do not store your credit card details)'] },
      { title: '4. Data Retention & Deletion', paragraphs: ['You may delete your recordings, transcripts, or your entire account at any time by contacting ' + EMAIL + '.'] },
      { title: '5. Contact', paragraphs: ['Privacy questions: ' + EMAIL + '.'] },
    ],
  },
  refund: {
    title: 'Refund Policy — ZANG',
    updated: 'Last updated: November 2026',
    sections: [
      { title: '1. Subscription Cancellations', paragraphs: ['You can cancel your ZANG subscription at any time. After cancellation, you will retain access to paid features until the end of your current billing period.'] },
      { title: '2. Refunds', paragraphs: ['All purchases are processed by our Merchant of Record, PayPro Global. If you experience a technical issue that prevents you from using ZANG, or if you were charged in error, you may request a full refund within 14 days of the initial purchase.'] },
      { title: '3. How to Request a Refund', paragraphs: ['To request a refund, contact our support team at ' + EMAIL + ' with your order number, or reach out directly to PayPro Global customer support. Approved refunds are processed back to the original payment method within 5–10 business days.'] },
    ],
  },
};

export function LegalPage({ doc }: { doc: keyof typeof docs }) {
  const d = docs[doc];
  return (
    <div className="legal-page">
      <Link to="/" className="legal-back">← ZANG</Link>
      <h1>{d.title}</h1>
      <p className="legal-updated">{d.updated}</p>
      {d.sections.map((s) => (
        <section key={s.title}>
          <h2>{s.title}</h2>
          {s.paragraphs?.map((p) => <p key={p}>{p}</p>)}
          {s.items && <ul>{s.items.map((i) => <li key={i}>{i}</li>)}</ul>}
        </section>
      ))}
      <nav className="legal-links">
        <Link to="/terms">Terms</Link> · <Link to="/privacy">Privacy</Link> · <Link to="/refund">Refund</Link>
      </nav>
    </div>
  );
}
