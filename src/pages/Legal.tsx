import { billingCopy } from '../billing/catalog';
import { Link } from 'react-router-dom';
import { useI18n } from '../i18n/I18nProvider';
import { LanguageSwitcher } from '../components/LanguageSwitcher';

type Section = { title: string; paragraphs?: string[]; items?: string[] };
type Doc = { title: string; updated: string; sections: Section[] };

const EMAIL = 'zang.support@phoyenix.com';
const DOMAIN = 'zang.phoyenix.com';

const docs: Record<'terms' | 'privacy' | 'refund', Doc> = {
  terms: {
    title: 'Terms of Service — ZANG',
    updated: 'Original policy: November 2026 · payment transition draft: 16 December 2026',
    sections: [
      { title: '1. Acceptance of Terms', paragraphs: ['By accessing or using ZANG (' + DOMAIN + '), an AI-powered meeting assistant operated by an Individual Entrepreneur (VÖEN, Azerbaijan), you agree to be bound by these Terms of Service.'] },
      { title: '2. Description of Service', paragraphs: ['ZANG provides audio recording, speech-to-text transcription, AI-generated summaries, and task extraction for meetings. The service is offered under a Free tier and paid monthly subscription plans (such as Freelance).'] },
      { title: '3. Payments & Merchant of Record', paragraphs: ['New paid offers are not yet available. The proposed commercial model is GERCON GmbH as seller and Stripe as payment provider, pending signed agreement and review. The applicable terms and provider for any existing purchase remain those agreed at purchase.'] },
      { title: '4. User Responsibilities', paragraphs: ['You are solely responsible for obtaining all necessary consents from meeting participants before recording any conversation using ZANG. You agree not to use the service for any unlawful purposes.'] },
      { title: '5. Limitation of Liability', paragraphs: ['AI-generated transcripts and summaries may contain inaccuracies. ZANG is provided "as is" without warranties of any kind.'] },
      { title: '6. Contact', paragraphs: ['For support or legal inquiries, contact us at: ' + EMAIL + '.'] },
    ],
  },
  privacy: {
    title: 'Privacy Policy — ZANG',
    updated: 'Original policy: November 2026 · payment transition draft: 16 December 2026',
    sections: [
      { title: '1. Data We Collect', paragraphs: ['We collect your email address and account profile (via Google Sign-In or email registration), as well as audio recordings, transcripts, and meeting notes that you explicitly upload or record in ZANG.'] },
      { title: '2. How We Use Your Data', paragraphs: ['Your data is used solely to provide core ZANG features: storing your meetings, transcribing audio, and generating summaries and action items. We do not sell your personal data.'] },
      { title: '3. Third-Party Processors', paragraphs: ['To deliver the service, we use trusted infrastructure providers:'], items: ['Supabase (authentication, database, and encrypted file storage)', 'OpenAI (AI audio transcription and text summarization)', 'Proposed future payment processing: GERCON GmbH and Stripe; the new payment data flows and responsibilities are pending review.'] },
      { title: '4. Data Retention & Deletion', paragraphs: ['You may delete your recordings, transcripts, or your entire account at any time by contacting ' + EMAIL + '.'] },
      { title: '5. Contact', paragraphs: ['Privacy questions: ' + EMAIL + '.'] },
    ],
  },
  refund: {
    title: 'Refund Policy — ZANG',
    updated: 'Original policy: November 2026 · payment transition draft: 16 December 2026',
    sections: [
      { title: '1. Subscription Cancellations', paragraphs: ['You can cancel your ZANG subscription at any time. After cancellation, you will retain access to paid features until the end of your current billing period.'] },
      { title: '2. Refunds', paragraphs: ['New paid offers are not yet available. For an existing purchase, the applicable purchase terms and consumer rights remain unchanged, including any prior published refund commitments.'] },
      { title: '3. How to Request a Refund', paragraphs: ['For an existing purchase, contact ' + EMAIL + ' with your order reference or the provider identified on your receipt. The new GERCON/Stripe refund process is pending approval.'] },
    ],
  },
};

