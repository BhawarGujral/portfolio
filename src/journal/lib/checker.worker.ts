// Runs Harper away from the page, so typing and scrolling never freeze.
import { createBinaryModuleFromUrl, Dialect, LocalLinter } from "harper.js";
import { findSlips, type Slip } from "./slips.ts";

export type CheckRequest = { id: number; harper: string; text: string; knownWords: string[] };
export type CheckReply = { id: number; slips: Slip[] } | { id: number; failed: string };

let linter: LocalLinter | undefined;

self.onmessage = async ({ data }: MessageEvent<CheckRequest>) => {
  const reply = (message: CheckReply) => self.postMessage(message);
  try {
    linter ??= new LocalLinter({ binary: createBinaryModuleFromUrl(data.harper, "full"), dialect: Dialect.Canadian });
    reply({ id: data.id, slips: await findSlips(linter, data.text, data.knownWords) });
  } catch (error) {
    reply({ id: data.id, failed: String(error) });
  }
};
