import { Link, useNavigate } from 'react-router-dom';
import { useI18n } from '../i18n/I18nProvider';
import { LanguageSwitcher } from '../components/LanguageSwitcher';

const copy = {
  ru: {
    badge: 'AI-ассистент встреч · Баку · 2026',
    title: 'Встреча закончилась — протокол уже готов',
    sub: 'ZANG записывает созвон, делает расшифровку, краткое резюме и список задач с дедлайнами. Без ручных заметок.',
    cta: 'Начать бесплатно',
    login: 'Войти',
    f1t: 'Авто-протокол',
    f1d: 'Сразу после встречи — выжимка, кто что сказал.',
    f2t: 'Задачи сами',
    f2d: 'AI находит обещания и сроки, создаёт чек-лист.',
    f3t: 'Ваши данные',
    f3d: 'Записи не идут в обучение публичных моделей.',
    how: 'Как это работает',
    s1: 'Запишите встречу',
    s1d: 'Диктофон в приложении или загрузка аудио.',
    s2: 'AI обрабатывает',
    s2d: 'Whisper + GPT на защищённом сервере.',
    s3: 'Получите результат',
    s3d: 'Протокол, задачи, экспорт в Notion / Trello.',
    price: 'Тарифы',
    free: 'Старт',
    freeP: '0 ₼',
    freeD: 'Попробовать · базовые протоколы',
    pro: 'Фриланс',
    proP: '19 ₼ / мес',
    proD: 'До 10 часов записи · авто-задачи · экспорт',
    team: 'Команда',
    teamP: '39 ₼ / место',
    teamD: 'Для агентств и небольших команд',
    foot: 'ZANG · AI Meeting Assistant · AZ · EN · TR · RU',
  },
  az: {
    badge: 'AI görüş köməkçisi · Bakı · 2026',
    title: 'Görüş bitdi — protokol artıq hazırdır',
    sub: 'ZANG zəngi yazır, transkript, qısa xülasə və tapşırıq siyahısı hazırlayır.',
    cta: 'Pulsuz başla',
    login: 'Daxil ol',
    f1t: 'Avto-protokol',
    f1d: 'Görüşdən dərhal sonra xülasə.',
    f2t: 'Tapşırıqlar',
    f2d: 'AI vədləri və tarixləri tapır.',
    f3t: 'Məlumatlarınız',
    f3d: 'Yazılar ictimai modellərə öyrədilmir.',
    how: 'Necə işləyir',
    s1: 'Görüşü yazın',
    s1d: 'Diktofon və ya audio yükləmə.',
    s2: 'AI emal edir',
    s2d: 'Təhlükəsiz serverdə Whisper + GPT.',
    s3: 'Nəticəni alın',
    s3d: 'Protokol, tapşırıqlar, ixrac.',
    price: 'Tariflər',
    free: 'Start',
    freeP: '0 ₼',
    freeD: 'Sınaq · əsas protokollar',
    pro: 'Frilans',
    proP: '19 ₼ / ay',
    proD: '10 saata qədər yazı · avto-tapşırıq',
    team: 'Komanda',
    teamP: '39 ₼ / yer',
    teamD: 'Agentliklər və kiçik komandalar',
    foot: 'ZANG · AI Meeting Assistant · AZ · EN · TR · RU',
  },
  en: {
    badge: 'AI meeting assistant · Baku · 2026',
    title: 'Meeting ends — minutes are ready',
    sub: 'ZANG records the call, transcribes, summarizes, and extracts action items with deadlines.',
    cta: 'Start free',
    login: 'Sign in',
    f1t: 'Auto minutes',
    f1d: 'Summary right after the meeting.',
    f2t: 'Tasks extracted',
    f2d: 'AI finds commitments and due dates.',
    f3t: 'Your data',
    f3d: 'Recordings are not used to train public models.',
    how: 'How it works',
    s1: 'Record',
    s1d: 'In-app mic or upload audio.',
    s2: 'AI processes',
    s2d: 'Whisper + GPT on a secure server.',
    s3: 'Get results',
    s3d: 'Minutes, tasks, export to Notion / Trello.',
    price: 'Pricing',
    free: 'Starter',
    freeP: '0 ₼',
    freeD: 'Try · basic minutes',
    pro: 'Freelance',
    proP: '19 ₼ / mo',
    proD: 'Up to 10h recording · auto tasks',
    team: 'Team',
    teamP: '39 ₼ / seat',
    teamD: 'Agencies and small teams',
    foot: 'ZANG · AI Meeting Assistant · AZ · EN · TR · RU',
  },
  tr: {
    badge: 'AI toplantı asistanı · Bakü · 2026',
    title: 'Toplantı bitti — tutanak hazır',
    sub: 'ZANG kaydı alır, metne çevirir, özet ve görev listesi çıkarır.',
    cta: 'Ücretsiz başla',
    login: 'Giriş yap',
    f1t: 'Otomatik tutanak',
    f1d: 'Toplantıdan hemen sonra özet.',
    f2t: 'Görevler',
    f2d: 'AI taahhütleri ve tarihleri bulur.',
    f3t: 'Verileriniz',
    f3d: 'Kayıtlar herkese açık modellere öğretilmez.',
    how: 'Nasıl çalışır',
    s1: 'Kaydedin',
    s1d: 'Uygulama mikrofonu veya ses yükleme.',
    s2: 'AI işler',
    s2d: 'Güvenli sunucuda Whisper + GPT.',
    s3: 'Sonuç',
    s3d: 'Tutanak, görevler, dışa aktarma.',
    price: 'Fiyatlar',
    free: 'Başlangıç',
    freeP: '0 ₼',
    freeD: 'Deneyin · temel tutanak',
    pro: 'Freelance',
    proP: '19 ₼ / ay',
    proD: '10 saate kadar kayıt · otomatik görev',
    team: 'Ekip',
    teamP: '39 ₼ / koltuk',
    teamD: 'Ajanslar ve küçük ekipler',
    foot: 'ZANG · AI Meeting Assistant · AZ · EN · TR · RU',
  },
} as const;

