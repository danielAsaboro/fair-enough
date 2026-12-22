// Speak the reason instead of typing it. Whisper runs in the browser: the audio never leaves
// the device and the model ships inside the app, so nothing is sent anywhere.
import { useCallback, useRef, useState } from 'react';
import { createWhisper, decodeTo16k, isSilent } from './whisper.js';
import { startRecording } from './recorder.js';

let whisper;
const getWhisper = (onProgress) => (whisper ||= createWhisper({ onProgress, encoderDtype: 'fp16' }));

export function useDictation(onText) {
  const [state, setState] = useState('idle'); // idle | loading | listening | writing | error
  const [progress, setProgress] = useState(0);
  const [error, setError] = useState('');
  const rec = useRef(null);

  const start = useCallback(async () => {
    setError('');
    try {
      const w = getWhisper(setProgress);
      setState('listening');
      rec.current = await startRecording();
      w.ready.catch(() => {});
    } catch (e) {
      setState('error');
      setError(e?.name === 'NotAllowedError' ? 'Microphone blocked' : 'Microphone unavailable');
    }
  }, []);

  const stop = useCallback(async () => {
    if (!rec.current) return;
    const r = rec.current;
    rec.current = null;
    try {
      const { blob } = await r.stop();
      setState('writing');
      const audio = await decodeTo16k(blob);
      if (isSilent(audio)) { setState('idle'); setError('Nothing heard'); return; }
      const w = getWhisper(setProgress);
      if (progress < 1) setState('loading');
      await w.ready;
      setState('writing');
      const { text } = await w.transcribe(audio, 'english');
      setState('idle');
      if (text) onText(text);
      else setError('Nothing heard');
    } catch (e) {
      setState('error');
      setError('Could not write that down');
    }
  }, [onText, progress]);

  return { state, progress, error, start, stop };
}
