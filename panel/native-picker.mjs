import { execFile } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const helper = fileURLToPath(new URL('./rdc-file-picker.exe', import.meta.url));

// Paths still come only from the owner’s native dialog.
export async function pickFile(kind, directory, signal) {
  if (process.platform !== 'win32') throw new Error('The native picker requires Windows');
  if (!['capture', 'executable', 'pdb', 'shaderCache', 'pdbFile', 'shaderCacheFile'].includes(kind)) throw new Error('Unsupported file picker mode');
  signal.throwIfAborted();
  const stdout = await new Promise((resolve, reject) => {
    let error;
    let output;
    const child = execFile(helper, [kind], {
      env: { ...process.env, DSH_RDC_PICK_START: directory ?? '' }, windowsHide: true,
      timeout: 120_000, maxBuffer: 24_576, encoding: 'utf8',
    }, (failure, text) => { error = failure; output = text; });
    const abort = () => child.kill();
    signal.addEventListener('abort', abort, { once: true });
    child.once('close', () => {
      signal.removeEventListener('abort', abort);
      if (signal.aborted) reject(signal.reason);
      else if (error?.code === 3) reject(Object.assign(new Error('Network paths are not supported for symbol settings.'), { code: 'SETTINGS_PATH' }));
      else if (error) reject(error);
      else resolve(output ?? '');
    });
    if (signal.aborted) abort();
  });
  return stdout.trim() ? Buffer.from(stdout.trim(), 'base64').toString('utf8') : null;
}
