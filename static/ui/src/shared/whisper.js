// Main-thread handle for the speech worker.

import workerUrl from './whisper.worker.js?worker&url';

export const MODEL = 'onnx-community/whisper-tiny';

export function createWhisper({ onProgress, encoderDtype } = {}) {
  // A worker started from its own URL gets the CDN's stricter policy, which blocks WebAssembly. One started
  // from a blob inherits this page's policy, the one the manifest sets.
  const entry = `import ${JSON.stringify(new URL(workerUrl, import.meta.url).href)};`;
  const worker = new Worker(URL.createObjectURL(new Blob([entry], { type: 'text/javascript' })), { type: 'module' });
  const pending = new Map();
  const files = {};
  let readyResolve, readyReject;
  const ready = new Promise((res, rej) => { readyResolve = res; readyReject = rej; });
  let seq = 0;

  worker.onmessage = ({ data }) => {
    if (data.type === 'progress') {
      files[data.file] = { loaded: data.loaded, total: data.total };
      const all = Object.values(files);
      const loaded = all.reduce((s, f) => s + f.loaded, 0);
      const total = all.reduce((s, f) => s + f.total, 0);
      onProgress?.(total ? loaded / total : 0);
    } else if (data.type === 'ready') {
      onProgress?.(1);
      readyResolve();
    } else if (data.type === 'result') {
      pending.get(data.id)?.resolve({ text: data.text, ms: data.ms });
      pending.delete(data.id);
    } else if (data.type === 'error') {
      if (data.id === undefined) readyReject(new Error(data.message));
      else { pending.get(data.id)?.reject(new Error(data.message)); pending.delete(data.id); }
    }
  };
  worker.onerror = (e) => readyReject(new Error(e.message || 'speech worker failed'));

  const base = new URL('./', document.baseURI);
  worker.postMessage({ type: 'load', model: MODEL, modelBase: new URL('models/', base).href, encoderDtype });

  return {
    ready,
    async transcribe(audio, language) {
      await ready;
      const id = (seq += 1);
      return new Promise((resolve, reject) => {
        pending.set(id, { resolve, reject });
        worker.postMessage({ type: 'transcribe', id, audio, language }, [audio.buffer]);
      });
    },
  };
}

// Whisper invents sentences from silence, so silence never reaches it.
export function isSilent(audio, threshold = 0.004) {
  if (!audio?.length || audio.length < 16000 * 0.4) return true;
  let sum = 0;
  for (let i = 0; i < audio.length; i += 1) sum += audio[i] * audio[i];
  return Math.sqrt(sum / audio.length) < threshold;
}

// Recorded blob → 16 kHz mono Float32Array, the input Whisper expects.
export async function decodeTo16k(blob) {
  const buf = await blob.arrayBuffer();
  const ctx = new (window.AudioContext || window.webkitAudioContext)({ sampleRate: 16000 });
  try {
    const audio = await ctx.decodeAudioData(buf);
    if (audio.numberOfChannels === 1) return audio.getChannelData(0).slice();
    const a = audio.getChannelData(0), b = audio.getChannelData(1);
    const mono = new Float32Array(a.length);
    for (let i = 0; i < a.length; i += 1) mono[i] = (a[i] + b[i]) / 2;
    return mono;
  } finally {
    ctx.close();
  }
}
