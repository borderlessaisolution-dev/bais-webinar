-- 直播录影（存到 Google Drive）
create table if not exists app_settings (
  key text primary key,
  value jsonb not null,
  updated_at timestamptz not null default now()
);
alter table app_settings enable row level security;

create table if not exists recordings (
  id uuid primary key,
  webinar_slug text not null,
  day text,
  name text not null,
  folder_id text not null,
  session_uri text not null,
  mime text not null,
  bytes bigint not null default 0,
  status text not null default 'recording' check (status in ('recording', 'done', 'failed')),
  drive_file_id text,
  link text,
  started_at timestamptz not null default now(),
  ended_at timestamptz
);
create index if not exists recordings_slug_idx on recordings (webinar_slug, started_at desc);
alter table recordings enable row level security;
