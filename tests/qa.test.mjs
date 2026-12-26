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
test("all ten 30s rounds: three distinct cues per quiz and no automated polling", async () => {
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
    const variants = new Set([0, 1, 2].map(i =>
      discussionLine({ ...st, startedAt: st.startedAt + i }, a)));
    assert.equal(variants.size, 3);
    for (const line of variants) {
      assert.ok(line && line.length <= 60 && line.includes("？"));
      assert.doesNotMatch(line, /参考答案|讲解：|我选「|机器人|正确答案/);
      assert.ok(!line.includes(a.explanation.split("：").at(-1)));
      if (a.type === "quiz") {
        const choice = a.options[a.correct_index];
        assert.ok(!line.includes("我选" + choice));
        if (choice.length > 1) assert.ok(!line.includes(choice));
      }
    }
    assert.equal(st.explanation ?? null, null);
    assert.equal(st.activity.correct_index, undefined);
  }
});
test("old open rounds keep conversational replies while new quizzes avoid giving away the answer", async () => {
  const a = activities.find(q => q.sort === 203);
  const legacy = { ...a, type: "open", correct_index: null, options: [] };
  const quizRound = await start(a);
  const oldRound = { ...quizRound, kind: "open", activity: { ...quizRound.activity, type: "open", options: [] } };
  const cues = (st, act) => [0, 1, 2].map(i => discussionLine({ ...st, startedAt: st.startedAt + i }, act));
  assert.ok(cues(oldRound, legacy).some(x => x.includes("盆底肌")));
  assert.ok(cues(quizRound, a).every(x => !x.includes("盆底肌")));
});
test("edited quizzes do not quote choices or use the old cue", async () => {
  const custom = await s.upsertActivity({ ...quiz, id: "custom", question: "新题目",
    options: ["选项甲", "选项乙"], explanation: "未公开的讲解" });
  const st = await start(custom);
  assert.equal(discussionLine(st, { ...custom, options: ["a", "b"] }), null);
  assert.equal(discussionLine(st, { ...custom, correct_index: null }), null);
  for (let i = 0; i < 3; i++) {
    const turn = { ...st, startedAt: st.startedAt + i };
    const cue = discussionLine(turn, custom);
    assert.doesNotMatch(cue, /选项甲|选项乙|未公开/);
    assert.equal(cue, discussionLine(turn, { ...custom, correct_index: 1 }));
  }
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
test("a bot does not score, block a later learner, or reveal the quiz early", async () => {
  await command("reset");
  const st = await start(quiz);
  now += 10500;
  const cue = await ask(st);
  assert.equal(cue, discussionLine(st, quiz));
  assert.ok(cue.includes("？"));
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
  const generic = discussionLine(st, { ...open, explanation: "" });
  assert.ok(generic.includes("？"));
  assert.equal(generic, discussionLine(st, open));
  assert.equal(discussionLine(st, { ...open, explanation: "未公开的讲解" }), generic);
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

test("timer runs once after 10 seconds, with one cue even on a silent 30s round", async t => {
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
  now += 251;
  t.mock.timers.tick(251);
  await new Promise(done => setImmediate(done));
  assert.deepEqual(messages, [discussionLine(st, open)]);
  now += 19750;
  t.mock.timers.tick(19750);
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
