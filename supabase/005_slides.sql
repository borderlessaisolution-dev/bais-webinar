-- 投影片：老师现在放哪一份、第几张（学员中途进来也能马上同步）
alter table live_state add column if not exists slide jsonb;
