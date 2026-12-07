-- ============================================================================
-- DevTube (RecTracker) — Supabase PostgreSQL Schema & Row Level Security (RLS)
-- Milestone #1: Auth & Persistent Cloud DB Layer
-- Run this script once in the Supabase SQL Editor.
-- ============================================================================

create extension if not exists "pgcrypto";

-- Shared updated_at trigger helper
create or replace function public.set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

-- ============================================================================
-- 1. profiles
-- ============================================================================
create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  handle text not null default '@dev_builder',
  display_name text not null default 'DevTube Builder',
  role text not null default 'Full-Stack & AI Engineer',
  city_or_country text not null default 'India / Global',
  avatar_url text,
  preferred_theme text not null default 'dark',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create unique index if not exists idx_profiles_handle_lower
  on public.profiles (lower(handle));

drop trigger if exists trg_profiles_updated_at on public.profiles;
create trigger trg_profiles_updated_at
  before update on public.profiles
  for each row execute function public.set_updated_at();

-- Automatically provision a profile row on auth.users signup
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  fallback_handle text;
  fallback_name text;
begin
  fallback_handle := '@' || coalesce(
    nullif(regexp_replace(split_part(coalesce(new.email, ''), '@', 1), '[^a-zA-Z0-9_]', '_', 'g'), ''),
    'dev_' || left(new.id::text, 8)
  ) || '_' || left(new.id::text, 4);

  fallback_name := coalesce(
    new.raw_user_meta_data ->> 'full_name',
    new.raw_user_meta_data ->> 'name',
    nullif(split_part(coalesce(new.email, ''), '@', 1), ''),
    'DevTube Builder'
  );

  insert into public.profiles (id, handle, display_name, avatar_url)
  values (
    new.id,
    fallback_handle,
    fallback_name,
    new.raw_user_meta_data ->> 'avatar_url'
  )
  on conflict (id) do nothing;

  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

alter table public.profiles enable row level security;

drop policy if exists "Profiles are viewable by everyone" on public.profiles;
create policy "Profiles are viewable by everyone"
  on public.profiles for select
  using (true);

drop policy if exists "Users can insert their own profile" on public.profiles;
create policy "Users can insert their own profile"
  on public.profiles for insert
  to authenticated
  with check (auth.uid() = id);

drop policy if exists "Users can update their own profile" on public.profiles;
create policy "Users can update their own profile"
  on public.profiles for update
  to authenticated
  using (auth.uid() = id)
  with check (auth.uid() = id);

-- ============================================================================
-- 2. channel_follows
-- ============================================================================
create table if not exists public.channel_follows (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  channel_id text not null,
  created_at timestamptz not null default now(),
  constraint uq_channel_follows_user_channel unique (user_id, channel_id)
);

create index if not exists idx_channel_follows_user
  on public.channel_follows (user_id, created_at desc);

alter table public.channel_follows enable row level security;

drop policy if exists "Users can view their own channel follows" on public.channel_follows;
create policy "Users can view their own channel follows"
  on public.channel_follows for select
  to authenticated
  using (auth.uid() = user_id);

drop policy if exists "Users can insert their own channel follows" on public.channel_follows;
create policy "Users can insert their own channel follows"
  on public.channel_follows for insert
  to authenticated
  with check (auth.uid() = user_id);

drop policy if exists "Users can delete their own channel follows" on public.channel_follows;
create policy "Users can delete their own channel follows"
  on public.channel_follows for delete
  to authenticated
  using (auth.uid() = user_id);

