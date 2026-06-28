import { describe, expect, it } from 'vitest';
import { transcribeSpeechAudio } from '../services/speech-transcribe';

describe('transcribeSpeechAudio', () => {
  it('rejects empty audio', async () => {
    await expect(transcribeSpeechAudio(Buffer.alloc(0), 'audio/webm')).rejects.toThrow(/Empty audio/);
  });
});
