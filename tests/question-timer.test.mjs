import assert from "node:assert/strict";
import { test } from "node:test";
import { createQuestionClock, readTimerState } from "../src/features/daily-challenge/question-timer.ts";

test("conta apenas intervalos ativos e retoma do tempo salvo em outro documento", () => {
  const clock = createQuestionClock(0);
  clock.start(10);
  clock.pause(510);
  assert.equal(clock.elapsed(65_000), 500);
  clock.start(68_000);
  assert.equal(clock.elapsed(69_250), 1750);
  const reload = createQuestionClock(clock.elapsed(69_250));
  assert.equal(reload.elapsed(100), 1750);
  reload.start(100);
  assert.equal(reload.elapsed(350), 2000);
});

test("aceita apenas medições finitas e uma preferência explícita de retomada", () => {
  const paused = { running: false, elapsedMs: 4000 };
  assert.deepEqual(readTimerState(paused), paused);
  assert.equal(readTimerState({ running: "yes", elapsedMs: 4000 }), null);
  assert.equal(readTimerState({ running: true, elapsedMs: -1 }), null);
});

