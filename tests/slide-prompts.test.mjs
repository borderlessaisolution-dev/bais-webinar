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
const { classroomSize } = await import("../src/lib/qa.ts");
const slug = "lansidai";
const s = store();
const slide = { deck: "day1", index: 2, v: 250 };
const post = (body, headers = {"x-host-key":"test-only"}) => POST(new Request("https://localhost", {
  method:"POST", headers, body:JSON.stringify({slug,...body}),
}));
globalThis.jobs = [];
globalThis.sent = [];
test("host total is independent from votes", () => {
  assert.equal(classroomSize(20), 50);
});
test("slides and camera changes only sync the stage, never schedule or send chat", async t => {
  t.mock.timers.enable({apis:["setTimeout"]});
  await s.setState(slug,{kind:"idle",v:1});
  assert.equal((await post(slide,{})).status,401);
  let v = slide.v;
  for (const deck of ["day1","day2"]) {
    for (let index = 0; index < 17; index++) {
      const next = { deck, index, v: ++v };
      assert.equal((await post(next)).status,200);
      await post(next);
      assert.deepEqual(await s.getSlide(slug),next);
      t.mock.timers.tick(60000);
    }
  }
  await post({ deck:null, index:0, v:++v });
  assert.equal(jobs.length,0);
  assert.equal(sent.length,35);
  assert.ok(sent.every(([topic]) => topic === "slide"));
});
