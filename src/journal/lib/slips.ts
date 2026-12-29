import type { Lint, LocalLinter } from "harper.js";

/** A possible mistake: where it is in the text, and what could go there instead. */
export type Slip = {
  start: number;
  end: number;
  text: string;
  why: string;
  fixes: string[];
  /** A single word the dictionary doesn't know, so it can be added to the words to leave alone. */
  isWord: boolean;
};

const MAX_FIXES = 3;
const NOT_A_WORD = "Not in the dictionary. If it's a name or a word from another language, keep it.";

function toSlip(lint: Lint): Slip {
  const { start, end } = lint.span();
  const text = lint.get_problem_text();
  const kind = lint.lint_kind();
  const fixes = lint.suggestions().map((suggestion) => {
    const replacement = suggestion.get_replacement_text();
    const insertAfter = 2; // SuggestionKind.InsertAfter
    return suggestion.kind() === insertAfter ? text + replacement : replacement;
  });
  return {
    start,
    end,
    text,
    // Harper can't tell a name from a typo, so every unknown word gets the same advice.
    why: kind === "Spelling" ? NOT_A_WORD : lint.message().replace(/`([^`]*)`/g, '"$1"'),
    fixes: [...new Set(fixes)].slice(0, MAX_FIXES),
    isWord: (kind === "Spelling" || kind === "Typo") && !/\s/.test(text),
  };
}

export async function findSlips(linter: LocalLinter, text: string, knownWords: string[]): Promise<Slip[]> {
  await linter.clearWords();
  await linter.importWords(knownWords);
  const lints = await linter.lint(text, { language: "plaintext", dedup: false });
  const found: Slip[] = [];
  // Smallest first, so "this sentence is long" doesn't hide the slips inside it.
  for (const slip of lints.map(toSlip).sort((a, b) => a.end - a.start - (b.end - b.start))) {
    if (found.every((other) => slip.end <= other.start || other.end <= slip.start)) found.push(slip);
  }
  return found.sort((a, b) => a.start - b.start);
}

/** What was decided about a slip: a replacement, the original words, or nothing yet. */
export type Answer = { fix: string } | "keep" | null;

/** The text cut up around its slips, with the chosen replacements in place. */
export function piecesOf(text: string, slips: Slip[], answers: Answer[]) {
  const pieces: { text: string; slip?: number }[] = [];
  let at = 0;
  slips.forEach((slip, i) => {
    const answer = answers[i];
    pieces.push({ text: text.slice(at, slip.start) });
    if (!answer) pieces.push({ text: slip.text, slip: i });
    else pieces.push({ text: answer === "keep" ? slip.text : answer.fix });
    at = slip.end;
  });
  pieces.push({ text: text.slice(at) });
  return pieces;
}

export const textWith = (text: string, slips: Slip[], answers: Answer[]) =>
  piecesOf(text, slips, answers)
    .map((piece) => piece.text)
    .join("");
