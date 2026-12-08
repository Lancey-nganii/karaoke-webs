alter table public.videok_rooms
  add column if not exists mic_mode text not null default 'manual'
    check (mic_mode in ('automatic', 'manual')),
  add column if not exists current_track_added_by_member_id bigint
    references public.videok_room_members (id) on delete set null,
  add column if not exists current_track_added_by_name text
    check (current_track_added_by_name is null or char_length(current_track_added_by_name) between 1 and 32);

create index if not exists videok_rooms_current_track_picker_idx
  on public.videok_rooms (current_track_added_by_member_id)
  where current_track_added_by_member_id is not null;
