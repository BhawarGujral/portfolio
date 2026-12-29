// The slip check with the real Harper engine, without a browser.
import { test } from "node:test";
import assert from "node:assert/strict";
import { Dialect, LocalLinter } from "harper.js";
import { binary } from "harper.js/binary";
import { findSlips, piecesOf, textWith, type Answer } from "../../src/journal/lib/slips.ts";

const linter = new LocalLinter({ binary, dialect: Dialect.Canadian });
const find = (text: string, knownWords: string[] = []) => findSlips(linter, text, knownWords);
const words = async (text: string, known?: string[]) => (await find(text, known)).map((slip) => slip.text);

const ENTRY =
  "Cold and clear today, so I took the long way home. I did went to the gym first, which felt better then yesterday.\n\n" +
  "Waited for a hour in the evening, but I didn't mind. Made dal and rice for dinner.\n\nI will call home tommorow.";

test("the entry from the approved screens gives the slips shown there", async () => {
  const slips = await find(ENTRY);
  assert.deepEqual(
    slips.map(({ text, why, fixes, isWord }) => [text, why.slice(0, 21), fixes, isWord]),
    [
      ["went", "Use the base form of ", ["go"], false],
      ["then", 'Did you mean "than"?', ["than"], false],
      ["a", "Incorrect indefinite ", ["an"], false],
      ["dal", "Not in the dictionary", ["dab", "dad", "dag"], true],
      ["tommorow", "Not in the dictionary", ["tomorrow"], true],
    ],
  );
  const answers: Answer[] = [{ fix: "go" }, { fix: "than" }, { fix: "an" }, "keep", { fix: "tomorrow" }];
  assert.equal(
    textWith(ENTRY, slips, answers),
    ENTRY.replace("went", "go").replace("then", "than").replace("a hour", "an hour").replace("tommorow", "tomorrow"),
  );
});

test("with nothing decided, the text is unchanged and every slip can be picked", async () => {
  const slips = await find(ENTRY);
  const pieces = piecesOf(ENTRY, slips, slips.map(() => null));
  assert.equal(pieces.map((piece) => piece.text).join(""), ENTRY);
  assert.deepEqual(pieces.flatMap((piece) => piece.slip ?? []), [0, 1, 2, 3, 4]);
});

test("words to leave alone stay unflagged, and only while they are on the list", async () => {
  const text = "Had chai with Priya, then went home thak gaya.";
  assert.deepEqual(await words(text), ["chai", "Priya", "thak", "gaya"]);
  assert.deepEqual(await words(text, ["chai", "Priya", "gaya"]), ["thak"]);
  assert.deepEqual(await words(text), ["chai", "Priya", "thak", "gaya"]);
});

test("fixes land in the right place after emoji and Hindi", async () => {
  const text = "😀 झील was cold 👨‍👩‍👧 and I did went home.";
  const slips = await find(text);
  assert.deepEqual(slips.map((slip) => slip.text), ["went"]);
  assert.equal(textWith(text, slips, [{ fix: "go" }]), text.replace("went", "go"));
});

test("spaces are fixed too, and a fix can remove something", async () => {
  const text = "Hello , I had  two teas.";
  const slips = await find(text);
  assert.equal(textWith(text, slips, slips.map((slip) => ({ fix: slip.fixes[0] }))), "Hello, I had two teas.");
});

test("a long sentence doesn't hide the slips inside it", async () => {
  const long =
    "I woke up late and I did went to the shop and then I met my friend and we talked about the old days and the snow " +
    "and the bus and the long road home and then we had tea and then I came back and slept until it was dark outside.";
  assert.deepEqual(await words(long), ["went"]);
  const [slip] = await find(long.replace("went", "go"));
  assert.match(slip.why, /^This sentence is \d+ words long/);
  assert.deepEqual(slip.fixes, []);
});

test("slips never overlap", async () => {
  const slips = await find(`${ENTRY} The the soup was was good , i think its  its a hour. Me and Rohan should of went.`);
  slips.slice(1).forEach((slip, i) => assert.ok(slips[i].end <= slip.start));
});
