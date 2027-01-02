# BAIS Webinar — 交接文件（Handoff）

更新：2026-12-24（下午）

## 1. 这是什么

互动 Webinar 平台，第一个客户是 **蓝丝带 Lansidai — Webinar Preview Class 001**（讲师 Jessie Teh）。

- DAY 1：2026-12-26（六）晚上 8:30–9:30（MY/SG）· 产后修复
- DAY 2：2026-12-27（日）晚上 8:30–9:30 · 女性生殖健康

流程：Meta 广告 → 报名页 → 报名成功 → 进 WhatsApp 群 → 当晚在群里贴直播链接 → 直播教室（老师单向直播，学员打字 / 发表情 / 抢答 / 投票 / 讨论题）→ 直播中弹出正式课程报名 → 结账页（可选日期、名额锁定）→ 付款。

## 2. 网址与账号

| 项目 | 位置 |
|---|---|
| GitHub | https://github.com/borderlessaisolution-dev/bais-webinar （branch `main`） |
| 正式网站（Vercel） | https://bais-webinar.vercel.app |
| 报名页 | `/w/lansidai`（别名 `/w/lansidai-001`） |
| 直播教室（学员） | `/live/lansidai` |
| 老师控制台 | `/host/lansidai`（要输入 HOST_KEY） |
| 报名名单页 | `/admin/lansidai`（同一个 HOST_KEY） |
| 健康检查 | `/api/health`（检查 env、数据库表、栏位） |
| 隐私政策 | `/privacy` |
| Supabase project | `bais-webinar`，ref `ynzhrvoahryxvjydjkzc`（ap-southeast-1） |
| LiveKit Cloud | `wss://bais-webinar-ycm9vpjh.livekit.cloud` |
| Meta Pixel | `1506488991390148` |
| WhatsApp 群 | 【蓝丝带】Preview Class 001 — https://chat.whatsapp.com/JbpyZaG5dkFDY3bi8oYLea |
| 课程咨询电话 | 019 390 7381 |

> 密钥（LiveKit secret、Supabase secret key、HOST_KEY、APP_SECRET、Stripe）只放在 Vercel → Settings → Environment Variables，不要贴进聊天或代码。

## 3. 技术栈

- **Next.js 16**（App Router，`cacheComponents` 开启）+ TypeScript + Tailwind v4 + lucide-react
  - 注意：这版 Next 有破坏性改动，写代码前看 `node_modules/next/dist/docs/`（见 `AGENTS.md`）
  - 动态页用 `PageProps<"/x/[slug]">` + `generateStaticParams`；不能用 `export const dynamic`
  - 页面内容缓存：`"use cache"` + `cacheTag("content-<slug>")`，保存后 `revalidateTag(tag,{expire:0})` + `revalidatePath`
- **Supabase** Postgres（服务端用 secret/service-role key；RLS 已开、无 policy，所以只能从服务端访问）。没有设 env 时自动用内存 store（本地测试方便）
- **LiveKit Cloud**：老师 identity 固定 `host` 发布影音；学员只订阅。互动走 data channel，topic：`state` / `chat` / `react` / `offer`
- **同步方式**：老师按任何动作（出题、公布、换投影片、开报名），服务器都会用 LiveKit RoomService `sendData` 直接推给全部学员（`pushToRoom`），老师浏览器也会再送一次；学员每 15 秒 + 手机回到前台时再跟 `/api/state` 核对。所以老师网络不稳、开了两个控制台，学员也不会漏
- 学员凭证、订单凭证：HMAC 签名（`APP_SECRET`）；老师 API 用 header `x-host-key`
- 付款：Stripe Checkout（REST + webhook 验签）或 `PAYMENT_PROVIDER=mock` 测试付款页
- Meta Pixel：PageView + Lead（eventID `reg-<id>`，localStorage 去重，不传个资 / 健康资料）；报名时记录 UTM / fbclid / referrer

## 4. 重要文件

