import type { Locale } from './types';

export type Messages = typeof ru;

const ru = {
  appName: 'ZANG',
  loading: 'Загрузка…',
  offlineBanner: 'Нет сети · Показаны сохранённые встречи',
  nav: { meetings: 'Встречи', record: 'Запись', more: 'Ещё' },
  auth: {
    loginTitle: 'Войдите в аккаунт', registerTitle: 'Создайте аккаунт', name: 'Имя', email: 'Email', password: 'Пароль',
    login: 'Войти', register: 'Зарегистрироваться', noAccount: 'Нет аккаунта? Зарегистрироваться', hasAccount: 'Уже есть аккаунт? Войти',
    error: 'Ошибка авторизации', needAuth: 'Пользователь не авторизован',
  },
  onboarding: {
    skip: 'Пропустить', next: 'Далее', start: 'Начать',
    s1Title: 'Записывайте встречи', s1Text: 'Диктофон или онлайн-созвон — ZANG сохраняет звук и готовит протокол.',
    s2Title: 'Получайте задачи сразу', s2Text: 'ИИ сам находит договорённости, ответственных и дедлайны.',
    s3Title: 'Ваши данные защищены', s3Text: 'Записи не используются для обучения публичных моделей.',
  },
  meetings: {
    title: 'Встречи', processing: 'В обработке', ready: 'Готовые протоколы', emptyTitle: 'Пока нет готовых встреч',
    emptyHint: 'Запишите первую встречу на вкладке «Запись»', badgeProcessing: 'Обработка…', badgeReady: 'Готово',
    today: 'Сегодня', tasksCount: '{open} задач · {done} выполнено', newMeeting: 'Новая встреча',
  },
  meeting: {
    back: 'Назад', notFound: 'Встреча не найдена', protocol: 'Протокол', tasks: 'Задачи', noTasks: 'Задач нет',
    transcript: 'Расшифровка', processingTitle: 'ИИ обрабатывает запись…', processingHint: 'Обычно 1–2 минуты.',
    exportTitle: 'Экспорт задач', exportNotion: 'Экспорт в Notion', exportTrello: 'Экспорт в Trello',
    exporting: 'Экспорт…', noExportTasks: 'Нет задач для экспорта',
  },
  record: {
    title: 'Новая запись', hint: 'Нажмите кнопку, чтобы начать запись', processing: 'Загрузка и обработка…', done: 'Готово!',
    error: 'Ошибка обработки', pause: 'Пауза', recording: 'Идёт запись…', startAria: 'Начать запись',
    stopAria: 'Остановить запись', micDenied: 'Нет доступа к микрофону.',
    limitReached: 'Вы достигли месячного лимита ИИ-обработки.', quotaResets: 'Лимит обновится:',
    durationUnavailable: 'Не удалось определить длительность аудио. Обработка не началась; попробуйте записать встречу ещё раз.',
  },
  settings: {
    title: 'Настройки', account: 'Аккаунт', userFallback: 'Пользователь', language: 'Язык', theme: 'Тема',
    light: 'Светлая', dark: 'Тёмная', system: 'Системная', plan: 'Тариф', planFreelance: 'Фриланс',
    planPrice: '19 ₼ / месяц', planTeam: 'Команда', planTeamPrice: '59 ₼ / месяц', planActive: 'Активен',
    planDesc: 'До 10 часов записи · Авто-протоколы · Экспорт', changePlan: 'Сменить тариф', payment: 'Оплата',
    paymentHint: 'Оплата подключается отдельно.', privacy: 'Конфиденциальность', nda: 'NDA и обработка данных',
    ndaHint: 'Мы не обучаем модели на ваших записях', logout: 'Выйти', version: 'ZANG · v1.0.0 · 2026',
  },
  notify: { protocolReadyTitle: 'ZANG', protocolReadyBody: 'Ваш протокол встречи готов!' },
  errors: {
    generic: 'Что-то пошло не так.', network: 'Нет соединения с сетью.', auth: 'Не удалось войти.',
    upload: 'Не удалось загрузить запись.', process: 'Не удалось обработать встречу.', export: 'Не удалось экспортировать.',
    missingConfig: 'Сервис ещё не настроен.',
  },
  empty: { meetings: 'Список встреч пуст', tasks: 'Задач пока нет', transcript: 'Расшифровка появится после обработки' },
};

