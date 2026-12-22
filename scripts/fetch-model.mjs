// Downloads the on-device speech model into the capture bundle, so no audio or model request leaves Atlassian.
// Whisper tiny (OpenAI, MIT), ONNX export by onnx-community, pinned: fp16 encoder (the q8 encoder produces garbage) + q8 decoder.

import { mkdir, writeFile, stat } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const REPO = 'onnx-community/whisper-tiny';
const REV = 'ff4177021cc41f7db950912b73ea4fdf7d01d8e7';
const FILES = [
  'config.json', 'generation_config.json', 'preprocessor_config.json', 'tokenizer.json', 'tokenizer_config.json',
  'onnx/encoder_model_fp16.onnx', 'onnx/decoder_model_merged_quantized.onnx',
];
const modelDir = join(root, 'static/ui/panel/public/models', REPO);

async function exists(p) { try { return (await stat(p)).size > 0; } catch { return false; } }

for (const f of FILES) {
  const out = join(modelDir, f);
  if (await exists(out)) { console.log('have', f); continue; }
  await mkdir(dirname(out), { recursive: true });
  const res = await fetch(`https://huggingface.co/${REPO}/resolve/${REV}/${f}`);
  if (!res.ok) throw new Error(`${f}: ${res.status}`);
  await writeFile(out, Buffer.from(await res.arrayBuffer()));
  console.log('got', f, (await stat(out)).size);
}
