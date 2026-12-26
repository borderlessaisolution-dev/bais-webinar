export type ActivityType = "poll" | "quiz" | "open";

export type Activity = {
  id: string;
  webinar_slug: string;
  type: ActivityType;
  question: string;
  options: string[];
  correct_index: number | null;
  duration_sec: number;
  sort: number;
  /** 公布答案时显示的讲解 / 参考答案 */
  explanation?: string | null;
  /** day1 / day2 */
  day?: string | null;
};

/** 发给学员的题目（不含答案、讲解） */
export type PublicActivity = Omit<Activity, "correct_index" | "webinar_slug" | "sort" | "explanation">;

export type LeaderRow = { id: string; name: string; score: number };

export type LiveState =
  | { kind: "idle"; v: number }
  | {
      kind: "poll";
      v: number;
      activity: PublicActivity;
      startedAt: number;
      closed: boolean;
      counts: number[];
      /** 截止后显示的讲解 */
      explanation?: string | null;
    }
  | {
      kind: "quiz";
      v: number;
      activity: PublicActivity;
      startedAt: number;
      phase: "question" | "reveal";
      assistantClaimed?: boolean;
      correctIndex: number | null;
      counts: number[];
      explanation?: string | null;
    }
  | {
      kind: "open";
      v: number;
      activity: PublicActivity;
      startedAt: number;
      phase: "question" | "reveal";
      assistantClaimed?: boolean;
      explanation: string | null;
    }
  | { kind: "leaderboard"; v: number; top: LeaderRow[] };

export type Registration = {
  id: string;
  webinar_slug: string;
  name: string;
  email: string;
  phone: string;
  country: string;
  interest: string | null;
  utm_source: string | null;
  utm_campaign: string | null;
  created_at: string;
  joined_at: string | null;
  cohort?: string | null;
  occupation?: string | null;
  interests?: string[];
  attend_days?: string | null;
  consent?: boolean;
  consent_at?: string | null;
  utm_medium?: string | null;
  utm_content?: string | null;
  referrer?: string | null;
  source?: string | null;
  attendance?: Record<string, string>;
};

export type ChatMsg = { id: string; name: string; text: string; ts: number; host?: boolean; bot?: boolean; mine?: boolean };

/** 投影片同步：deck = null 表示只放镜头 */
export type SlideState = {
  deck: string | null; index: number; v: number;
  prompts?: { at: number; pages: string[] };
};
export const NO_SLIDE: SlideState = { deck: null, index: 0, v: 0 };

export type CourseSession = {
  id: string;
  webinar_slug: string;
  label: string;
  starts_at: string;
  location: string;
  capacity: number;
  active: boolean;
};
export type SessionAvail = CourseSession & { taken: number; paid: number; seats_left: number };

export type OrderStatus = "pending" | "paid" | "cancelled" | "expired";
export type Order = {
  id: string;
  code: string;
  webinar_slug: string;
  session_id: string;
  registration_id: string | null;
  name: string;
  email: string;
  phone: string;
  amount: number;
  currency: string;
  status: OrderStatus;
  provider: string;
  provider_ref: string | null;
  hold_expires_at: string;
  source: string | null;
  created_at: string;
  paid_at: string | null;
};
