create table if not exists public.videok_rooms (
  id bigint generated always as identity primary key,
  code text not null unique check (code ~ '^[A-Z2-9]{6,12}$'),
  name text not null check (char_length(name) between 1 and 60),
  invite_token text not null check (char_length(invite_token) >= 16),
  is_locked boolean not null default false,
  current_track jsonb,
  current_playback_state text not null default 'idle'
    check (current_playback_state in ('idle', 'ready', 'playing', 'paused', 'ended')),
  last_score integer check (last_score is null or (last_score between 0 and 100)),
  last_score_title text,
  version bigint not null default 1,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  expires_at timestamptz not null default (now() + interval '24 hours')
);

create index if not exists videok_rooms_expires_at_idx
  on public.videok_rooms (expires_at);

create table if not exists public.videok_room_members (
  id bigint generated always as identity primary key,
  room_id bigint not null references public.videok_rooms (id) on delete cascade,
  display_name text not null check (char_length(display_name) between 1 and 32),
  role text not null check (role in ('host', 'guest')),
  token_hash text not null unique,
  revoked_at timestamptz,
  joined_at timestamptz not null default now(),
  last_seen_at timestamptz not null default now()
);

create index if not exists videok_room_members_room_active_idx
  on public.videok_room_members (room_id, id)
  where revoked_at is null;

create table if not exists public.videok_room_queue (
  id bigint generated always as identity primary key,
  room_id bigint not null references public.videok_rooms (id) on delete cascade,
  video_id text not null check (video_id ~ '^[A-Za-z0-9_-]{11}$'),
  title text not null check (char_length(title) between 1 and 200),
  artist text not null check (char_length(artist) between 1 and 160),
  channel_id text not null default '',
  channel_title text not null check (char_length(channel_title) between 1 and 160),
  duration_sec integer not null check (duration_sec between 75 and 600),
  thumbnail_url text not null default '',
  trusted_channel boolean not null default false,
  added_by_member_id bigint references public.videok_room_members (id) on delete set null,
  added_by_name text not null default 'Guest',
  position integer not null,
  created_at timestamptz not null default now()
);

create index if not exists videok_room_queue_room_pos_idx
  on public.videok_room_queue (room_id, position, id);

alter table public.videok_rooms enable row level security;
alter table public.videok_room_members enable row level security;
alter table public.videok_room_queue enable row level security;

revoke all on table public.videok_rooms from anon, authenticated, public;
revoke all on table public.videok_room_members from anon, authenticated, public;
revoke all on table public.videok_room_queue from anon, authenticated, public;
revoke all on sequence public.videok_rooms_id_seq from anon, authenticated, public;
revoke all on sequence public.videok_room_members_id_seq from anon, authenticated, public;
revoke all on sequence public.videok_room_queue_id_seq from anon, authenticated, public;
