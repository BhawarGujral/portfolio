// Loaded on the first check only: Harper is far bigger than the journal itself.
// "inline" matters: a worker made from the page's own code has to follow the
// page's security policy, so even the checker can't send an entry anywhere.
import CheckerWorker from "./checker.worker.ts?worker&inline";
import harperPath from "../../../node_modules/harper.js/dist/harper_wasm_bg.wasm?url";

export const harper = new URL(harperPath, location.href).href;
export const startWorker = () => new CheckerWorker();