-- ============================================================================
-- 3. video_comments (Community Q&A synced from VideoPlayerModal)
-- ============================================================================
create table if not exists public.video_comments (
  id text primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  video_id text not null,
  author_name text not null,
  author_handle text not null,
  author_role text,
  body text not null check (char_length(trim(body)) > 0 and char_length(body) <= 4000),
  timestamp_seconds integer check (timestamp_seconds is null or timestamp_seconds >= 0),
  code_snippet text,
  upvotes integer not null default 1 check (upvotes >= 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_video_comments_video_rank
  on public.video_comments (video_id, upvotes desc, created_at desc);

create index if not exists idx_video_comments_user
  on public.video_comments (user_id, created_at desc);

drop trigger if exists trg_video_comments_updated_at on public.video_comments;
create trigger trg_video_comments_updated_at
  before update on public.video_comments
  for each row execute function public.set_updated_at();

alter table public.video_comments enable row level security;

drop policy if exists "Video comments are readable by everyone" on public.video_comments;
create policy "Video comments are readable by everyone"
  on public.video_comments for select
  using (true);

drop policy if exists "Authenticated users can insert own comments" on public.video_comments;
create policy "Authenticated users can insert own comments"
  on public.video_comments for insert
  to authenticated
  with check (auth.uid() = user_id);

drop policy if exists "Users can update own comments" on public.video_comments;
create policy "Users can update own comments"
  on public.video_comments for update
  to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

drop policy if exists "Users can delete own comments" on public.video_comments;
create policy "Users can delete own comments"
  on public.video_comments for delete
  to authenticated
  using (auth.uid() = user_id);

-- ============================================================================
-- 4. watch_progress
-- ============================================================================
create table if not exists public.watch_progress (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  video_id text not null,
  title text not null,
  channel text not null,
  thumbnail_url text,
  category text,
  domain text,
  duration_seconds integer not null default 600 check (duration_seconds > 0),
  current_time_seconds integer not null default 0 check (current_time_seconds >= 0),
  progress_percent integer not null default 0 check (progress_percent >= 0 and progress_percent <= 100),
  completed boolean not null default false,
  last_watched_at timestamptz not null default now(),
  constraint uq_watch_progress_user_video unique (user_id, video_id)
);

create index if not exists idx_watch_progress_user_recent
  on public.watch_progress (user_id, last_watched_at desc);

alter table public.watch_progress enable row level security;

drop policy if exists "Users can view own watch progress" on public.watch_progress;
create policy "Users can view own watch progress"
  on public.watch_progress for select
  to authenticated
  using (auth.uid() = user_id);

drop policy if exists "Users can insert own watch progress" on public.watch_progress;
create policy "Users can insert own watch progress"
  on public.watch_progress for insert
  to authenticated
  with check (auth.uid() = user_id);

drop policy if exists "Users can update own watch progress" on public.watch_progress;
create policy "Users can update own watch progress"
  on public.watch_progress for update
  to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

drop policy if exists "Users can delete own watch progress" on public.watch_progress;
create policy "Users can delete own watch progress"
  on public.watch_progress for delete
  to authenticated
  using (auth.uid() = user_id);

-- ============================================================================
-- 5. flashcards (AI Study & Spaced Repetition Deck)
-- ============================================================================
create table if not exists public.flashcards (
  id text primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  front text not null,
  back text not null,
  domain text not null,
  category text not null default 'Core Engineering',
  video_id text,
  video_title text,
  status text not null default 'new' check (status in ('new', 'learning', 'mastered')),
  reviews integer not null default 0 check (reviews >= 0),
  last_reviewed_at timestamptz,
  next_review_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_flashcards_user_due
  on public.flashcards (user_id, next_review_at asc);

drop trigger if exists trg_flashcards_updated_at on public.flashcards;
create trigger trg_flashcards_updated_at
  before update on public.flashcards
  for each row execute function public.set_updated_at();

alter table public.flashcards enable row level security;

drop policy if exists "Users can view own flashcards" on public.flashcards;
create policy "Users can view own flashcards"
  on public.flashcards for select
  to authenticated
  using (auth.uid() = user_id);

drop policy if exists "Users can insert own flashcards" on public.flashcards;
create policy "Users can insert own flashcards"
  on public.flashcards for insert
  to authenticated
  with check (auth.uid() = user_id);

drop policy if exists "Users can update own flashcards" on public.flashcards;
create policy "Users can update own flashcards"
  on public.flashcards for update
  to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

drop policy if exists "Users can delete own flashcards" on public.flashcards;
create policy "Users can delete own flashcards"
  on public.flashcards for delete
  to authenticated
  using (auth.uid() = user_id);
