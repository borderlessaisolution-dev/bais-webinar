// Node 24: node --experimental-transform-types --test tests/qa.test.mjs
// Real handlers + MemoryStore, with no external network, SQL or LiveKit session.
import { registerHooks } from "node:module";
import test from "node:test";
import assert from "node:assert/strict";

const adapters = new Map([
  ["server-only", ""],
  ["next/server", "export const NextResponse = Response"],
  ["livekit-server-sdk", "export class AccessToken {} export class RoomServiceClient { async sendData() {} } export const DataPacket_Kind = { RELIABLE: 0 }"],
  ["@supabase/supabase-js", "export function createClient(){ throw Error('unexpected db call') }"],
]);
registerHooks({ resolve(id, context, next) {
  if (adapters.has(id)) return { shortCircuit: true, url: "data:text/javascript," + encodeURIComponent(adapters.get(id)) };
  if (id.startsWith("@/")) return { shortCircuit: true, url: new URL("../src/" + id.slice(2) + ".ts", import.meta.url).href };
  return next(id, context);
}});
delete process.env.SUPABASE_URL;
process.env.HOST_KEY = "test-only";
process.env.APP_SECRET = "test-only";
const { store } = await import("../src/lib/store.ts");
const { signAttendee } = await import("../src/lib/server.ts");
const { POST: host } = await import("../src/app/api/host/state/route.ts");
const { POST: answer } = await import("../src/app/api/answer/route.ts");
const { GET: bank } = await import("../src/app/api/host/activities/route.ts");
const { sampleActivities } = await import("../src/lib/samples.ts");
const { BOT_NAMES, botMessage, roundKey, QuietRound } = await import("../src/lib/qa.ts");
const { discussionLine } = await import("../src/lib/discussion.ts");
const slug = "lansidai";
const headers = { "x-host-key": process.env.HOST_KEY };
const s = store();
let now = 1_800_000_000_000;
const original = Date.now;
Date.now = () => now;
test.after(() => { Date.now = original; });
const post = (fn, body, h = headers) => fn(new Request("http://localhost/", {
  headers: h, method: "POST", body: JSON.stringify({ slug, ...body }),
}));
const command = async (action, args = {}) => {
  const r = await post(host, { action, ...args });
  assert.equal(r.status, 200);
  return r.json();
};
const { activities } = await (await bank(new Request("http://localhost/?slug=" + slug, { headers }))).json();
const open = activities.find(a => a.type === "open") ?? await s.upsertActivity({
  webinar_slug: slug, type: "open", day: "day1", question: "测试讨论题", options: [], correct_index: null,
  duration_sec: 30, sort: 999, explanation: "参考答案：这是测试用的参考答案。",
});
const quiz = activities.find(a => a.type === "quiz");
async function start(a = open) {
  now += 40000;
  return (await command("start", { activityId: a.id })).state;
}
const ask = async st => (await command("assistant", { key: roundKey(st) })).text;
const submit = (st, choice, id = "student") => post(answer, {
  activityId: st.activity.id, startedAt: st.startedAt, pass: signAttendee(id), choice,
});
test("30 distinct named assistants, wrap after the last speaker", () => {
  const names = Array.from({ length: 30 }, (_, i) => botMessage("q", i, "A", now).name);
  assert.equal(new Set(names).size, 30);
  assert.equal(botMessage("q", 30, "A", now).name, BOT_NAMES[0]);
  assert.equal(botMessage("q", 0, "A", now).bot, true);
});
test("all ten 30s rounds: one direct answer per quiz and no automated polling", async () => {
  assert.equal(activities.length, 10);
  assert.ok(sampleActivities(slug).every(a => a.duration_sec === 30));
  for (const a of activities) {
    const st = await start(a);
    assert.equal(st.activity.duration_sec, 30);
    if (a.type === "poll") {
      now += 10250;
      assert.equal(await ask(st), null);
      assert.deepEqual((await command("close")).state.counts, a.options.map(() => 0));
      continue;
    }
    now += 10000;
    const reply = await ask(st);
    assert.equal(reply, "我选「" + a.options[a.correct_index] + "」。");
    assert.doesNotMatch(reply, /[?？]/);
    assert.equal(await ask(st), null);
    assert.equal(st.explanation ?? null, null);
    assert.equal(st.activity.correct_index, undefined);
  }
});
test("Day 2 polls and quizzes keep their order, scoring and teacher notes", async () => {
  const day2 = activities.filter(a => a.day === "day2");
  assert.deepEqual(day2.map(a => [a.sort, a.type, a.correct_index, a.options.length]), [
    [201,"poll",null,2], [202,"quiz",1,2], [203,"quiz",1,2], [204,"poll",null,3], [205,"quiz",1,3],
  ]);
  for (const a of day2) {
    const st = await start(a);
    assert.equal(st.explanation ?? null, null);
    assert.equal(st.activity.correct_index, undefined);
    const result = await (await submit(st, 1, "day2-check")).json();
    assert.equal(result.correct, a.type === "poll" ? null : true);
    const { state } = await command(a.type === "poll" ? "close" : "reveal");
    assert.equal(state.explanation, a.explanation);
    if (a.type === "quiz") assert.equal(state.correctIndex, 1);
    else assert.equal(result.points, 0);
  }
  await command("reset");
});

