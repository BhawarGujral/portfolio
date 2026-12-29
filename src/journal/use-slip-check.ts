import { useCallback, useEffect, useRef, useState } from "react";
import { checkText } from "./lib/checker";
import type { Journal } from "./lib/journal";
import { piecesOf, textWith, type Answer, type Slip } from "./lib/slips";

type Undo = { answers: Answer[]; at: number; word?: string };
type State =
  | { phase: "off" | "checking" | "failed" }
  /** `at` is the slip being looked at, or -1 when none are left. */
  | { phase: "open"; text: string; slips: Slip[]; answers: Answer[]; at: number; undo: Undo | null };

const openSlips = (answers: Answer[]) => answers.flatMap((answer, i) => (answer ? [] : [i]));

/** Checking one day for slips. Every accepted fix is saved like something typed. */
export function useSlipCheck(day: string, text: string, journal: Journal) {
  const [state, setState] = useState<State>({ phase: "off" });
  const lastRun = useRef(0);

  const run = useCallback(
    async (checked: string) => {
      const id = ++lastRun.current;
      setState({ phase: "checking" });
      try {
        const slips = await checkText(checked, journal.knownWords());
        if (id !== lastRun.current) return;
        const answers: Answer[] = slips.map(() => null);
        setState({ phase: "open", text: checked, slips, answers, at: slips.length ? 0 : -1, undo: null });
      } catch (error) {
        console.error("The slip check failed:", error);
        if (id === lastRun.current) setState({ phase: "failed" });
      }
    },
    [journal],
  );
  const start = () => void run(text);
  const stop = () => {
    lastRun.current++;
    setState({ phase: "off" });
  };

  // The day was changed on another device in the meantime: look again, never overwrite it.
  const changedElsewhere = state.phase === "open" && textWith(state.text, state.slips, state.answers) !== text;
  useEffect(() => {
    if (changedElsewhere) void run(text);
  }, [changedElsewhere, text, run]);

  if (state.phase !== "open") return { phase: state.phase, start, stop } as const;

  const { slips, answers, at, undo } = state;
  const open = openSlips(answers);

  const settle = (next: Answer[], nextAt: number, nextUndo: Undo | null) => {
    if (changedElsewhere) return;
    setState({ ...state, answers: next, at: nextAt, undo: nextUndo });
    const nextText = textWith(state.text, slips, next);
    if (nextText !== text) journal.write(day, nextText);
  };
  const answer = (given: Answer, which: (slip: Slip, i: number) => boolean, word?: string) => {
    const next = answers.map((old, i) => (!old && which(slips[i], i) ? given : old));
    const left = openSlips(next);
    settle(next, left.find((i) => i > at) ?? left[0] ?? -1, { answers, at, word });
  };
  const step = (by: number) => setState({ ...state, at: open[(open.indexOf(at) + by + open.length) % open.length] });

  return {
    phase: "open",
    start,
    stop,
    pieces: piecesOf(state.text, slips, answers),
    slip: slips[at] as Slip | undefined,
    at,
    place: open.indexOf(at) + 1,
    left: open.length,
    fixed: answers.filter((a) => a && a !== "keep").length,
    kept: answers.filter((a) => a === "keep").length,
    pick: (i: number) => setState({ ...state, at: i }),
    previous: () => step(-1),
    next: () => step(1),
    fix: (fix: string) => answer({ fix }, (_, i) => i === at),
    keep: () => answer("keep", (_, i) => i === at),
    neverFlag: () => {
      const word = slips[at].text;
      journal.addKnownWord(day, word);
      answer("keep", (slip) => slip.text === word, word);
    },
    undo:
      undo &&
      (() => {
        if (undo.word) journal.removeKnownWord(day, undo.word);
        settle(undo.answers, undo.at, null);
      }),
  } as const;
}

export type SlipCheck = ReturnType<typeof useSlipCheck>;
