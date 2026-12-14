import { useEffect, useState } from 'react';
import { useI18n } from '../i18n/I18nProvider';
import { prepareMeetingAudioDownload } from '../services/meetingExport';

const copy = {
  az: { prepare: 'Audio faylını hazırla', save: 'Audio faylını endir', failed: 'Audio faylı hazırlana bilmədi.' },
  en: { prepare: 'Prepare audio file', save: 'Download audio', failed: 'Could not prepare the audio file.' },
  tr: { prepare: 'Ses dosyasını hazırla', save: 'Ses dosyasını indir', failed: 'Ses dosyası hazırlanamadı.' },
  ru: { prepare: 'Подготовить аудиофайл', save: 'Скачать аудио', failed: 'Не удалось подготовить аудиофайл.' },
  de: { prepare: 'Audiodatei vorbereiten', save: 'Audio herunterladen', failed: 'Die Audiodatei konnte nicht vorbereitet werden.' },
};

export function MeetingAudioDownload({ meetingId, ownerId, isOnline }: {
  meetingId: string;
  ownerId: string;
  isOnline: boolean;
}) {
  const { locale, t } = useI18n();
  const labels = copy[locale];
  const [url, setUrl] = useState<string>();
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    if (!url) return;
    // Remove the link before the server-side signature expires.
    const timeout = window.setTimeout(() => setUrl(undefined), 90_000);
    return () => window.clearTimeout(timeout);
  }, [url]);

  async function prepare() {
    setBusy(true);
    setFailed(false);
    try {
      setUrl(await prepareMeetingAudioDownload(meetingId, ownerId));
    } catch {
      setFailed(true);
    } finally {
      setBusy(false);
    }
  }

  return <div style={{ marginBlock: 12 }}>
    {url && isOnline
      ? <a className="btn btn-secondary" href={url} style={{ display: 'inline-block' }}>{labels.save}</a>
      : <button type="button" className="btn btn-secondary" disabled={busy || !isOnline} onClick={() => void prepare()}>
          {busy ? t.loading : labels.prepare}
        </button>}
    {failed && <p role="alert">{labels.failed}</p>}
  </div>;
}
