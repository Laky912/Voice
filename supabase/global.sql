-- VOICE Global server setup. Run this file once in Supabase SQL Editor.
create extension if not exists pgcrypto;
create schema if not exists private;
revoke all on schema private from public, anon;
grant usage on schema private to authenticated;

-- Public community chat. Only signed-in VOICE accounts can read or post.
create table if not exists public.global_messages (
 id uuid primary key default gen_random_uuid(),
 author_id uuid not null references public.profiles(id) on delete cascade,
 body text not null check(char_length(body) between 1 and 4000),
 created_at timestamptz not null default now()
);
create index if not exists global_messages_created_idx on public.global_messages(created_at desc);
alter table public.global_messages enable row level security;
drop policy if exists "Authenticated users can read global chat" on public.global_messages;
create policy "Authenticated users can read global chat" on public.global_messages
 for select to authenticated using(true);
drop policy if exists "Authenticated users can post to global chat" on public.global_messages;
create policy "Authenticated users can post to global chat" on public.global_messages
 for insert to authenticated with check((select auth.uid())=author_id);
grant select,insert on public.global_messages to authenticated;

-- Ensure the one permanent LiveKit room exists, including on a fresh project.
do $$
declare owner_id uuid;
begin
 select id into owner_id from public.profiles order by created_at limit 1;
 if owner_id is not null then
  insert into public.call_rooms(room_key,title,created_by)
  values('voice-global-community','Servidor Global',owner_id)
  on conflict(room_key) do nothing;
 end if;
end $$;

-- Give every account already registered access to the shared voice room.
insert into public.call_members(room_id,user_id,status)
select cr.id,p.id,'invited'
from public.call_rooms cr cross join public.profiles p
where cr.room_key='voice-global-community'
on conflict(room_id,user_id) do nothing;

-- New registrations are automatically added to the same room.
create or replace function private.add_new_profile_to_global_call()
returns trigger language plpgsql security definer set search_path=''
as $$
begin
 insert into public.call_rooms(room_key,title,created_by)
 values('voice-global-community','Servidor Global',new.id)
 on conflict(room_key) do nothing;

 insert into public.call_members(room_id,user_id,status)
 select cr.id,new.id,'invited'
 from public.call_rooms cr
 where cr.room_key='voice-global-community'
 on conflict(room_id,user_id) do nothing;
 return new;
end;
$$;
revoke all on function private.add_new_profile_to_global_call() from public,anon,authenticated;
drop trigger if exists add_profile_to_global_call on public.profiles;
create trigger add_profile_to_global_call after insert on public.profiles
for each row execute function private.add_new_profile_to_global_call();

do $$ begin
 alter publication supabase_realtime add table public.global_messages;
exception when duplicate_object then null; when undefined_object then null; end $$;
