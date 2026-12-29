import { useState, type FormEvent } from "react";
import { ChevronLeft, LockKeyhole } from "lucide-react";
import type { SecretKind } from "../lib/crypto";
import type { Problem as ProblemInfo } from "../lib/session";
import { Field, Pill, Problem } from "./parts";
import { RouteArt, RouteArtSmall } from "./route-art";

function explain(problem: ProblemInfo, kind: SecretKind): string {
  const what = kind === "password" ? "password" : "code";
  switch (problem.kind) {
    case "wrong": {
      const left = problem.triesLeft;
      if (left === undefined) return `That ${what} didn't work.`;
      return `That ${what} didn't work. ${left} ${left === 1 ? "try" : "tries"} left, then a 15-minute wait.`;
    }
    case "wait":
      return `Too many tries. Wait ${problem.minutes} ${problem.minutes === 1 ? "minute" : "minutes"}, then try again.`;
    case "unreachable":
      return "Can't reach the journal right now. Please try again in a few minutes.";
    case "other":
      return problem.message;
  }
}

export function UnlockScreen({
  ready,
  passwordChanged,
  unlock,
}: {
  ready: boolean;
  passwordChanged: boolean;
  unlock: (kind: SecretKind, secret: string) => Promise<ProblemInfo | null>;
}) {
  const [kind, setKind] = useState<SecretKind>("password");
  const [secret, setSecret] = useState("");
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(
    passwordChanged ? "Your password was changed on another device. Unlock with the new one." : null,
  );

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (!secret || busy) return;
    setBusy(true);
    setProblem(null);
    const failed = await unlock(kind, secret);
    if (!failed) return; // this screen is gone
    setBusy(false);
    setProblem(explain(failed, kind));
    if (failed.kind === "wrong") setSecret("");
    document.getElementById("secret")?.focus();
  }

  return (
    <div className="relative grid min-h-dvh overflow-hidden md:grid-cols-2">
      <RouteArtSmall className="absolute inset-x-0 top-0 h-[260px] w-full md:hidden" />
      <div className="relative flex min-w-0 flex-col justify-end gap-12 px-6 pt-6 pb-14 md:justify-between md:px-[clamp(20px,7vw,96px)] md:py-12">
        <a
          href="/"
          className="inline-flex min-h-11 items-center gap-1.5 self-start text-muted-foreground hover:text-foreground max-md:absolute max-md:top-3 max-md:left-4"
        >
          <ChevronLeft className="size-5" aria-hidden="true" />
          bhawargujral.com
        </a>
        <div className="flex w-full max-w-[400px] flex-col gap-6 max-md:mx-auto max-md:mt-[230px]">
          <div className="flex flex-col gap-3">
            <h1 className="text-[60px] leading-none font-bold tracking-[-0.03em] md:text-[72px]">Journal</h1>
            <p className="text-lg text-muted-foreground">
              Bhawar's private journal.<span className="max-md:hidden"> Only he can open it.</span>
            </p>
          </div>
          {ready ? (
            <form onSubmit={submit} className="flex flex-col gap-6">
              <div className="flex flex-col gap-2.5">
                <Field
                  key={kind}
                  id="secret"
                  label={kind === "password" ? "Password" : "Recovery code"}
                  type={kind === "password" ? "password" : "text"}
                  autoComplete={kind === "password" ? "current-password" : "off"}
                  autoCapitalize="none"
                  spellCheck={false}
                  autoFocus
                  value={secret}
                  onChange={(event) => setSecret(event.target.value)}
                  aria-invalid={problem !== null || undefined}
                  aria-describedby={problem ? "problem" : undefined}
                />
                {problem && <Problem id="problem">{problem}</Problem>}
              </div>
              <Pill primary type="submit" className="min-h-13" disabled={busy}>
                <LockKeyhole aria-hidden="true" />
                {busy ? "Unlocking…" : "Unlock"}
              </Pill>
              <button
                type="button"
                className="min-h-11 cursor-pointer text-muted-foreground underline underline-offset-2 hover:text-foreground md:self-start"
                onClick={() => {
                  setKind(kind === "password" ? "recovery" : "password");
                  setSecret("");
                  setProblem(null);
                }}
              >
                {kind === "password" ? "Use the recovery code instead" : "Use the password instead"}
              </button>
            </form>
          ) : (
            <p className="text-lg">It isn't set up yet.</p>
          )}
        </div>
        <p className="text-[15px] text-muted-foreground max-md:hidden">Locks itself after 15 minutes without typing.</p>
      </div>
      <div className="relative max-md:hidden">
        <RouteArt className="absolute inset-0 size-full" />
      </div>
    </div>
  );
}
