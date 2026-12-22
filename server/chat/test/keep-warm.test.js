import { test, describe, afterEach } from "node:test";
import assert from "node:assert/strict";
import { startMockLlama } from "./mock-llama.js";
import { startGateway, untilOnline, post, ask, waitFor, sleep } from "./helpers.js";

// The gateway checks every 20 ms here, but "how long has it been quiet" comes
// from a clock the test moves by hand.
const QUIET_MS = 20;
const SEVERAL_CHECKS = 120;

describe("keeping the model warm", () => {
  let llama;
  let gw;
  let clock;

  async function start({ llamaOptions, timeouts, deps, ...options } = {}) {
    clock = 1_000_000;
    llama = await startMockLlama(llamaOptions);
    gw = await startGateway(llama.url, {
      ...options,
      timeouts: { keepWarmMs: QUIET_MS, ...timeouts },
      deps: { now: () => clock, ...deps },
    });
  }
  afterEach(async () => {
    await gw.gateway.close();
    await llama.close();
  });

  // Includes the one warm-up at start.
  const pings = () => llama.state.bodies.filter((b) => b.max_tokens === 1).length;

  test("sends a tiny request after a quiet spell, once per spell", async () => {
    await start();
    await untilOnline(gw.gateway);
    await sleep(SEVERAL_CHECKS);
    assert.equal(pings(), 1, "only the warm-up while no time has passed");

    clock += QUIET_MS;
    await waitFor(() => pings() === 2);
    assert.equal(gw.gateway.monitor.state(), "online", "visitors never see it as warming up");
    const [warmup, ping] = llama.state.bodies;
    assert.deepEqual(ping.messages, warmup.messages, "same prompt, so it is already cached");
    await sleep(SEVERAL_CHECKS);
    assert.equal(pings(), 2);
  });

  test("a recent answer counts as warm", async () => {
    await start();
    await untilOnline(gw.gateway);
    clock += QUIET_MS - 5;
    const res = await post(gw.url, "/api/chat", ask("hello"));
    assert.equal(res.events.at(-1).event, "done");

    clock += QUIET_MS - 5;
    await sleep(SEVERAL_CHECKS);
    assert.equal(pings(), 1, "quiet since the warm-up, but not since the answer");
    clock += 5;
    await waitFor(() => pings() === 2);
  });

  test("never runs while someone is chatting", async () => {
    await start();
    await untilOnline(gw.gateway);
    llama.state.firstDelayMs = SEVERAL_CHECKS * 2;
    const chat = post(gw.url, "/api/chat", ask("hello"));
    await waitFor(() => llama.state.bodies.length === 2);
    clock += QUIET_MS * 10;
    await sleep(SEVERAL_CHECKS);
    assert.equal(gw.gateway.queue.waitingCount, 0, "nothing lined up behind the visitor");
    assert.equal(pings(), 1);
    assert.equal((await chat).events.at(-1).event, "done");
  });

  test("leaves a hot phone alone", async () => {
    const execFile = (cmd, args, options, done) => done(null, JSON.stringify({ percentage: 80, temperature: 45 }));
    await start({ env: { BATTERY_CMD: "fake-battery" }, deps: { execFile } });
    await waitFor(() => pings() === 1 && !gw.gateway.queue.busy);
    assert.equal(gw.gateway.monitor.state(), "too_hot");
    clock += QUIET_MS * 10;
    await sleep(SEVERAL_CHECKS);
    assert.equal(pings(), 1);
  });

  test("KEEP_WARM_MIN sets the wait, and 0 turns it off", async () => {
    await start({ env: { KEEP_WARM_MIN: "0" }, timeouts: { keepWarmMs: 0 } });
    await untilOnline(gw.gateway);
    clock += 24 * 60 * 60 * 1000;
    await sleep(SEVERAL_CHECKS);
    assert.equal(pings(), 1);

    const { loadConfig } = await import("../src/config.js");
    const env = { SYSTEM_PROMPT_PATH: "knowledge/about-bhawar.example.md" };
    assert.equal(loadConfig(env).timeouts.keepWarmMs, 10 * 60_000);
    assert.equal(loadConfig({ ...env, KEEP_WARM_MIN: "0" }).timeouts.keepWarmMs, 0);
  });
});
