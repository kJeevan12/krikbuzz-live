import { test } from "node:test";
import assert from "node:assert/strict";
import { answerQuestion } from "../ask.mjs";
import { checkLine, createCommentator, templateLine } from "../commentary.mjs";

const bat = (name, runs, extra = {}) => ({ name, runs, balls: 10, fours: 1, sixes: 2, out: false, batting: true, strikeRate: "200.0", ...extra });
const ctx = {
  batterNames: ["Rohit Sharma", "Virat Kohli", "Suryakumar Yadav", "Kuldeep Yadav"],
  bowlerNames: ["Mitchell Starc"],
  match: { home: "India", away: "Australia", venue: "Ahmedabad" },
  balls: [{ over_no: 0, runs: 4, legal: 1, wicket: 0, commentary: "x" }],
  score: {
    runs: 24, wickets: 1, legal: 8, overs: "1.2", need: 176, ballsLeft: 112, target: 200, runRate: 18, requiredRate: 9.43, done: false,
    batters: [bat("Rohit Sharma", 20), bat("Virat Kohli", 4)],
    bowling: [{ name: "Mitchell Starc", legal: 6, overs: "1.0", runs: 12, wickets: 1 }],
    bowler: { name: "Mitchell Starc" },
  },
};
const ask = (q) => answerQuestion(q, ctx);

test("answers from stored data", () => {
  assert.match(ask("Who is the top scorer?").answer, /Rohit Sharma with 20/);
  assert.match(ask("How many runs has Kohli scored?").answer, /4 runs from 10/);
  assert.match(ask("How many wickets has Starc taken?").answer, /1 wicket\./);
  assert.match(ask("How many runs does India need?").answer, /176 runs from 112/);
  assert.match(ask("What's the current run rate?").answer, /18\.00/);
  assert.match(ask("Has Suryakumar Yadav batted?".replace("batted", "scored")).answer, /not batted/);
  assert.match(ask("How many runs has Yadav scored?").answer, /Which one/);
});

test("refuses what the data cannot answer", () => {
  for (const q of [
    "Who will win?", "How many runs has Dhoni scored?", "What is Kohli's career average?",
    "What did Australia score?", "Who won the last World Cup?", "What is the weather?",
    "How many runs did Kohli score in the last over?", "How many catches were dropped?",
  ]) assert.equal(ask(q).grounded, false, q);
});

const ball = { batter: "Virat Kohli", bowler: "Mitchell Starc", runs: 1, batRuns: 1, wicket: 0, legal: 1 };

test("AI lines that add or contradict facts are rejected", () => {
  assert.ok(checkLine("Kohli nudges Starc for a single and keeps things moving.", ball));
  for (const bad of ["Kohli smashes a six!", "Kohli reaches 50.", "Starc gets the wicket!", "A lovely cover drive by Kohli.", "Two\nlines"])
    assert.equal(checkLine(bad, ball), null, bad);
  assert.match(templateLine(ball), /Starc to Virat Kohli: 1 run taken/);
});

test("commentary returns at once even when the API is slow", (t) => {
  process.env.GEMINI_API_KEY = "test";
  t.after(() => delete process.env.GEMINI_API_KEY);
  t.mock.method(globalThis, "fetch", () => new Promise(() => {}));
  const say = createCommentator(() => assert.fail("no line expected"));
  assert.equal(say(ball), undefined);
});