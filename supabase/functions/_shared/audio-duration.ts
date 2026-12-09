import { parseBuffer } from 'npm:music-metadata@11.9.0';
import { BufferSource, Input, WEBM } from 'npm:mediabunny@1.66.5';

async function measureWebmAudio(bytes: Uint8Array<ArrayBuffer>): Promise<number> {
  const input = new Input({ formats: [WEBM], source: new BufferSource(bytes) });
  try {
    const tracks = await input.getAudioTracks();
    if (!tracks.length) throw new Error('Missing WebM audio track');

    // MediaRecorder can omit Segment Info Duration. Measure the end of the audio packets.
    return await input.computeDuration(tracks);
  } finally {
    input.dispose();
  }
}

export async function verifyAudioDuration(bytes: Uint8Array<ArrayBuffer>, mimeType: string): Promise<number> {
  const duration = mimeType === 'audio/webm'
    ? await measureWebmAudio(bytes)
    : (await parseBuffer(bytes, { mimeType }, { duration: true })).format.duration;
  const seconds = Math.ceil(duration ?? 0);
  if (!Number.isSafeInteger(seconds) || seconds <= 0) throw new Error('Invalid audio duration');
  return seconds;
}