type Lang = keyof typeof copy;

const footerLabels = {
  ru: { terms: 'Условия', privacy: 'Конфиденциальность', refund: 'Возврат', contact: 'Контакты' },
  az: { terms: 'Şərtlər', privacy: 'Məxfilik', refund: 'Geri qaytarma', contact: 'Əlaqə' },
  en: { terms: 'Terms', privacy: 'Privacy', refund: 'Refund', contact: 'Contact' },
  tr: { terms: 'Şartlar', privacy: 'Gizlilik', refund: 'İade', contact: 'İletişim' },
} as const;

export function LandingPage() {
  const navigate = useNavigate();
  const { locale } = useI18n();
  const lang = (['ru', 'az', 'en', 'tr'].includes(locale) ? locale : 'ru') as Lang;
  const c = copy[lang];

  return (
    <div className="landing">
      <header className="landing-header">
        <div className="landing-brand">
          <span className="landing-logo">Z</span>
          <strong>ZANG</strong>
        </div>
        <LanguageSwitcher />
      </header>

      <section className="landing-hero">
        <p className="landing-badge">{c.badge}</p>
        <h1>{c.title}</h1>
        <p className="landing-sub">{c.sub}</p>
        <div className="landing-cta-row">
          <button className="btn btn-primary" onClick={() => navigate('/auth?mode=register')}>{c.cta}</button>
          <button className="btn btn-secondary" onClick={() => navigate('/auth')}>{c.login}</button>
        </div>
      </section>

      <section className="landing-grid">
        <article className="landing-card"><h3>{c.f1t}</h3><p>{c.f1d}</p></article>
        <article className="landing-card"><h3>{c.f2t}</h3><p>{c.f2d}</p></article>
        <article className="landing-card"><h3>{c.f3t}</h3><p>{c.f3d}</p></article>
      </section>

      <section className="landing-section">
        <h2>{c.how}</h2>
        <ol className="landing-steps">
          <li><strong>{c.s1}</strong><span>{c.s1d}</span></li>
          <li><strong>{c.s2}</strong><span>{c.s2d}</span></li>
          <li><strong>{c.s3}</strong><span>{c.s3d}</span></li>
        </ol>
      </section>

      <section className="landing-section">
        <h2>{c.price}</h2>
        <div className="landing-prices">
          <div className="price-card"><h3>{c.free}</h3><p className="price">{c.freeP}</p><p>{c.freeD}</p></div>
          <div className="price-card featured"><h3>{c.pro}</h3><p className="price">{c.proP}</p><p>{c.proD}</p></div>
          <div className="price-card"><h3>{c.team}</h3><p className="price">{c.teamP}</p><p>{c.teamD}</p></div>
        </div>
      </section>

      <footer className="landing-footer">
        <nav className="landing-footer-links">
          <Link to="/terms">{footerLabels[lang].terms}</Link>
          <Link to="/privacy">{footerLabels[lang].privacy}</Link>
          <Link to="/refund">{footerLabels[lang].refund}</Link>
          <a href="mailto:zamanovarasha@gmail.com">{footerLabels[lang].contact}: zamanovarasha@gmail.com</a>
        </nav>
        <div>{c.foot}</div>
      </footer>
    </div>
  );
}
