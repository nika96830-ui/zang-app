import { MeetingAudioDownload } from '../components/MeetingAudioDownload';
import { displayMeetingTitle } from '../lib/meetingTitle';
import { useParams, useNavigate } from 'react-router-dom';
import type { Meeting } from '../types';
import { useI18n } from '../i18n/I18nProvider';
import { exportToNotion, exportToTrello } from '../services/export';
import { useRef, useState } from 'react';
import { downloadMeetingZip } from '../services/meetingExport';
import { retryMeetingProcessing, UsageLimitError } from '../services/ai';

interface Props {
  meetings: Meeting[];
  ownerId?: string;
  isOnline: boolean;
  onRefresh: () => Promise<void>;
  onToggleTask: (meetingId: string, taskId: string) => void;
}

export function MeetingDetailPage({ meetings, ownerId, isOnline, onRefresh, onToggleTask }: Props) {
  const { id } = useParams();
  const navigate = useNavigate();
  const { t, locale } = useI18n();
  const [exporting, setExporting] = useState(false);
  const [exportError, setExportError] = useState(false);
  const [retrying, setRetrying] = useState(false);
  const [retryError, setRetryError] = useState<'failed' | 'unavailable' | 'limit'>();
  const retryBusy = useRef(false);
  const meeting = meetings.find((m) => m.id === id);

  if (!meeting) {
    return (
      <div style={{ padding: 24 }}>
        <button className="btn btn-secondary" onClick={() => navigate('/')}>{t.meeting.back}</button>
        <p style={{ marginTop: 16 }}>{t.meeting.notFound}</p>
      </div>
    );
  }

  const doExport = async (target: 'notion' | 'trello' | 'zip') => {
    if (exporting || meeting.status !== 'ready' || (target !== 'zip' && !meeting.tasks.length)) return;
    setExportError(false);
    setExporting(true);
    try {
      if (target === 'zip') await downloadMeetingZip(meeting.id, locale);
      else {
        const result = target === 'notion' ? await exportToNotion(meeting.id, locale) : await exportToTrello(meeting.id, locale);
        if (!result.success) throw new Error('EXPORT_FAILED');
      }
    } catch {
      setExportError(true);
    } finally {
      setExporting(false);
    }
  };

  const retry = async () => {
    if (!ownerId || !isOnline || meeting.status !== 'failed' || !meeting.hasRecording || retryBusy.current || retryError === 'unavailable') return;
    retryBusy.current = true;
    setRetryError(undefined);
    setRetrying(true);
    try {
      await retryMeetingProcessing(meeting.id, ownerId, locale);
    } catch (error) {
      if (error instanceof UsageLimitError) setRetryError('limit');
      else if (error instanceof Error && error.message === 'MEETING_RETRY_UNAVAILABLE') setRetryError('unavailable');
      else setRetryError('failed');
    } finally {
      await onRefresh();
      retryBusy.current = false;
      setRetrying(false);
    }
  };

  return (
    <div style={{ padding: '16px 16px 40px' }}>
      <button className="btn btn-secondary" onClick={() => navigate('/')} style={{ marginBottom: 16 }}>{t.meeting.back}</button>
      <h1 style={{ fontSize: '1.4rem', color: 'var(--forest)', marginBottom: 8 }}>{displayMeetingTitle(meeting.title, meeting.status, t.meetings.newMeeting)}</h1>
      {meeting.hasRecording && ownerId && (
        <MeetingAudioDownload key={ownerId + ':' + meeting.id} meetingId={meeting.id} ownerId={ownerId} isOnline={isOnline} />
      )}
      {meeting.status === 'failed' ? (
        <div className="empty-state">
          {retrying ? <p role="status">{t.meeting.processingTitle}</p> : <p>{t.meetingFailed}</p>}
          {meeting.hasRecording && ownerId && retryError !== 'unavailable' && (
            <button className="btn btn-primary" disabled={retrying || !isOnline} onClick={() => void retry()}>
              {retrying ? t.loading : t.meeting.retryProcessing}
            </button>
          )}
          {retryError === 'failed' && <p role="alert">{t.meeting.retryFailed}</p>}
          {retryError === 'unavailable' && <p role="alert">{t.meeting.retryUnavailable}</p>}
          {retryError === 'limit' && <p role="alert">{t.record.limitReached}</p>}
        </div>
      ) : meeting.status === 'processing' || meeting.status === 'recording' ? (
        <div className="empty-state">
          <p>{t.meeting.processingTitle}</p>
          <p style={{ fontSize: '0.9rem' }}>{t.meeting.processingHint}</p>
        </div>
      ) : (
        <>
          <h2 style={{ marginTop: 24, marginBottom: 8 }}>{t.meeting.protocol}</h2>
          <p style={{ color: 'var(--text)', lineHeight: 1.5 }}>{meeting.summary || t.empty.transcript}</p>
          <h2 style={{ marginTop: 24, marginBottom: 8 }}>{t.meeting.transcript}</h2>
          {meeting.transcript?.length ? meeting.transcript.map((line, index) => <p key={index} style={{ whiteSpace: 'pre-wrap', lineHeight: 1.6 }}>{line.time ? `${line.time} · ` : ''}{line.text}</p>) : <p>{t.empty.transcript}</p>}
          <h2 style={{ marginTop: 24, marginBottom: 8 }}>{t.meeting.tasks}</h2>
          {meeting.tasks.length === 0 ? <p style={{ color: 'var(--muted)' }}>{t.meeting.noTasks}</p> : (
            <ul style={{ listStyle: 'none', padding: 0 }}>
              {meeting.tasks.map((task) => (
                <li key={task.id} style={{ display: 'flex', gap: 10, alignItems: 'flex-start', marginBottom: 12 }}>
                  <input type="checkbox" checked={task.done} onChange={() => onToggleTask(meeting.id, task.id)} />
                  <div>
                    <div style={{ textDecoration: task.done ? 'line-through' : 'none' }}>{task.title}</div>
                    <div style={{ fontSize: '0.85rem', color: 'var(--muted)' }}>{task.assignee}{task.deadline ? ` · ${task.deadline}` : ''}</div>
                  </div>
                </li>
              ))}
            </ul>
          )}
          <h2 style={{ marginTop: 24, marginBottom: 8 }}>{t.meeting.exportTitle}</h2>
          {exportError && <p role="alert" style={{ color: 'var(--danger)' }}>{t.exportZipError}</p>}
          {exporting && <p role="status">{t.meeting.exporting}</p>}
          <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
            <button className="btn btn-secondary" disabled={exporting} onClick={() => doExport('zip')}>{exporting ? t.meeting.exporting : t.exportZip}</button>
            <button className="btn btn-secondary" disabled={exporting || !meeting.tasks.length} onClick={() => doExport('notion')}>{t.meeting.exportNotion}</button>
            <button className="btn btn-secondary" disabled={exporting || !meeting.tasks.length} onClick={() => doExport('trello')}>{t.meeting.exportTrello}</button>
          </div>
        </>
      )}
    </div>
  );
}
