// Match the original recording container; never transcode or rename as WebM by default.
export function recordingDownloadName(mime: string): string {
  const extensions: Record<string, string> = {
    'audio/webm': 'webm', 'audio/mp4': 'm4a', 'audio/aac': 'aac', 'audio/ogg': 'ogg',
    'audio/wav': 'wav', 'audio/x-wav': 'wav', 'audio/mpeg': 'mp3',
  };
  const type = mime.split(';')[0].toLowerCase().trim();
  return `zang-recording.${Object.hasOwn(extensions, type) ? extensions[type] : 'bin'}`;
}
