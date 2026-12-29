import type { CheckReply, CheckRequest } from "./checker.worker.ts";
import type { Slip } from "./slips.ts";

let running: Worker | undefined;
let lastId = 0;

/** Look for slips, all on this device. */
export async function checkText(text: string, knownWords: string[]): Promise<Slip[]> {
  const { harper, startWorker } = await import("./checker-worker-start.ts");
  const worker = (running ??= startWorker());
  const id = ++lastId;
  try {
    return await new Promise((resolve, reject) => {
      const onMessage = ({ data }: MessageEvent<CheckReply>) => {
        if (data.id !== id) return;
        worker.removeEventListener("message", onMessage);
        if ("slips" in data) resolve(data.slips);
        else reject(new Error(data.failed));
      };
      worker.addEventListener("message", onMessage);
      worker.addEventListener("error", (event) => reject(new Error(event.message || "The checker couldn't start.")), {
        once: true,
      });
      worker.postMessage({ id, harper, text, knownWords } satisfies CheckRequest);
    });
  } catch (error) {
    // Start afresh next time: a failed download would otherwise be remembered.
    if (running === worker) stopChecker();
    throw error;
  }
}

/** Forget everything the checker has read. */
export function stopChecker() {
  running?.terminate();
  running = undefined;
}
