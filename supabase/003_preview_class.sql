-- BAIS Webinar · 003：蓝丝带 Preview Class 001 改版
-- 在 Supabase → SQL Editor 贴上整份执行一次（schema.sql、002 之后跑）。只新增栏位，不会删任何资料。

-- 报名表新增栏位
alter table registrations add column if not exists cohort text;
alter table registrations add column if not exists occupation text;
alter table registrations add column if not exists interests jsonb not null default '[]'::jsonb;
alter table registrations add column if not exists attend_days text;          -- day1 / day2 / both
alter table registrations add column if not exists consent boolean not null default false;
alter table registrations add column if not exists consent_at timestamptz;
alter table registrations add column if not exists utm_medium text;
alter table registrations add column if not exists utm_content text;
alter table registrations add column if not exists referrer text;
alter table registrations add column if not exists source text;               -- Facebook Ads / Instagram Organic / WhatsApp …
alter table registrations add column if not exists attendance jsonb not null default '{}'::jsonb;  -- {"day1": "时间", "day2": "时间"}

-- 页面内容（老师控制台「📄 页面内容」编辑）
create table if not exists webinar_content (
  webinar_slug text primary key,
  content jsonb not null,
  updated_at timestamptz not null default now()
);
alter table webinar_content enable row level security;

-- 记录出席（同一晚只记第一次进来的时间）
create or replace function mark_attendance(p_id uuid, p_day text)
returns void language sql as $$
  update registrations
  set joined_at = coalesce(joined_at, now()),
      attendance = case when attendance ? p_day then attendance
                        else attendance || jsonb_build_object(p_day, now()) end
  where id = p_id;
$$;