test("open rounds use only the first answer sentence and never prompt the class", async () => {
  const st = await start(open);
  assert.equal(discussionLine(st, open), "这是测试用的参考答案。");
  assert.equal(discussionLine(st, { ...open, explanation: "答案：会。你们觉得呢？" }), "会。");
  assert.equal(discussionLine(st, { ...open, explanation: "你们觉得呢？" }), null);
  assert.equal(discussionLine(st, { ...open, explanation: "" }), null);
});
test("edited quizzes use the current answer only when the options match", async () => {
  const custom = await s.upsertActivity({ ...quiz, id: "custom", question: "新题目",
    options: ["选项甲", "选项乙"], correct_index: 0 });
  const st = await start(custom);
  assert.equal(discussionLine(st, { ...custom, options: ["a", "b"] }), null);
  assert.equal(discussionLine(st, { ...custom, correct_index: null }), null);
  assert.equal(discussionLine(st, custom), "我选「选项甲」。");
  assert.equal(discussionLine(st, { ...custom, correct_index: 1 }), "我选「选项乙」。");
});

test("at 9.999s no bot, at 10s just one winner across 30 concurrent calls", async () => {
  const st = await start();
  now += 9999;
  assert.equal(await ask(st), null);
  now++;
  const replies = await Promise.all(Array.from({ length: 30 }, () => ask(st)));
  assert.deepEqual(replies.filter(Boolean), [discussionLine(st, open)]);
  assert.equal(await ask(st), null);
  assert.equal((await s.getState(slug)).phase, "question");
});
test("first student chat or quiz intent suppresses the entire round", async () => {
  for (const a of [open, quiz]) {
    const st = await start(a);
    const q = new QuietRound();
    const key = roundKey(st);
    q.start(st);
    q.observe("host", "欢迎");
    q.observe("student", "   ");
    q.observe("student", "previous", "old");
    assert.equal(q.canSend(st, key, now + 10000), true);
    q.observe("student", a === quiz ? "choice" : "不确定", key);
    assert.equal(q.canSend(st, key, now + 10000), false);
    assert.equal(q.canSend(st, key, now + 29000), false);
  }
});
test("reply received while waiting for the host API cancels the broadcast", async () => {
  const st = await start();
  const q = new QuietRound();
  q.start(st);
  now += 10250;
  assert.ok(q.canSend(st, roundKey(st), now));
  const pending = ask(st);
  q.observe("a", "我来回答");
  assert.ok(await pending);
  assert.ok(!q.canSend(st, roundKey(st), now));
});
test("wrong quiz answers count as human participation", async () => {
  const st = await start(quiz);
  now += 9999;
  const r = await submit(st, (quiz.correct_index + 1) % quiz.options.length);
  assert.equal((await r.json()).correct, false);
  now += 251;
  assert.equal(await ask(st), null);
});
test("a bot does not score, block a later learner, or end the quiz early", async () => {
  await command("reset");
  const st = await start(quiz);
  now += 10500;
  const cue = await ask(st);
  assert.equal(cue, discussionLine(st, quiz));
  assert.ok(cue.includes(quiz.options[quiz.correct_index]));
  assert.equal((await command("refresh")).answered, 0);
  assert.deepEqual(await s.leaderboard(slug), []);
  assert.equal((await s.getState(slug)).correctIndex, null);
  now = st.startedAt + 29999;
  assert.equal((await submit(st, quiz.correct_index)).status, 200);
  assert.equal((await command("refresh")).answered, 1);
  assert.deepEqual((await s.leaderboard(slug)).map(x => x.id), ["student"]);
  now++;
  assert.equal((await submit(st, 0, "late")).status, 400);
  assert.equal((await command("reveal")).state.phase, "reveal");
});
test("timeouts, early reveal, replacing a question and disconnects cannot trigger a bot", async () => {
  const st = await start();
  now += 30000;
  assert.equal(await ask(st), null);
  const next = await start();
  now += 11000;
  assert.equal(await ask(st), null);
  const q = new QuietRound();
  q.start(next);
  q.stop();
  assert.ok(!q.canSend(next, roundKey(next), now));
  assert.equal((await command("reveal", { expectedStart: st.startedAt })).state.phase, "question");
  await command("reveal");
  assert.equal(await ask(next), null);
  await command("idle");
  assert.equal(await ask(next), null);
});
test("safe fallback on edits, no poll automation or unauthenticated claim", async () => {
  const st = await start();
  assert.equal(discussionLine(st, { ...open, webinar_slug: "other" }), null);
  assert.equal(discussionLine(st, null), null);
  assert.equal(discussionLine({ ...st, phase: "reveal" }, open), null);
  assert.equal(discussionLine(st, { ...open, sort: 999 }), discussionLine(st, open));
  assert.equal(discussionLine(st, { ...open, question: "other" }), null);
  now += 10500;
  assert.equal((await post(host, { action: "assistant", key: roundKey(st) }, {})).status, 401);
  const poll = await s.upsertActivity({ ...quiz, id: "poll", type: "poll", duration_sec: 45 });
  const p = await start(poll);
  assert.equal(p.activity.duration_sec, 45);
  now += 10500;
  assert.equal(await ask(p), null);
});