const az: Messages = {
  ...ru,
  appName: 'ZANG',
  loading: 'Yüklənir…',
  offlineBanner: 'Şəbəkə yoxdur · Saxlanmış görüşlər göstərilir',
  nav: { meetings: 'Görüşlər', record: 'Yazı', more: 'Daha' },
  auth: {
    ...ru.auth,
    loginTitle: 'Hesaba daxil olun', registerTitle: 'Hesab yaradın', name: 'Ad', password: 'Şifrə',
    login: 'Daxil ol', register: 'Qeydiyyat', noAccount: 'Hesabınız yoxdur? Qeydiyyatdan keçin',
    hasAccount: 'Artıq hesabınız var? Daxil olun', error: 'Giriş xətası', needAuth: 'İstifadəçi daxil olmayıb',
  },
  onboarding: {
    skip: 'Keç', next: 'Növbəti', start: 'Başla',
    s1Title: 'Görüşləri qeydə alın', s1Text: 'Diktofon və ya onlayn zəng — ZANG səsi saxlayır və protokol hazırlayır.',
    s2Title: 'Tapşırıqları dərhal alın', s2Text: 'Süni intellekt özü razılaşmaları, məsul şəxsləri və son tarixləri tapır.',
    s3Title: 'Məlumatlarınız qorunur', s3Text: 'Qeydlər ictimai modellərin öyrədilməsi üçün istifadə olunmur.',
  },
  meetings: {
    ...ru.meetings, title: 'Görüşlər', processing: 'Emal olunur', ready: 'Hazır protokollar',
    emptyTitle: 'Hələ hazır görüş yoxdur', emptyHint: 'İlk görüşü «Yazı» bölməsində qeyd edin',
    badgeProcessing: 'Emal…', badgeReady: 'Hazır', today: 'Bu gün', tasksCount: '{open} tapşırıq · {done} tamamlanıb',
  },
  record: {
    ...ru.record, title: 'Yeni yazı', hint: 'Yazıya başlamaq üçün düyməyə basın', recording: 'Yazılır…',
    startAria: 'Yazıya başla', stopAria: 'Yazını dayandır', micDenied: 'Mikrofona giriş yoxdur.',
    limitReached: 'Aylıq süni intellekt emalı limitinizə çatmısınız.', quotaResets: 'Limit yenilənəcək:',
    durationUnavailable: 'Audionun müddətini müəyyən etmək olmadı. Emal başlamadı; görüşü yenidən yazın.',
  },
  settings: {
    ...ru.settings, title: 'Parametrlər', language: 'Dil', theme: 'Mövzu', light: 'İşıqlı', dark: 'Qaranlıq',
    system: 'Sistem', plan: 'Tarif', logout: 'Çıxış', version: 'ZANG · v1.0.0 · 2026',
  },
  notify: { protocolReadyTitle: 'ZANG', protocolReadyBody: 'Görüş protokolunuz hazırdır!' },
};

const en: Messages = {
  ...ru,
  appName: 'ZANG',
  loading: 'Loading…',
  offlineBanner: 'Offline · Showing saved meetings',
  nav: { meetings: 'Meetings', record: 'Record', more: 'More' },
  auth: {
    ...ru.auth,
    loginTitle: 'Sign in to your account', registerTitle: 'Create an account', name: 'Name', password: 'Password',
    login: 'Sign in', register: 'Sign up', noAccount: 'No account? Sign up', hasAccount: 'Already have an account? Sign in',
    error: 'Authentication error', needAuth: 'User is not signed in',
  },
  onboarding: {
    skip: 'Skip', next: 'Next', start: 'Start',
    s1Title: 'Record your meetings', s1Text: 'Voice memo or online call — ZANG saves the audio and prepares minutes.',
    s2Title: 'Get tasks instantly', s2Text: 'AI automatically finds agreements, owners, and deadlines.',
    s3Title: 'Your data is protected', s3Text: 'Recordings are not used to train public models.',
  },
  meetings: {
    ...ru.meetings, title: 'Meetings', processing: 'Processing', ready: 'Ready minutes',
    emptyTitle: 'No meetings yet', emptyHint: 'Record your first meeting in the Record tab',
    badgeProcessing: 'Processing…', badgeReady: 'Ready', today: 'Today', tasksCount: '{open} tasks · {done} done',
  },
  record: {
    ...ru.record, title: 'New recording', hint: 'Tap the button to record', recording: 'Recording…',
    startAria: 'Start recording', stopAria: 'Stop recording', micDenied: 'No microphone access.',
    limitReached: 'You reached your monthly AI-processing limit.', quotaResets: 'Quota resets:',
    durationUnavailable: 'Could not verify the audio duration. Processing did not start; please record the meeting again.',
  },
  settings: {
    ...ru.settings, title: 'Settings', language: 'Language', theme: 'Theme', light: 'Light', dark: 'Dark',
    system: 'System', plan: 'Plan', logout: 'Log out', version: 'ZANG · v1.0.0 · 2026',
  },
  meeting: {
    ...ru.meeting, back: 'Back', protocol: 'Minutes', tasks: 'Tasks', transcript: 'Transcript',
    processingTitle: 'AI is processing the recording…', exportNotion: 'Export to Notion', exportTrello: 'Export to Trello',
  },
  notify: { protocolReadyTitle: 'ZANG', protocolReadyBody: 'Your meeting minutes are ready!' },
};

