import { useCallback, useEffect, useRef, useState } from 'react';
import { api } from '../lib/api';

const MAX_RECORD_MS = 60_000;
const MIN_AUDIO_BYTES = 800;

function pickMimeType(): string {
  const candidates = ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4', 'audio/ogg'];
  for (const type of candidates) {
    if (MediaRecorder.isTypeSupported(type)) return type;
  }
  return '';
}

function joinBaseText(base: string, spoken: string): string {
  const trimmed = spoken.trim();
  if (!trimmed) return base.trim();
  if (!base.trim()) return trimmed;
  return `${base.trimEnd()} ${trimmed}`;
}

function hapticTap() {
  try {
    navigator.vibrate?.(10);
  } catch {
    /* unsupported */
  }
}

export function useWhisperVoice({
  onFinal,
}: {
  onFinal?: (text: string) => void;
} = {}) {
  const supported =
    typeof navigator !== 'undefined' &&
    Boolean(navigator.mediaDevices?.getUserMedia) &&
    typeof MediaRecorder !== 'undefined';

  const [listening, setListening] = useState(false);
  const [transcribing, setTranscribing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const recorderRef = useRef<MediaRecorder | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const baseTextRef = useRef('');
  const mimeTypeRef = useRef('audio/webm');
  const listeningRef = useRef(false);
  const transcribingRef = useRef(false);
  const abortedRef = useRef(false);
  const maxTimerRef = useRef<number | null>(null);
  const onFinalRef = useRef(onFinal);

  useEffect(() => {
    onFinalRef.current = onFinal;
  }, [onFinal]);

  const cleanupStream = useCallback(() => {
    streamRef.current?.getTracks().forEach((track) => track.stop());
    streamRef.current = null;
    recorderRef.current = null;
    if (maxTimerRef.current != null) {
      window.clearTimeout(maxTimerRef.current);
      maxTimerRef.current = null;
    }
  }, []);

  const transcribeBlob = useCallback(async (blob: Blob) => {
    transcribingRef.current = true;
    setTranscribing(true);
    try {
      const { text } = await api.transcribeAudio(blob);
      const combined = joinBaseText(baseTextRef.current, text).trim();
      onFinalRef.current?.(combined);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
      onFinalRef.current?.('');
    } finally {
      transcribingRef.current = false;
      setTranscribing(false);
    }
  }, []);

  const stopRecording = useCallback(() => {
    if (!listeningRef.current) return;

    listeningRef.current = false;
    setListening(false);
    hapticTap();

    const recorder = recorderRef.current;
    if (!recorder || recorder.state === 'inactive') {
      cleanupStream();
      return;
    }

    recorder.onstop = () => {
      const mimeType = mimeTypeRef.current || 'audio/webm';
      const blob = new Blob(chunksRef.current, { type: mimeType });
      chunksRef.current = [];
      cleanupStream();

      if (abortedRef.current) {
        abortedRef.current = false;
        return;
      }

      if (blob.size < MIN_AUDIO_BYTES) {
        setError("Didn't catch that — try again.");
        onFinalRef.current?.('');
        return;
      }

      void transcribeBlob(blob);
    };

    try {
      recorder.stop();
    } catch {
      cleanupStream();
    }
  }, [cleanupStream, transcribeBlob]);

  const start = useCallback(
    async (baseText = '') => {
      if (!supported || listeningRef.current || transcribingRef.current) return;

      setError(null);
      baseTextRef.current = baseText;
      chunksRef.current = [];
      abortedRef.current = false;

      try {
        const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
        streamRef.current = stream;
        const mimeType = pickMimeType();
        mimeTypeRef.current = mimeType || 'audio/webm';
        const recorder = new MediaRecorder(stream, mimeType ? { mimeType } : undefined);

        recorder.ondataavailable = (event) => {
          if (event.data.size > 0) chunksRef.current.push(event.data);
        };

        recorderRef.current = recorder;
        recorder.start(250);
        listeningRef.current = true;
        setListening(true);
        hapticTap();

        maxTimerRef.current = window.setTimeout(() => stopRecording(), MAX_RECORD_MS);
      } catch {
        cleanupStream();
        setError('Microphone access blocked. Allow it in browser settings.');
      }
    },
    [cleanupStream, stopRecording, supported]
  );

  const abort = useCallback(() => {
    if (!listeningRef.current) return;
    abortedRef.current = true;
    listeningRef.current = false;
    setListening(false);

    const recorder = recorderRef.current;
    if (recorder && recorder.state !== 'inactive') {
      try {
        recorder.stop();
      } catch {
        cleanupStream();
      }
    } else {
      cleanupStream();
    }
    chunksRef.current = [];
  }, [cleanupStream]);

  const toggle = useCallback(
    (baseText = '') => {
      if (transcribingRef.current) return;
      if (listeningRef.current) stopRecording();
      else void start(baseText);
    },
    [start, stopRecording]
  );

  const clearError = useCallback(() => setError(null), []);

  useEffect(() => {
    return () => {
      abortedRef.current = true;
      listeningRef.current = false;
      const recorder = recorderRef.current;
      if (recorder && recorder.state !== 'inactive') {
        try {
          recorder.stop();
        } catch {
          /* ignore */
        }
      }
      cleanupStream();
    };
  }, [cleanupStream]);

  return { supported, listening, transcribing, error, toggle, abort, clearError };
}
