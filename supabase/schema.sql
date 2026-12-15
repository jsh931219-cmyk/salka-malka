-- 살까 말까 (Salkka Malkka) Supabase PostgreSQL Schema
-- 인증(Google OAuth), 물건 보관함, 1/3/7일 다시 묻기 메일 스케줄링을 위한 테이블 정의

create extension if not exists "pgcrypto";

-- 1. 유저 프로필 (나이와 직업은 저장하지 않음)
create table if not exists public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  name text not null default '',
  email text,
  selected_unit_ids text[] not null default array['malatang', 'chicken', 'americano'],
  email_opt_in_default integer check (email_opt_in_default in (1, 3, 7)),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.profiles enable row level security;

create policy "Users can view own profile"
  on public.profiles for select
  using (auth.uid() = id);

create policy "Users can update own profile"
  on public.profiles for update
  using (auth.uid() = id);

create policy "Users can insert own profile"
  on public.profiles for insert
  with check (auth.uid() = id);

-- 2. 저울질 물건 및 보관함 (구매한 목록 / 참은 목록 / 고민 중)
create table if not exists public.wish_items (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  name text not null,
  price integer not null check (price >= 0),
  image_url text,
  bg_removed boolean not null default false,
  status text not null check (status in ('bought', 'resisted', 'thinking')),
  scale_rounds jsonb not null default '[]'::jsonb,
  revisit_days integer check (revisit_days in (1, 3, 7)),
  revisit_at timestamptz,
  revisit_email_sent boolean not null default false,
  created_at timestamptz not null default now(),
  decided_at timestamptz
);

create index if not exists wish_items_user_status_idx
  on public.wish_items (user_id, status);

create index if not exists wish_items_revisit_due_idx
  on public.wish_items (revisit_at)
  where status = 'thinking' and revisit_email_sent = false;

alter table public.wish_items enable row level security;

create policy "Users can CRUD own wish items"
  on public.wish_items for all
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

-- 구매를 망설인 이유 (기존에 만든 테이블에도 적용됩니다)
alter table public.wish_items add column if not exists concern text;