```
src/lib/config.ts      活动设定：文案、两晚议程、讲师、海报、职业/兴趣选项、群链接、正式课 offer
src/lib/content.ts     「页面内容」可在老师端编辑，覆盖 config 预设（存 webinar_content 表）
src/lib/store.ts       数据层（SupabaseStore / MemoryStore）
src/lib/types.ts       Activity（poll / quiz / open）、LiveState 等型别
src/lib/samples.ts     题库空的时候自动放进去的 10 题 Q&A
src/lib/server.ts      签凭证、isHost、LiveKit token、toPublic（不外泄正确答案/讲解）
src/lib/commerce.ts    正式课程、场次、订单
src/lib/payments.ts    Stripe / mock
src/app/w/[slug]/      报名页（海报、倒数、表单、成功页、Pixel）
src/app/live/[slug]/   学员直播教室（Classroom.tsx：投影片同步、全屏 + 弹幕 + 左下聊天）
src/app/host/[slug]/   老师控制台（Host.tsx：🎬 直播 = 一人操作台：镜头、投影片翻页、出题；另有题库 / 报名 / 名单 / 页面）
public/slides/lansidai/day1|day2/NN.webp  两晚的 PPT（各 17 张，1600×900），在 config.ts 的 decks 设定
src/app/host/[slug]/Recorder.tsx  直播录影：合成投影片 + 老师镜头 + 声音（canvas + MediaRecorder），每 4 秒一段边录边上传，每 30 分钟存一个档
src/lib/recording.ts / src/app/api/host/recording/**  Google Drive：一次性授权（refresh token 存 app_settings）、每场 webinar 一个文件夹、4MB 分段接力上传（resumable）
src/app/api/host/slide/route.ts  老师换投影片 → 存 live_state.slide + 服务器推给全部学员
src/app/admin/[slug]/  独立报名名单页
src/components/live.tsx         Stage、浮动表情、聊天、计时圈、结果条、排行榜、讲解框
src/components/Registrations.tsx 名单（统计、筛选、搜索、CSV、wa.me 链接）
src/app/api/host/state/route.ts  老师开题 / 公布答案 / 关闭 → 更新 live_state 并广播
src/app/api/answer/route.ts      学员作答（只接受 poll / quiz）
supabase/*.sql          数据库 schema：schema.sql → 002 → … → 006（全部已在正式库跑过；006 = 录影）
docs/whatsapp-community-templates.md  WhatsApp 群公告模板（两晚）
```

## 5. 环境变量（Vercel）

见 `.env.example`：`NEXT_PUBLIC_LIVEKIT_URL`、`LIVEKIT_API_KEY`、`LIVEKIT_API_SECRET`、`SUPABASE_URL`、`SUPABASE_SERVICE_ROLE_KEY`（要用 **secret key**，不是 publishable，否则报名会 500）、`HOST_KEY`、`APP_SECRET`、`STRIPE_SECRET_KEY`、`STRIPE_WEBHOOK_SECRET`、`NEXT_PUBLIC_SITE_URL`、`PAYMENT_PROVIDER`、`NEXT_PUBLIC_META_PIXEL_ID`、`NEXT_PUBLIC_GROUP_LINK_LANSIDAI`。

## 6. 数据库现况（2026-12-24）

- 表：registrations、activities、responses、live_state、course_sessions、orders、webinar_content
- RPC：activity_counts、leaderboard、session_availability、create_order（`FOR UPDATE` 锁名额防超卖）、mark_attendance
- 题库（lansidai）：10 题，**每题 30 秒**
  - DAY 1：Q1 讨论题 / Q2 抢答（会·不会，答案「会」）/ Q3 抢答 5 选 1（答案「以上都有可能」）/ Q4 抢答（对·不对，答案「不对」）/ Q5 讨论题
  - DAY 2：Q1–Q5 讨论题（都附答案）
- lansidai 的抢答和讨论题每轮 30 秒。出题后 10 秒无人回答，虚拟同学才会回答一次（抢答使用正确选项，讨论题使用参考答案首句），不计分。翻页和投票均不触发。见 `src/lib/qa.ts`、`src/lib/discussion.ts` 和 `tests/qa.test.mjs`。
- 老师控制台快捷键（也适用翻页笔）：→ / PageDown 下一张、← / PageUp 上一张、Q 出下一题、A 公布答案、Esc 收起题目
- 讨论题（type `open`）：学员在聊天室打答案，老师按「公布参考答案」显示讲解；抢答（`quiz`）时间到自动公布，显示对错 + 讲解
- webinar_content：目前没有覆盖，报名页用 config 预设（「课后复习资源」卡片已拿掉）
- 报名名单里有一笔测试资料「TEST Claude（测试可删）」，电话 0100000001，可以删

## 7. 本地开发 / 测试

```bash
npm install
cp .env.example .env.local   # 不填 Supabase 就用内存 store
npm run dev                  # http://localhost:3000/w/lansidai
npm run build                # 上线前必跑（会做 typecheck）
```

本地 LiveKit：`livekit-server --dev --bind 0.0.0.0 --node-ip 127.0.0.1`（key `devkey` / secret `secret`）。无头浏览器测 WebRTC 要加 `--disable-features=WebRtcHideLocalIpsWithMdns`。推到 `main`，Vercel 会自动部署。

## 8. 上线前还没做完

1. **LiveKit 升级 Ship 方案**（USD 50/月）：免费 Build 方案最多同时 100 人，预计 500–1000 人一定要升级
2. **正式环境彩排**：老师开直播、学员手机进场、开题、公布答案、弹出报名、结账走一遍
3. **正式课程资料**：价格（现在是 RM 298 占位，原价 598）、开课日期 / 名额、Stripe 正式 key + webhook
4. 自订网域（例如 webinar.baismy.com）：Vercel 加 domain + DNS CNAME，并更新 `NEXT_PUBLIC_SITE_URL`
5. 删掉测试报名资料
