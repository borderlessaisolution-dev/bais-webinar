import type { Metadata } from "next";
import Link from "next/link";
import { WEBINARS } from "@/lib/config";

export const metadata: Metadata = { title: "隐私政策 Privacy Policy · 蓝丝带 Lansidai" };

const w = WEBINARS.lansidai;

function H({ children }: { children: React.ReactNode }) {
  return <h2 className="mt-8 text-lg font-bold text-ink">{children}</h2>;
}

export default function Privacy() {
  return (
    <main className="min-h-dvh bg-cream px-5 py-10 text-slate-800">
      <article className="mx-auto max-w-2xl text-[15px] leading-relaxed">
        <p className="text-sm font-semibold text-brand">蓝丝带 Lansidai</p>
        <h1 className="mt-1 text-3xl font-extrabold text-ink">隐私政策 Privacy Policy</h1>
        <p className="mt-2 text-sm text-slate-500">最后更新：2026年12月</p>

        <p className="mt-6">
          蓝丝带 Lansidai（下称「我们」）重视您的个人资料。本政策说明我们在线上课程报名及直播过程中，如何收集、使用及保护您的资料，
          并遵循马来西亚《2010年个人资料保护法令》（PDPA）。
        </p>

        <H>1. 我们收集的资料</H>
        <ul className="mt-2 list-disc space-y-1 pl-5">
          <li>报名资料：名字、Email、WhatsApp 号码、国家区号、职业、感兴趣的课程主题、想参加的日期。</li>
          <li>课程参与：进入直播教室的时间、互动答题及投票记录、聊天室留言。</li>
          <li>报名来源：广告或链接来源（例如 Facebook、Instagram、WhatsApp），以及基本的网页浏览资料（Cookie / Meta Pixel）。</li>
          <li>如报名正式课程：订单及付款状态（付款由第三方付款平台处理，我们不会保存您的银行卡资料）。</li>
        </ul>

        <H>2. 使用目的</H>
        <ul className="mt-2 list-disc space-y-1 pl-5">
          <li>处理报名、发送直播链接、开课提醒及课后资料。</li>
          <li>通过 WhatsApp / Email 联系您，介绍相关课程资讯（您可随时要求停止）。</li>
          <li>统计报名及出席情况，改善课程及广告成效。</li>
        </ul>

        <H>3. 资料分享</H>
        <p className="mt-2">
          我们不会出售您的个人资料。资料只会提供给协助我们运作的服务供应商（例如网站及数据库托管、直播技术、付款平台），
          且仅限于提供服务所需。我们不会将您所选择的课程主题等资料传送给广告平台。
        </p>

        <H>4. Cookie 与广告追踪</H>
        <p className="mt-2">
          本网站使用 Meta Pixel 统计页面浏览及报名完成次数，以衡量广告成效。传送给 Meta 的只是事件本身，不包含您的姓名、联络资料或课程选择。
          您可通过浏览器设定清除或阻止 Cookie。
        </p>

        <H>5. 资料保存与安全</H>
        <p className="mt-2">资料储存在受保护的云端数据库，只有获授权的工作人员可以查看，并只保存至达成上述目的所需的期间。</p>

        <H>6. 您的权利</H>
        <p className="mt-2">
          您可要求查阅、更正或删除您的个人资料，或撤回课程通知同意。请通过 WhatsApp{" "}
          <a className="font-semibold text-brand underline" href={`https://wa.me/${w.consultPhone}`}>
            {w.consultDisplay}
          </a>{" "}
          联系我们。
        </p>

        <H>English summary</H>
        <p className="mt-2 text-slate-600">
          We collect the details you provide when registering (name, email, WhatsApp number, occupation, topics of interest and preferred
          session) to manage your registration, send class links and reminders, and share related course information. We do not sell your
          data or send your course choices to advertising platforms. You may request access, correction or deletion of your data, or
          withdraw consent, by contacting us on WhatsApp at {w.consultDisplay}.
        </p>

        <p className="mt-10">
          <Link href="/w/lansidai" className="font-semibold text-brand underline">
            ← 返回报名页
          </Link>
        </p>
      </article>
    </main>
  );
}