const deDocs: typeof docs = {
  "terms": {
    "title": "Nutzungsbedingungen – ZANG",
    "updated": "Ursprüngliche Fassung: November 2026 · Entwurf zum Zahlungswechsel: 16. Dezember 2026",
    "sections": [
      {
        "title": "1. Zustimmung zu den Bedingungen",
        "paragraphs": [
          "Mit dem Zugriff auf ZANG (zang.phoyenix.com), einen von einem Einzelunternehmer (VÖEN, Aserbaidschan) betriebenen KI-Besprechungsassistenten, oder dessen Nutzung stimmen Sie diesen Nutzungsbedingungen zu."
        ]
      },
      {
        "title": "2. Beschreibung des Dienstes",
        "paragraphs": [
          "ZANG bietet Audioaufnahmen, automatische Transkription, KI-Zusammenfassungen und die Ermittlung von Aufgaben aus Besprechungen. Es gibt einen kostenlosen Tarif und kostenpflichtige Monatsabonnements (z. B. Freelance)."
        ]
      },
      {
        "title": "3. Zahlungen und Verkäufer (Merchant of Record)",
        "paragraphs": [
          "Neue kostenpflichtige Angebote sind noch nicht verfügbar. Das geplante Modell sieht GERCON GmbH als Verkäuferin und Stripe als Zahlungsdienstleister vor; Vertrag und Prüfung stehen noch aus. Für frühere Käufe bleiben die beim Kauf vereinbarten Bedingungen und Anbieter maßgeblich."
        ]
      },
      {
        "title": "4. Pflichten der Nutzer",
        "paragraphs": [
          "Sie sind allein dafür verantwortlich, vor jeder Gesprächsaufzeichnung mit ZANG alle erforderlichen Einwilligungen der Teilnehmer einzuholen. Sie verpflichten sich, den Dienst nicht für rechtswidrige Zwecke zu nutzen."
        ]
      },
      {
        "title": "5. Haftungsbeschränkung",
        "paragraphs": [
          "KI-generierte Transkripte und Zusammenfassungen können Ungenauigkeiten enthalten. ZANG wird ohne jegliche Gewährleistung im bestehenden Zustand bereitgestellt."
        ]
      },
      {
        "title": "6. Kontakt",
        "paragraphs": [
          "Bei Support- oder Rechtsfragen wenden Sie sich an: zang.support@phoyenix.com."
        ]
      }
    ]
  },
  "privacy": {
    "title": "Datenschutzerklärung – ZANG",
    "updated": "Ursprüngliche Fassung: November 2026 · Entwurf zum Zahlungswechsel: 16. Dezember 2026",
    "sections": [
      {
        "title": "1. Erhobene Daten",
        "paragraphs": [
          "Wir erheben Ihre E-Mail-Adresse und Ihr Kontoprofil (über Google-Anmeldung oder E-Mail-Registrierung) sowie Audioaufnahmen, Transkripte und Besprechungsnotizen, die Sie ausdrücklich in ZANG hochladen oder aufzeichnen."
        ]
      },
      {
        "title": "2. Verwendung Ihrer Daten",
        "paragraphs": [
          "Ihre Daten dienen ausschließlich den Kernfunktionen von ZANG: Speicherung von Besprechungen, Audiotranskription und Erstellung von Zusammenfassungen und Aufgaben. Wir verkaufen Ihre personenbezogenen Daten nicht."
        ]
      },
      {
        "title": "3. Externe Dienstleister",
        "paragraphs": [
          "Zur Bereitstellung des Dienstes nutzen wir folgende Infrastrukturanbieter:"
        ],
        "items": [
          "Supabase (Authentifizierung, Datenbank und verschlüsselte Dateispeicherung)",
          "OpenAI (KI-Audiotranskription und Textzusammenfassung)",
          "Geplante künftige Zahlungsabwicklung: GERCON GmbH und Stripe; Datenflüsse und Verantwortlichkeiten werden noch geprüft."
        ]
      },
      {
        "title": "4. Aufbewahrung und Löschung",
        "paragraphs": [
          "Sie können Ihre Aufnahmen, Transkripte oder Ihr gesamtes Konto jederzeit löschen lassen, indem Sie sich an zang.support@phoyenix.com wenden."
        ]
      },
      {
        "title": "5. Kontakt",
        "paragraphs": [
          "Datenschutzfragen: zang.support@phoyenix.com."
        ]
      }
    ]
  },
  "refund": {
    "title": "Erstattungsrichtlinie – ZANG",
    "updated": "Ursprüngliche Fassung: November 2026 · Entwurf zum Zahlungswechsel: 16. Dezember 2026",
    "sections": [
      {
        "title": "1. Kündigung von Abonnements",
        "paragraphs": [
          "Sie können Ihr ZANG-Abonnement jederzeit kündigen. Nach der Kündigung bleiben die kostenpflichtigen Funktionen bis zum Ende des laufenden Abrechnungszeitraums verfügbar."
        ]
      },
      {
        "title": "2. Erstattungen",
        "paragraphs": [
          "Neue kostenpflichtige Angebote sind noch nicht verfügbar. Für frühere Käufe gelten weiterhin die vereinbarten Bedingungen, frühere veröffentlichte Erstattungszusagen und gesetzliche Verbraucherrechte."
        ]
      },
      {
        "title": "3. Antrag auf Erstattung",
        "paragraphs": [
          "Wenden Sie sich mit Ihrer Bestellnummer an zang.support@phoyenix.com oder an den Anbieter auf Ihrem Kaufbeleg. Der neue GERCON-/Stripe-Erstattungsprozess ist noch nicht freigegeben."
        ]
      }
    ]
  }
};

export function LegalPage({ doc }: { doc: keyof typeof docs }) {
  const { locale } = useI18n();
  const d = (locale === 'de' ? deDocs : docs)[doc];
  return (
    <div className="legal-page">
      <Link to="/" className="legal-back">← ZANG</Link>
      <LanguageSwitcher />
      <h1>{d.title}</h1>
      <p className="legal-updated">{d.updated}</p>
      <p role="status">{billingCopy[locale].legal}</p>
      {d.sections.map((s) => (
        <section key={s.title}>
          <h2>{s.title}</h2>
          {s.paragraphs?.map((p) => <p key={p}>{p}</p>)}
          {s.items && <ul>{s.items.map((i) => <li key={i}>{i}</li>)}</ul>}
        </section>
      ))}
      <nav className="legal-links">
        <Link to="/terms">{locale === 'de' ? 'Nutzungsbedingungen' : 'Terms'}</Link> · <Link to="/privacy">{locale === 'de' ? 'Datenschutz' : 'Privacy'}</Link> · <Link to="/refund">{locale === 'de' ? 'Erstattung' : 'Refund'}</Link>
      </nav>
    </div>
  );
}
