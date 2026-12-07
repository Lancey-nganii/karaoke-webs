create or replace function public.videok_rooms_bump_version()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.version := old.version + 1;
  new.updated_at := now();
  return new;
end;
$$;

drop trigger if exists videok_rooms_bump_version_trg on public.videok_rooms;
create trigger videok_rooms_bump_version_trg
  before update on public.videok_rooms
  for each row
  execute function public.videok_rooms_bump_version();
