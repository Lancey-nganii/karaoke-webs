alter table public.videok_rooms
  add column if not exists active_mic_member_id bigint
    references public.videok_room_members (id) on delete set null,
  add column if not exists active_mic_name text
    check (active_mic_name is null or char_length(active_mic_name) between 1 and 32),
  add column if not exists current_attempt_id text
    check (current_attempt_id is null or char_length(current_attempt_id) <= 80),
  add column if not exists pending_score_attempt_id text
    check (pending_score_attempt_id is null or char_length(pending_score_attempt_id) <= 80),
  add column if not exists pending_score_result jsonb;

create index if not exists videok_rooms_active_mic_member_idx
  on public.videok_rooms (active_mic_member_id)
  where active_mic_member_id is not null;
