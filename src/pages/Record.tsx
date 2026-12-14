import { useState, useRef, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { Mic, Square, Pause, Play } from 'lucide-react';
import { processRecording, UsageLimitError } from '../services/ai';
import { hapticLight, hapticMedium, hapticHeavy, hapticSuccess, hapticError } from '../services/haptics';
import { useI18n } from '../i18n/I18nProvider';
import { recordingDownloadName } from '../lib/recordingDraft';

const fileUploadCopy = {
  az: { choose: 'Audio faylı seç', hint: 'ZANG-ı Chrome və ya Safari-də birbaşa açın və mikrofona icazə verin. Hazır audio faylı da seçə bilərsiniz.', invalid: '25 MB-dək dəstəklənən audio faylı seçin.' },
  en: { choose: 'Choose an audio file', hint: 'Open ZANG directly in Chrome or Safari and allow microphone access. You can also choose an existing audio file.', invalid: 'Choose a supported audio file of up to 25 MB.' },
  tr: { choose: 'Ses dosyası seç', hint: 'ZANG’ı doğrudan Chrome veya Safari’de açıp mikrofona izin verin. Mevcut bir ses dosyası da seçebilirsiniz.', invalid: '25 MB’a kadar desteklenen bir ses dosyası seçin.' },
  ru: { choose: 'Выбрать аудиофайл', hint: 'Откройте ZANG напрямую в Chrome или Safari и разрешите доступ к микрофону. Можно также выбрать готовый аудиофайл.', invalid: 'Выберите аудиофайл поддерживаемого формата до 25 МБ.' },
  de: { choose: 'Audiodatei auswählen', hint: 'Öffnen Sie ZANG direkt in Chrome oder Safari und erlauben Sie den Mikrofonzugriff. Sie können auch eine Audiodatei auswählen.', invalid: 'Wählen Sie eine unterstützte Audiodatei bis 25 MB.' },
};

const uploadMimeTypes: Record<string, string> = {
  m4a: 'audio/mp4', mp4: 'audio/mp4', mp3: 'audio/mpeg', wav: 'audio/wav',
  webm: 'audio/webm', ogg: 'audio/ogg', aac: 'audio/aac',
};


// Pick a supported recording format, including iOS Safari.
function getSupportedMimeType(): string {
  if (typeof MediaRecorder.isTypeSupported !== 'function') return '';
  const types = [
    'audio/webm;codecs=opus',
    'audio/webm',
    'audio/mp4',
    'audio/aac',
    'audio/ogg',
  ];
  for (const type of types) {
    if (MediaRecorder.isTypeSupported(type)) return type;
  }
  return '';
}

type RecordPageProps = { ownerId?: string; onProcessed?: () => Promise<void> };

export function RecordPage({ ownerId, onProcessed }: RecordPageProps = {}) {
  const navigate = useNavigate();
  const { t, locale } = useI18n();
  const uploadCopy = fileUploadCopy[locale];
  const [isRecording, setIsRecording] = useState(false);
  const [isPaused, setIsPaused] = useState(false);
  const [seconds, setSeconds] = useState(0);
  const [processing, setProcessing] = useState(false);
  const [starting, setStarting] = useState(false);
  const [recordingBlob, setRecordingBlob] = useState<Blob | null>(null);
  const [audioUrl, setAudioUrl] = useState('');
  const [recordConsent, setRecordConsent] = useState(false);
  const [aiConsent, setAiConsent] = useState(false);
  const attemptedRef = useRef(false);
  const [attempted, setAttempted] = useState(false);
  const [invalidUpload, setInvalidUpload] = useState(false);
  const [statusText, setStatusText] = useState<keyof typeof t.record | ''>('');
  const [limitReached, setLimitReached] = useState(false);
  const [quotaResetAt, setQuotaResetAt] = useState<string | null>(null);
  const filePicker = useRef<HTMLInputElement>(null);
  const [microphoneStartupFailed, setMicrophoneStartupFailed] = useState(false);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const timerRef = useRef<number | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const busyRef = useRef(false);
  const mountedRef = useRef(false);

  // Timer cleanup must not stop the microphone when recording or pause changes.
  useEffect(() => {
    if (isRecording && !isPaused) {
      timerRef.current = window.setInterval(() => setSeconds((s) => s + 1), 1000);
    }
    return () => {
      if (timerRef.current !== null) {
        window.clearInterval(timerRef.current);
        timerRef.current = null;
      }
    };
  }, [isRecording, isPaused]);

  // Release the microphone when the page is unmounted.
  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      const recorder = mediaRecorderRef.current;
      if (recorder) {
        recorder.onstop = null;
        recorder.ondataavailable = null;
        recorder.onerror = null;
        if (recorder.state !== 'inactive') { try { recorder.stop(); } catch { /* still release tracks */ } }
      }
      mediaRecorderRef.current = null;
      chunksRef.current = [];
      streamRef.current?.getTracks().forEach((tr) => tr.stop());
      streamRef.current = null;
    };
  }, []);

  // The original recording stays in this page's memory until explicitly sent.
  useEffect(() => {
    if (!recordingBlob) { setAudioUrl(''); return; }
    const url = URL.createObjectURL(recordingBlob);
    setAudioUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [recordingBlob]);

  useEffect(() => {
    if (!starting && !isRecording && !recordingBlob && !processing) return;
    const warn = (event: BeforeUnloadEvent) => { event.preventDefault(); event.returnValue = ''; };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [starting, isRecording, recordingBlob, processing]);

  const formatTime = (s: number) => {
    const m = Math.floor(s / 60);
    const sec = s % 60;
    return m.toString().padStart(2, '0') + ':' + sec.toString().padStart(2, '0');
  };

  const startRecording = async () => {
    if (!ownerId || !recordConsent || recordingBlob || busyRef.current || mediaRecorderRef.current) return;
    busyRef.current = true;
    setStarting(true);
    setMicrophoneStartupFailed(false);
    setStatusText('');
    setInvalidUpload(false);
    setAiConsent(false);
    attemptedRef.current = false;
    setAttempted(false);
    try {
      if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') throw new Error('MIC_UNAVAILABLE');
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      if (!mountedRef.current) { stream.getTracks().forEach(track => track.stop()); return; }
      streamRef.current = stream;

      const mimeType = getSupportedMimeType();
      let recorder: MediaRecorder;
      try {
        recorder = new MediaRecorder(stream, mimeType ? { mimeType } : undefined);
      } catch (error) {
        if (!mimeType) throw error;
        recorder = new MediaRecorder(stream);
      }

      chunksRef.current = [];
      recorder.ondataavailable = (e) => {
        if (e.data.size > 0) chunksRef.current.push(e.data);
      };

      mediaRecorderRef.current = recorder;
      // An unexpected interruption is not an instruction to upload and bill.
      const interrupted = () => {
        if (mediaRecorderRef.current !== recorder) return;
        recorder.onstop = null;
        recorder.ondataavailable = null;
        recorder.onerror = null;
        if (recorder.state !== 'inactive') { try { recorder.stop(); } catch { /* still release tracks */ } }
        stream.getTracks().forEach(track => track.stop());
        mediaRecorderRef.current = null;
        streamRef.current = null;
        const partial = new Blob(chunksRef.current, { type: recorder.mimeType || chunksRef.current[0]?.type || '' });
        chunksRef.current = [];
        busyRef.current = false;
        if (mountedRef.current) {
          if (partial.size) setRecordingBlob(partial);
          setAiConsent(false);
          setIsRecording(false);
          setIsPaused(false);
          setProcessing(false);
          setStatusText('error');
        }
      };
      recorder.onstop = interrupted;
      recorder.onerror = interrupted;
      recorder.start(1000);
      setRecordConsent(false); // Require fresh consent before each new recording.
      setIsRecording(true);
      setIsPaused(false);
      setSeconds(0);
      setLimitReached(false);
      setQuotaResetAt(null);
      setStatusText('');
      await hapticLight();
    } catch (err) {
      streamRef.current?.getTracks().forEach((tr) => tr.stop());
      streamRef.current = null;
      mediaRecorderRef.current = null;
      if (!mountedRef.current) return;
      const permissionDenied = err instanceof Error && ['NotAllowedError', 'SecurityError'].includes(err.name);
      setStatusText(permissionDenied ? 'micDenied' : 'error');
      setMicrophoneStartupFailed(true);
      console.error('Microphone startup failed', err instanceof Error ? err.name : 'unknown');
      await hapticError();
    } finally {
      busyRef.current = false;
      if (mountedRef.current) setStarting(false);
    }
  };

  const togglePause = async () => {
    const recorder = mediaRecorderRef.current;
    if (!recorder || busyRef.current || recorder.state === 'inactive') return;
    try {
      if (recorder.state === 'paused') {
        recorder.resume();
        setIsPaused(false);
      } else if (recorder.state === 'recording') {
        recorder.pause();
        setIsPaused(true);
      }
      await hapticMedium();
    } catch {
      setStatusText('error');
    }
  };

  const stopRecording = () => {
    const recorder = mediaRecorderRef.current;
    if (!recorder || busyRef.current || recorder.state === 'inactive') return;
    busyRef.current = true;
    void hapticHeavy();
    // MediaRecorder delivers its final dataavailable event before onstop.
    recorder.onstop = () => {
      if (mediaRecorderRef.current !== recorder) return;
      recorder.onerror = null;
      recorder.ondataavailable = null;
      streamRef.current?.getTracks().forEach(tr => tr.stop());
      streamRef.current = null;
      mediaRecorderRef.current = null;
      const blob = new Blob(chunksRef.current, { type: recorder.mimeType || chunksRef.current[0]?.type || '' });
      chunksRef.current = [];
      busyRef.current = false;
      if (!mountedRef.current) return;
      setIsRecording(false);
      setIsPaused(false);
      setAiConsent(false);
      if (!blob.size) { setStatusText('durationUnavailable'); return; }
      setRecordingBlob(blob);
      setStatusText('');
    };
    try { recorder.stop(); } catch {
      recorder.onstop = null;
      recorder.ondataavailable = null;
      recorder.onerror = null;
      streamRef.current?.getTracks().forEach(tr => tr.stop());
      streamRef.current = null;
      mediaRecorderRef.current = null;
      chunksRef.current = [];
      busyRef.current = false;
      setIsRecording(false);
      setIsPaused(false);
      setStatusText('error');
    }
  };

  const chooseAudioFile = (file: File | undefined) => {
    if (!file || !ownerId || !recordConsent || recordingBlob || busyRef.current || mediaRecorderRef.current) return;
    const extension = file.name.split('.').pop()?.toLowerCase() ?? '';
    const mime = Object.hasOwn(uploadMimeTypes, extension) ? uploadMimeTypes[extension] : undefined;
    if (!mime || file.size === 0 || file.size > 25 * 1024 * 1024) {
      setInvalidUpload(true);
      return;
    }
    setInvalidUpload(false);
    setMicrophoneStartupFailed(false);
    setRecordConsent(false);
    setAiConsent(false);
    attemptedRef.current = false;
    setAttempted(false);
    setSeconds(0);
    setStatusText('');
    setLimitReached(false);
    setQuotaResetAt(null);
    setRecordingBlob(file.slice(0, file.size, mime));
  };

  const discardRecording = () => {
    if (busyRef.current || !recordingBlob || !window.confirm(t.record.discardConfirm)) return;
    setRecordingBlob(null);
    setAiConsent(false);
    setRecordConsent(false);
    setSeconds(0);
    setStatusText('');
    setLimitReached(false);
    setQuotaResetAt(null);
    attemptedRef.current = false;
    setAttempted(false);
  };

  const processAudio = async () => {
    if (!ownerId || !recordingBlob?.size || !aiConsent || busyRef.current || attemptedRef.current) return;
    busyRef.current = true;
    attemptedRef.current = true;
    setAttempted(true);
    setProcessing(true);
    setStatusText('processing');
    try {
      // The existing authenticated upload, format checks and server quota remain unchanged.
      const result = await processRecording(recordingBlob, t.meetings.newMeeting, locale, ownerId);
      if (!mountedRef.current) return;
      // A refresh failure must not turn completed AI processing into a retry.
      try { await onProcessed?.(); } catch { /* Meeting is already saved. */ }
      if (!mountedRef.current) return;
      await hapticSuccess();
      if (!mountedRef.current) return;
      setRecordingBlob(null);
      setStatusText('done');
      navigate('/meeting/' + result.meeting.id);
    } catch (err) {
      if (!mountedRef.current) return;
      // Keep the original available for download. Do not automatically repeat a potentially billed request.
      if (err instanceof UsageLimitError) {
        setLimitReached(true);
        setQuotaResetAt(err.resetAt ?? null);
        setStatusText('');
      } else if (err instanceof Error && err.message === 'AUDIO_DURATION_UNAVAILABLE') {
        setStatusText('durationUnavailable');
      } else {
        setStatusText('error');
      }
      await hapticError();
    } finally {
      busyRef.current = false;
      if (mountedRef.current) setProcessing(false);
    }
  };

  return (
    <div className="record-screen">
      <h1 style={{ fontSize: '1.5rem', color: 'var(--forest)', marginBottom: 8 }}>{t.record.title}</h1>
      <p style={{ color: 'var(--muted)', marginBottom: 40, maxWidth: 280 }}>
        {t.record.hint}
      </p>
      {statusText && !limitReached && <p role="status" style={{ maxWidth: 380, color: 'var(--muted)' }}>{t.record[statusText]}</p>}
      {microphoneStartupFailed && <p style={{ maxWidth: 380 }}>{uploadCopy.hint}</p>}
      {invalidUpload && <p role="alert">{uploadCopy.invalid}</p>}
      {!isRecording && !recordingBlob && !processing && (
        <label style={{ maxWidth: 380, marginBottom: 24, textAlign: 'left' }}>
          <input type="checkbox" checked={recordConsent} disabled={starting} onChange={e => setRecordConsent(e.target.checked)} /> {t.record.recordConsent}
        </label>
      )}
      {limitReached && !processing && (
        <div className="record-limit-alert" role="alert">
          <strong>{t.record.limitReached}</strong>
          {quotaResetAt && <span>{t.record.quotaResets} {new Date(quotaResetAt).toLocaleString(locale)}</span>}
        </div>
      )}

      <div style={{ fontSize: '2.8rem', fontFamily: 'Fraunces, serif', fontWeight: 600, marginBottom: 40 }}>
        {formatTime(seconds)}
      </div>

      {processing ? (
        <div style={{
          width: 96,
          height: 96,
          borderRadius: '50%',
          border: '3px solid var(--border)',
          borderTopColor: 'var(--forest)',
          animation: 'spin 1s linear infinite'
        }} />
      ) : recordingBlob ? (
        <div style={{ display: 'grid', gap: 16, maxWidth: 400, width: '100%' }}>
          {audioUrl && <audio controls src={audioUrl} style={{ width: '100%' }} />}
          {audioUrl && <a className="btn btn-secondary" href={audioUrl} download={recordingDownloadName(recordingBlob.type)}>{t.record.download}</a>}
          <p style={{ color: 'var(--muted)' }}>{t.record.savedLocally}</p>
          <label style={{ textAlign: 'left' }}><input type="checkbox" checked={aiConsent} disabled={attempted} onChange={e => setAiConsent(e.target.checked)} /> {t.record.aiConsent}</label>
          <button className="btn btn-primary" disabled={!aiConsent || attempted} onClick={() => void processAudio()}>{t.record.process}</button>
          {attempted && <p role="status">{t.record.attemptedNotice}</p>}
          <button className="btn btn-secondary" onClick={discardRecording}>{t.record.discard}</button>
        </div>
      ) : !isRecording ? (
        <button className="record-btn" disabled={!recordConsent || starting} onClick={startRecording} aria-label={t.record.startAria}>
          <Mic size={40} />
        </button>
      ) : (
        <div style={{ display: 'flex', gap: 24, alignItems: 'center' }}>
          <button
            className="btn btn-secondary"
            style={{ width: 56, height: 56, borderRadius: '50%', padding: 0 }}
            onClick={togglePause}
            aria-label={isPaused ? t.record.startAria : t.record.pause}
          >
            {isPaused ? <Play size={24} /> : <Pause size={24} />}
          </button>
          <button className="record-btn recording" onClick={stopRecording} aria-label={t.record.stopAria}>
            <Square size={32} fill="white" />
          </button>
        </div>
      )}
      {!isRecording && !recordingBlob && !processing && (
        <div style={{ marginTop: 20 }}>
          <input ref={filePicker} type="file" hidden accept=".m4a,.mp4,.mp3,.wav,.webm,.ogg,.aac"
            onChange={event => { chooseAudioFile(event.currentTarget.files?.[0]); event.currentTarget.value = ''; }} />
          <button type="button" className="btn btn-secondary" disabled={!ownerId || !recordConsent || starting}
            onClick={() => filePicker.current?.click()}>{uploadCopy.choose}</button>
        </div>
      )}
      <style>{`@keyframes spin { to { transform: rotate(360deg); } }`}</style>
    </div>
  );
}
