import { equal, rejects } from 'node:assert/strict';
import { parseBuffer } from 'npm:music-metadata@11.9.0';
import { verifyAudioDuration } from '../../supabase/functions/_shared/audio-duration.ts';

Deno.test('measures streamed WebM Opus without header duration and rounds up for quota', async () => {
  // 1.25 s of synthetic mono silence encoded with FFmpeg's WebM muxer in live mode.
  const audio = await Deno.readFile(new URL('./fixtures/streamed-opus.webm', import.meta.url));
  const metadata = await parseBuffer(audio, { mimeType: 'audio/webm' }, { duration: true });
  equal(metadata.format.duration, undefined);
  equal(await verifyAudioDuration(audio, 'audio/webm'), 2);
});

Deno.test('rejects an invalid file declared as WebM', async () => {
  await rejects(verifyAudioDuration(new Uint8Array([0, 1, 2, 3]), 'audio/webm'));
});
