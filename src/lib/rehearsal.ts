import "server-only";
import { db, store } from "@/lib/store";

// Isolated from questions, registration and scoring. Clearing is permanent for this rehearsal.
const key = "lansidai:practice:20261226";
export async function inRehearsal(slug: string) {
  if (slug !== "lansidai") return false;
  const client = db();
  if (!client) return process.env.NODE_ENV !== "production" && (await store().getState(key)).v === 0;
  const {data,error} = await client.from("live_state").select("webinar_slug").eq("webinar_slug", key).maybeSingle();
  return !error && !data;
}
export async function clearRehearsal() {
  await store().setState(key, { kind:"idle", v:Date.now() });
}