const tr: Messages = {
  ...ru,
  appName: 'ZANG',
  loading: 'Yükleniyor…',
  offlineBanner: 'Çevrimdışı · Kayıtlı toplantılar gösteriliyor',
  nav: { meetings: 'Toplantılar', record: 'Kayıt', more: 'Diğer' },
  auth: {
    ...ru.auth,
    loginTitle: 'Hesabınıza giriş yapın', registerTitle: 'Hesap oluşturun', name: 'Ad', password: 'Şifre',
    login: 'Giriş yap', register: 'Kayıt ol', noAccount: 'Hesabınız yok mu? Kayıt olun',
    hasAccount: 'Zaten hesabınız var mı? Giriş yapın', error: 'Kimlik doğrulama hatası',
  },
  onboarding: {
    skip: 'Geç', next: 'İleri', start: 'Başla',
    s1Title: 'Toplantılarınızı kaydedin', s1Text: 'Ses kaydı veya çevrimiçi görüşme — ZANG sesi saklar ve tutanak hazırlar.',
    s2Title: 'Görevleri anında alın', s2Text: 'Yapay zeka anlaşmaları, sorumluları ve son tarihleri kendisi bulur.',
    s3Title: 'Verileriniz korunuyor', s3Text: 'Kayıtlar genel modellerin eğitimi için kullanılmıyor.',
  },
  meetings: {
    ...ru.meetings, title: 'Toplantılar', processing: 'İşleniyor', ready: 'Hazır tutanaklar',
    emptyTitle: 'Henüz hazır toplantı yok', badgeProcessing: 'İşleniyor…', badgeReady: 'Hazır', today: 'Bugün',
  },
  record: {
    ...ru.record, title: 'Yeni kayıt', recording: 'Kayıt yapılıyor…', startAria: 'Kaydı başlat', stopAria: 'Kaydı durdur',
    limitReached: 'Aylık yapay zeka işleme sınırınıza ulaştınız.', quotaResets: 'Kota sıfırlanır:',
    durationUnavailable: 'Ses süresi doğrulanamadı. İşlem başlamadı; lütfen toplantıyı yeniden kaydedin.',
  },
  settings: {
    ...ru.settings, title: 'Ayarlar', language: 'Dil', theme: 'Tema', light: 'Açık', dark: 'Koyu', logout: 'Çıkış',
    version: 'ZANG · v1.0.0 · 2026',
  },
  notify: { protocolReadyTitle: 'ZANG', protocolReadyBody: 'Toplantı tutanağınız hazır!' },
};

