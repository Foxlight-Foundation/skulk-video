/**
 * A short clip for stories, built in the browser rather than committed.
 *
 * Stories that exercise a player or a waveform need real media, and the
 * repository carries no binary fixtures. This writes a second of a decaying
 * tone as a WAV and hands back a blob URL: every browser decodes WAV, so the
 * waveform is the sound's own shape, and a video element plays it as a clip
 * with no picture.
 */
export const sampleClipUrl = (): string => {
  const rate = 8000;
  const count = rate;
  const bytes = new DataView(new ArrayBuffer(44 + count * 2));
  const ascii = (at: number, text: string): void => {
    for (let index = 0; index < text.length; index += 1) {
      bytes.setUint8(at + index, text.charCodeAt(index));
    }
  };
  ascii(0, 'RIFF');
  bytes.setUint32(4, 36 + count * 2, true);
  ascii(8, 'WAVEfmt ');
  bytes.setUint32(16, 16, true);
  bytes.setUint16(20, 1, true);
  bytes.setUint16(22, 1, true);
  bytes.setUint32(24, rate, true);
  bytes.setUint32(28, rate * 2, true);
  bytes.setUint16(32, 2, true);
  bytes.setUint16(34, 16, true);
  ascii(36, 'data');
  bytes.setUint32(40, count * 2, true);
  for (let index = 0; index < count; index += 1) {
    const at = index / rate;
    // Two decaying strikes, so the drawn bars have a shape to read rather
    // than a flat band.
    const envelope = Math.exp(-6 * (at % 0.5)) * (at < 0.5 ? 1 : 0.6);
    const wave = Math.sin(at * 2 * Math.PI * 220) * 0.8 + Math.sin(at * 2 * Math.PI * 440) * 0.2;
    bytes.setInt16(44 + index * 2, Math.round(envelope * wave * 30000), true);
  }
  return URL.createObjectURL(new Blob([bytes.buffer], { type: 'audio/wav' }));
};

/**
 * Framing for stories only: a sized stage, a grid, a positioned corner
 * label. Stories never write inline styles; they compose these.
 */