test("timer runs once after 10 seconds, with one answer even on a silent 30s round", async t => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const st = await start();
  const q = new QuietRound();
  q.start(st);
  const messages = [];
  let requests = 0;
  const cancel = q.schedule(
    () => q.canSend(st, roundKey(st), now),
    async () => { requests++; return ask(st); },
    async text => { messages.push(text); },
  );
  now += 9999;
  t.mock.timers.tick(9999);
  assert.equal(requests, 0);
  now++;
  t.mock.timers.tick(1);
  await new Promise(done => setImmediate(done));
  assert.deepEqual(messages, [discussionLine(st, open)]);
  now += 20000;
  t.mock.timers.tick(20000);
  assert.equal(requests, 1);
  cancel();
});
test("timer is silent after a last-moment answer, a delayed API response or unmount", async t => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  for (const mode of ["last click", "in flight", "unmount"]) {
    const st = await start(quiz);
    const q = new QuietRound();
    q.start(st);
    let calls = 0;
    const sent = [];
    const cancel = q.schedule(
      () => q.canSend(st, roundKey(st), now),
      async () => { calls++; return "example"; },
      async text => { sent.push(text); }
    );
    now += 9999;
    t.mock.timers.tick(9999);
    if (mode === "last click") q.observe("student", "choice", roundKey(st));
    if (mode === "unmount") cancel();
    now += 251;
    t.mock.timers.tick(251);
    if (mode === "in flight") q.observe("student", "message");
    await new Promise(done => setImmediate(done));
    assert.equal(calls, mode === "in flight" ? 1 : 0);
    assert.equal(sent.length, 0);
    cancel();
  }
});
test("old durations normalize at start and a newly submitted answer wins during the claim", async () => {
  const act = await s.upsertActivity({ ...quiz, id: "old", duration_sec: 15 });
  const st = await start(act);
  assert.equal(st.activity.duration_sec, 30);
  now += 10250;
  const claim = s.claimAssistant.bind(s);
  s.claimAssistant = async (...args) => {
    const won = await claim(...args);
    assert.equal((await submit(st, 0, "late-packet")).status, 200);
    return won;
  };
  try { assert.equal(await ask(st), null); }
  finally { s.claimAssistant = claim; }
});
