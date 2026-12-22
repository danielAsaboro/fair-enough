// Runs Whisper on the reporter's phone. Audio never leaves the device; only the text is sent.
import { pipeline, env } from '@huggingface/transformers';
// Bundle the ONNX runtime with the app; transformers.js would otherwise fetch it from a CDN.
import ortWasm from '../../node_modules/onnxruntime-web/dist/ort-wasm-simd-threaded.jsep.wasm?url';
import ortMjs from '../../node_modules/onnxruntime-web/dist/ort-wasm-simd-threaded.jsep.mjs?url';

let transcriber = null;

async function load({ modelBase, model, encoderDtype = 'fp16' }) {
  env.allowRemoteModels = false;
  env.allowLocalModels = true;
  env.localModelPath = modelBase;
  env.backends.onnx.wasm.wasmPaths = { wasm: new URL(ortWasm, self.location.href).href, mjs: new URL(ortMjs, self.location.href).href };
  env.backends.onnx.wasm.numThreads = 1; // Forge iframes are not cross-origin isolated.
  transcriber = await pipeline('automatic-speech-recognition', model, {
    dtype: { encoder_model: encoderDtype, decoder_model_merged: 'q8' },
    device: 'wasm',
    progress_callback: (p) => {
      if (p.status === 'progress' && p.total) self.postMessage({ type: 'progress', file: p.file, loaded: p.loaded, total: p.total });
    },
  });
}

self.onmessage = async ({ data }) => {
  try {
    if (data.type === 'load') {
      await load(data);
      self.postMessage({ type: 'ready' });
    } else if (data.type === 'transcribe') {
      const started = performance.now();
      const out = await transcriber(data.audio, {
        task: 'transcribe',
        chunk_length_s: 30,
        stride_length_s: 5,
        max_new_tokens: 160,
        no_repeat_ngram_size: 4,
        ...(data.language ? { language: data.language } : {}),
      });
      self.postMessage({ type: 'result', id: data.id, text: (out?.text || '').trim(), ms: Math.round(performance.now() - started) });
    }
  } catch (e) {
    self.postMessage({ type: 'error', id: data.id, message: e?.message || String(e) });
  }
};
