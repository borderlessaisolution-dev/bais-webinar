-- BAIS Webinar · 004：课堂 Q&A（讨论题 + 讲解 + 分 DAY 1 / DAY 2）
-- 在 Supabase → SQL Editor 贴上整份执行一次。只新增，不会删资料。

alter table activities add column if not exists explanation text;   -- 公布答案时显示的「讲解 / 参考答案」
alter table activities add column if not exists day text;           -- day1 / day2

-- 题型多一个 open（讨论题：学员在聊天室回答，老师再公布参考答案）
alter table activities drop constraint if exists activities_type_check;
alter table activities add constraint activities_type_check check (type in ('poll', 'quiz', 'open'));
