import { useState, type FormEvent } from "react";
import { MIN_PASSWORD_LENGTH, newRecoveryCode } from "../lib/crypto";
import type { Problem as ProblemInfo } from "../lib/session";
import { Field, Pill, Problem, Wordmark } from "./parts";

const COPY = {
  first: {
    title: "Set up your journal",
    intro:
      "You see this once. Your password locks every entry before it leaves this device, so the server only ever stores scrambled text.",
    password: "Choose a password",
    code: "Save your recovery code",
  },
  recovered: {
    title: "Choose a new password",
    intro: "Your entries are safe. The old password and the code you just used stop working once you finish here.",
    password: "New password",
    code: "Save your new recovery code",
  },
};

export function SetupScreen({
  mode,
  save,
}: {
  mode: keyof typeof COPY;
  save: (password: string, recoveryCode: string) => Promise<ProblemInfo | null>;
}) {
  const copy = COPY[mode];
  const [code] = useState(newRecoveryCode);
  const [password, setPassword] = useState("");
  const [again, setAgain] = useState("");
  const [saved, setSaved] = useState(false);
  const [copied, setCopied] = useState(false);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (busy) return;
    if ([...password].length < MIN_PASSWORD_LENGTH) {
      return setProblem(`Use at least ${MIN_PASSWORD_LENGTH} characters for the password.`);
    }
    if (password !== again) return setProblem("The two passwords aren't the same.");
    if (!saved) return setProblem("Save the recovery code first, then tick the box.");
    setProblem(null);
    setBusy(true);
    const failed = await save(password, code);
    if (!failed) return; // this screen is gone
    setBusy(false);
    setProblem(
      failed.kind === "unreachable"
        ? "Can't reach the journal right now. Please try again in a few minutes."
        : failed.kind === "wait"
          ? `Too many tries. Wait ${failed.minutes} minutes, then try again.`
          : failed.kind === "other"
            ? failed.message
            : "That didn't work.",
    );
  }

  function download() {
    const url = URL.createObjectURL(
      new Blob([`Recovery code for bhawargujral.com/journal\n\n${code}\n`], { type: "text/plain" }),
    );
    const link = document.createElement("a");
    link.href = url;
    link.download = "journal-recovery-code.txt";
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  const groups = code.split("-");
  const onYellow = "border-brand-foreground hover:bg-brand-foreground/10 focus-visible:ring-brand-foreground/40";

  return (
    <div className="flex min-h-dvh flex-col gap-12 px-[clamp(20px,4vw,48px)] pt-7 pb-14">
      <div>
        <Wordmark href="#" />
      </div>
      <form onSubmit={submit} noValidate className="mx-auto flex w-full max-w-[1000px] flex-col gap-10">
        <div className="flex max-w-[640px] flex-col gap-3.5">
          <h1 className="text-[34px] leading-[1.05] font-bold tracking-[-0.03em] md:text-5xl">{copy.title}</h1>
          <p className="text-lg text-muted-foreground">{copy.intro}</p>
        </div>
        <div className="grid items-start gap-x-[72px] gap-y-10 md:grid-cols-2">
          <div className="flex flex-col gap-5">
            <h2 className="text-2xl font-bold">{copy.password}</h2>
            <Field
              id="password"
              label="Password"
              type="password"
              autoComplete="new-password"
              value={password}
              onChange={(event) => setPassword(event.target.value)}
            />
            <Field
              id="again"
              label="Type it again"
              type="password"
              autoComplete="new-password"
              value={again}
              onChange={(event) => setAgain(event.target.value)}
            />
            <p className="text-muted-foreground">
              At least {MIN_PASSWORD_LENGTH} characters. A short sentence is easy to remember and hard to guess.
            </p>
          </div>
          <div className="flex flex-col gap-5">
            <h2 className="text-2xl font-bold">{copy.code}</h2>
            <div className="flex flex-col gap-[18px] rounded-[20px] bg-brand p-6 text-brand-foreground">
              <p className="font-mono text-[22px] leading-[1.6] font-semibold">
                {groups.slice(0, 3).join("-")}
                <br />
                {groups.slice(3).join("-")}
              </p>
              <div className="flex flex-wrap gap-2.5">
                <Pill
                  className={onYellow}
                  onClick={() => navigator.clipboard.writeText(code).then(() => setCopied(true), () => setCopied(false))}
                >
                  {copied ? "Copied" : "Copy"}
                </Pill>
                <Pill className={onYellow} onClick={download}>
                  Download
                </Pill>
              </div>
            </div>
            <p>
              There is no reset email. If you forget the password, this code is the only other way in. Lose both and the
              entries can't be read by anyone.
            </p>
            <label className="flex min-h-11 cursor-pointer items-center gap-3 text-[17px] font-semibold">
              <input
                type="checkbox"
                className="size-[22px] accent-foreground"
                checked={saved}
                onChange={(event) => setSaved(event.target.checked)}
              />
              I saved the code somewhere safe
            </label>
          </div>
        </div>
        <div className="flex flex-col items-start gap-4">
          {problem && <Problem>{problem}</Problem>}
          <Pill primary type="submit" className="min-h-13 px-7" disabled={busy}>
            {busy ? "Locking it up…" : "Start writing"}
          </Pill>
        </div>
      </form>
    </div>
  );
}
