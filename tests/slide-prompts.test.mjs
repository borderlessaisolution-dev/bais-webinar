// Node 24, no external traffic.
import { registerHooks } from "node:module";
import test from "node:test";
import assert from "node:assert/strict";

const adapters = new Map([
  ["server-only", ""],
  ["next/server", "export const NextResponse = Response; export const after = fn => globalThis.jobs.push(fn)"],
  ["livekit-server-sdk", "export class AccessToken {} export class RoomServiceClient { async sendData(room, bytes, _, opts) { globalThis.sent.push([opts.topic, JSON.parse(new TextDecoder().decode(bytes))]); } } export const DataPacket_Kind = { RELIABLE: 0 }"],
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

const { POST } = await import("../src/app/api/host/slide/route.ts");
const { classroomSize, slideMessage } = await import("../src/lib/qa.ts");
const { runSlidePrompt, slidePrompt } = await import("../src/lib/slide-prompts.ts");
const slug = "lansidai";
const s = store();
const slide = { deck: "day1", index: 2, v: 250 };
const post = (body, headers = {"x-host-key":"test-only"}) => POST(new Request("https://localhost", {
  method:"POST", headers, body:JSON.stringify({slug,...body}),
}));
globalThis.jobs = [];
globalThis.sent = [];
const flush = () => new Promise(r => setImmediate(r));
test("host total is independent from votes", () => {
  assert.equal(classroomSize(20), 50);
  assert.equal(slidePrompt({deck:"day1",index:0}), null);
  assert.equal(slidePrompt({deck:"day2",index:4}).line.includes("骨盆"), true);
});
test("host-only slide change: one visible question for old and new clients after 15s", async t => {
  t.mock.timers.enable({apis:["setTimeout"]});
  await s.setState(slug,{kind:"idle",v:1});
  assert.equal((await post(slide,{})).status,401);
  assert.equal((await post(slide)).status,200);
  await post(slide);
  assert.equal(jobs.length,1);
  assert.equal(sent.length,1);
  const pending = [jobs.pop()(),runSlidePrompt(s, slide, async () => {throw Error("duplicate");})];
  await flush();
  t.mock.timers.tick(14999);
  await flush();
  assert.equal(sent.length,1);
  t.mock.timers.tick(1);
  await Promise.all(pending);
  assert.equal(sent.length,2);
  const [topic,msg] = sent[1];
  assert.equal(topic,"chat");
  assert.match(msg.text,/虚拟同学.*facial/);
  assert.equal(slideMessage(msg).text,msg.line);
  assert.equal(slidePrompt(await s.getSlide(slug)),null);
});
test("new slide, activity or cooldown cancels a delayed message",async t=>{
  t.mock.timers.enable({apis:["setTimeout"]});
  for (const mode of ["next","quiz","poll","short","cooldown"]) {
    const initial=mode==="cooldown"?{...slide,prompts:{at:Date.now(),pages:["day1:2"]}}:slide;
    await s.setSlide(slug,initial);
    await s.setState(slug,{kind:"idle",v:1});
    let n=0;
    const job=runSlidePrompt(s,initial,async()=>{n++;return true});
    await flush();
    if(mode==="next") await s.setSlide(slug,{...slide,v:251,index:3});
    if(["quiz","poll","short"].includes(mode)) await s.setState(slug,{kind:mode==="short"?"idle":mode,v:2});
    t.mock.timers.tick(15000);
    await job;
    assert.equal(n,0);
  }
});