const de: Messages = {
  "appName": "ZANG",
  "loading": "Wird geladen…",
  "offlineBanner": "Offline · Gespeicherte Besprechungen werden angezeigt",
  "nav": {
    "meetings": "Besprechungen",
    "record": "Aufnahme",
    "more": "Mehr"
  },
  "auth": {
    "loginTitle": "Melden Sie sich an",
    "registerTitle": "Erstellen Sie ein Konto",
    "name": "Name",
    "email": "E-Mail",
    "password": "Passwort",
    "login": "Anmelden",
    "register": "Registrieren",
    "noAccount": "Noch kein Konto? Registrieren",
    "hasAccount": "Bereits ein Konto? Anmelden",
    "error": "Anmeldung fehlgeschlagen",
    "needAuth": "Sie sind nicht angemeldet"
  },
  "onboarding": {
    "skip": "Überspringen",
    "next": "Weiter",
    "start": "Loslegen",
    "s1Title": "Besprechungen aufzeichnen",
    "s1Text": "Sprachaufnahme oder Online-Gespräch: ZANG speichert den Ton und erstellt ein Protokoll.",
    "s2Title": "Aufgaben sofort erhalten",
    "s2Text": "Die KI erkennt Vereinbarungen, Zuständigkeiten und Fristen automatisch.",
    "s3Title": "Ihre Daten sind geschützt",
    "s3Text": "Aufnahmen werden nicht zum Training öffentlicher Modelle verwendet."
  },
  "meetings": {
    "title": "Besprechungen",
    "processing": "In Bearbeitung",
    "ready": "Fertige Protokolle",
    "emptyTitle": "Noch keine fertigen Besprechungen",
    "emptyHint": "Zeichnen Sie Ihre erste Besprechung unter „Aufnahme“ auf.",
    "badgeProcessing": "In Bearbeitung…",
    "badgeReady": "Fertig",
    "today": "Heute",
    "tasksCount": "{open} Aufgaben · {done} erledigt",
    "newMeeting": "Neue Besprechung"
  },
  "meeting": {
    "back": "Zurück",
    "notFound": "Besprechung nicht gefunden",
    "protocol": "Protokoll",
    "tasks": "Aufgaben",
    "noTasks": "Keine Aufgaben",
    "transcript": "Transkript",
    "processingTitle": "Die KI verarbeitet die Aufnahme…",
    "processingHint": "Normalerweise 1–2 Minuten.",
    "exportTitle": "Aufgaben exportieren",
    "exportNotion": "Nach Notion exportieren",
    "exportTrello": "Nach Trello exportieren",
    "exporting": "Export läuft…",
    "noExportTasks": "Keine Aufgaben zum Exportieren"
  },
  "record": {
    "title": "Neue Aufnahme",
    "hint": "Tippen Sie auf die Schaltfläche, um die Aufnahme zu starten.",
    "processing": "Wird hochgeladen und verarbeitet…",
    "done": "Fertig!",
    "error": "Verarbeitung fehlgeschlagen",
    "pause": "Pause",
    "recording": "Aufnahme läuft…",
    "startAria": "Aufnahme starten",
    "stopAria": "Aufnahme beenden",
    "micDenied": "Kein Zugriff auf das Mikrofon.",
    "limitReached": "Sie haben Ihr monatliches KI-Verarbeitungslimit erreicht.",
    "quotaResets": "Das Kontingent wird zurückgesetzt am:",
    "durationUnavailable": "Die Audiodauer konnte nicht ermittelt werden. Die Verarbeitung wurde nicht gestartet. Bitte zeichnen Sie die Besprechung erneut auf."
  },
  "settings": {
    "title": "Einstellungen",
    "account": "Konto",
    "userFallback": "Benutzer",
    "language": "Sprache",
    "theme": "Erscheinungsbild",
    "light": "Hell",
    "dark": "Dunkel",
    "system": "System",
    "plan": "Tarif",
    "planFreelance": "Freelance",
    "planPrice": "19 AZN / Monat",
    "planTeam": "Team",
    "planTeamPrice": "59 AZN / Monat",
    "planActive": "Aktiv",
    "planDesc": "Bis zu 10 Stunden Aufnahme · automatische Protokolle · Export",
    "changePlan": "Tarif wechseln",
    "payment": "Zahlung",
    "paymentHint": "Die Zahlungsfunktion wird separat eingerichtet.",
    "privacy": "Datenschutz",
    "nda": "Vertraulichkeit und Datenverarbeitung",
    "ndaHint": "Wir trainieren keine Modelle mit Ihren Aufnahmen.",
    "logout": "Abmelden",
    "version": "ZANG · v1.0.0 · 2026"
  },
  "notify": {
    "protocolReadyTitle": "ZANG",
    "protocolReadyBody": "Ihr Besprechungsprotokoll ist fertig!"
  },
  "errors": {
    "generic": "Ein Fehler ist aufgetreten.",
    "network": "Keine Netzwerkverbindung.",
    "auth": "Anmeldung fehlgeschlagen.",
    "upload": "Die Aufnahme konnte nicht hochgeladen werden.",
    "process": "Die Besprechung konnte nicht verarbeitet werden.",
    "export": "Export fehlgeschlagen.",
    "missingConfig": "Der Dienst ist noch nicht eingerichtet."
  },
  "empty": {
    "meetings": "Keine Besprechungen vorhanden",
    "tasks": "Noch keine Aufgaben",
    "transcript": "Das Transkript erscheint nach der Verarbeitung"
  }
};

export const DICTS: Record<Locale, Messages> = { az, en, tr, ru, de };

