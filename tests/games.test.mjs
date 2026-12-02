// Rule tests for the three games. Run: npm test   (uses Node's built-in test runner, no packages)
import { test } from "node:test";
import assert from "node:assert/strict";
import ludo, { movable, ludoMove, LUDO_TRACK_SIZE } from "../js/game-ludo.js";
import snake, { snakeStep, LADDERS, SNAKES } from "../js/game-snake.js";
import ttt, { result } from "../js/game-ttt.js";

const A = "alice", B = "bob", P = [A, B];
const roll = () => 1 + Math.floor(Math.random() * 6);

/* ------------------------------------------------------------------ Tic-Tac-Toe */
test("ttt: rows, columns and diagonals win; full board is a draw; open board continues", () => {
  assert.deepEqual(result("XXX------"), { line: 0 });
  assert.deepEqual(result("O--O--O--"), { line: 3 });
  assert.deepEqual(result("X---X---X"), { line: 6 });
  assert.deepEqual(result("--O-O-O--"), { line: 7 });
  assert.deepEqual(result("XOXXOOOXX"), { draw: true });
  assert.equal(result("XO-------"), null);
});

test("ttt: a win on the last square is a win, not a draw", () => {
  assert.deepEqual(result("XOXOXOOXX"), { line: 6 });
});

test("ttt: starter plays X and moves first", () => {
  const { state, turn } = ttt.init(P, {}, B);
  assert.equal(turn, B);
  assert.equal(state.x, B);
  assert.equal(state.b, "---------");
});

/* ------------------------------------------------------------------ Snake & Ladder */
test("snake: ladders go up, snakes go down, no square is both", () => {
  for (const [a, b] of Object.entries(LADDERS)) assert.ok(b > a, `ladder ${a}→${b}`);
  for (const [a, b] of Object.entries(SNAKES)) assert.ok(b < a, `snake ${a}→${b}`);
  for (const k of Object.keys(LADDERS)) assert.ok(!(k in SNAKES), `square ${k} is a ladder and a snake`);
});

test("snake: reaching or passing 100 wins; a ladder to 98 doesn't", () => {
  assert.deepEqual(snakeStep(97, 6), { land: 100, to: 100, win: true });
  assert.deepEqual(snakeStep(94, 6), { land: 100, to: 100, win: true });
  assert.equal(snakeStep(75, 5).to, 98);
  assert.equal(snakeStep(75, 5).win, false);
  assert.equal(snakeStep(93, 6).to, 79); // 99 is a snake
  assert.equal(snakeStep(0, 2).to, 23);  // first square ladder
});

test("snake: random games always finish within a sane number of rolls", () => {
  for (let game = 0; game < 2000; game++) {
    let pos = 0, n = 0;
    while (true) {
      const s = snakeStep(pos, roll());
      assert.ok(s.to >= 0 && s.to <= 100);
      pos = s.to;
      if (s.win) break;
      assert.ok(++n < 2000, "game never ends");
    }
  }
});

test("snake: init puts both players at the start with no clock", () => {
  const { state, turn } = snake.init(P, {}, A);
  assert.deepEqual(state, { pos: { [A]: 0, [B]: 0 }, endsAt: null });
  assert.equal(turn, A);
});

/* ------------------------------------------------------------------ Ludo */
test("ludo: board track has 52 squares", () => assert.equal(LUDO_TRACK_SIZE, 52));

test("ludo: quick game has 2 tokens, classic 4", () => {
  assert.equal(ludo.init(P, { tokens: 2 }, A).state.t[A].length, 2);
  assert.equal(ludo.init(P, {}, A).state.t[B].length, 4);
});

test("ludo: only a 6 brings a token out; exact roll needed to get home", () => {
  const st = { t: { [A]: [-1, 53, 56, 10], [B]: [-1, -1, -1, -1] } };
  assert.deepEqual(movable(st, A, 5), [3]);       // 53+5 > 56, yard needs 6, home is done
  assert.deepEqual(movable(st, A, 3), [1, 3]);    // 53+3 = 56 exactly
  assert.deepEqual(movable(st, A, 6), [0, 3]);
});

test("ludo: landing on the other's token sends it home and gives another roll", () => {
  // A is seat 0 (start track 0), B is seat 2 (start track 26). B's token at progress 4 = track 30.
  // A's token at progress 27 + roll 3 = 30 → capture.
  const st = { t: { [A]: [27, -1], [B]: [4, -1] }, dice: 3, phase: "move" };
  const r = ludoMove(st, P, A, 0);
  assert.deepEqual(r.cap, [0]);
  assert.equal(r.t[B][0], -1);
  assert.equal(r.again, true);
  assert.equal(r.win, false);
});

test("ludo: no capture on a safe ♥ square", () => {
  // track 34 is safe: B progress 8 (26+8), A progress 31 + 3 = 34
  const st = { t: { [A]: [31, -1], [B]: [8, -1] }, dice: 3, phase: "move" };
  const r = ludoMove(st, P, A, 0);
  assert.deepEqual(r.cap, []);
  assert.equal(r.t[B][0], 8);
  assert.equal(r.again, false);
});

test("ludo: tokens in the home lane can't be captured", () => {
  const st = { t: { [A]: [21, -1], [B]: [52, -1] }, dice: 4, phase: "move" };
  assert.deepEqual(ludoMove(st, P, A, 0).cap, []);
});

test("ludo: last token home wins", () => {
  const st = { t: { [A]: [56, 54], [B]: [-1, -1] }, dice: 2, phase: "move" };
  const r = ludoMove(st, P, A, 1);
  assert.equal(r.to, 56);
  assert.equal(r.win, true);
});

test("ludo: random full games always end with exactly one winner", () => {
  for (let game = 0; game < 300; game++) {
    let st = ludo.init(P, { tokens: game % 2 ? 2 : 4 }, A).state, turn = A, moves = 0, winner = null;
    while (!winner) {
      assert.ok(++moves < 20000, "game never ends");
      const v = roll(), can = movable(st, turn, v);
      const other = turn === A ? B : A;
      if (!can.length) { turn = other; continue; }
      const k = can[Math.floor(Math.random() * can.length)];
      const r = ludoMove({ ...st, dice: v }, P, turn, k);
      for (const u of P) for (const p of r.t[u]) assert.ok(p >= -1 && p <= 56, `bad position ${p}`);
      st = { ...st, t: r.t };
      if (r.win) winner = turn;
      else turn = r.again ? turn : other;
    }
    assert.ok(st.t[winner].every(p => p === 56));
    assert.ok(!st.t[winner === A ? B : A].every(p => p === 56));
  }
});

test("every game sets a turn time", () => {
  for (const g of [ludo, snake, ttt]) assert.ok(g.turnSeconds >= 10, `${g.type} turn time`);
});
