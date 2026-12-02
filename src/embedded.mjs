import { spawn } from 'node:child_process';
import { mkdtemp, open, realpath, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { performance } from 'node:perf_hooks';
import { basename, isAbsolute, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const script = fileURLToPath(new URL('../replay/embedded.py', import.meta.url));

export async function embeddedReplay(binary, root, query, { signal, seconds, limit }) {
  if (!isAbsolute(binary) || !/^qrenderdoc(?:[.]exe)?$/i.test(basename(binary))) {
    throw new Error('DSH_RDC_QRENDERDOC must identify an absolute qrenderdoc executable path');
  }
  const exe = await realpath(binary);
  const tmp = await realpath(await mkdtemp(join(tmpdir(), "dsh-rdc-replay-")));
  try {
    const request = join(tmp, "request.json");
    const result = join(tmp, "result.json");
    await writeFile(request, JSON.stringify(query) + "\n", { flag: "wx", mode: 0o600 });
    signal?.throwIfAborted();
    const { code, processMs } = await new Promise((resolve, reject) => {
      const processStart = performance.now();
      const child = spawn(exe, ["--python", script], {
        cwd: root, shell: false, windowsHide: true, stdio: "ignore",
        env: { ...process.env, PYTHONDONTWRITEBYTECODE: "1", DSH_RDC_REQUEST_FILE: request, DSH_RDC_RESULT_FILE: result, DSH_RDC_EMBEDDED_SCRIPT: script },
      });
      let failure;
      const stop = (reason) => {
        if (!failure) { failure = reason; child.kill("SIGKILL"); }
      };
      const abort = () => stop(signal.reason ?? new DOMException("Aborted", "AbortError"));
      const timer = setTimeout(() => stop(Object.assign(new Error(`Embedded RenderDoc replay timed out after ${seconds} seconds`), { code: 'REPLAY_TIMEOUT' })), seconds * 1000);
      signal?.addEventListener("abort", abort, { once: true });
      if (signal?.aborted) abort();
      child.once("error", (error) => { failure ??= error; });
      child.once("close", (status) => {
        clearTimeout(timer);
        signal?.removeEventListener("abort", abort);
        if (failure) reject(failure); else resolve({ code: status, processMs: performance.now() - processStart });
      });
    });
    let handle;
    try {
      handle = await open(result, "r");
      if ((await handle.stat()).size > limit) throw new Error("Embedded RenderDoc replay evidence exceeded 1 MiB");
      return { code, processMs, bytes: await handle.readFile() };
    } catch (error) {
      if (error.code === "ENOENT") throw new Error(`Embedded RenderDoc returned no evidence (exit ${code})`);
      throw error;
    } finally { await handle?.close(); }
  } finally {
    if (await realpath(tmp) === tmp) await rm(tmp, { recursive: true, force: true });
  }
}
