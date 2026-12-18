-- VOICE complete database schema
-- Run once in Supabase SQL Editor. All exposed public tables use RLS.
create extension if not exists pgcrypto;

create table if not exists public.profiles (
 id uuid primary key references auth.users(id) on delete cascade,
 nickname text not null unique,
 created_at timestamptz not null default now(),
 constraint nickname_format check (nickname ~ '^[A-Za-z0-9_]{3,16}$')
);
create table if not exists public.friend_requests (
 id uuid primary key default gen_random_uuid(),
 from_user uuid not null references public.profiles(id) on delete cascade,
 to_user uuid not null references public.profiles(id) on delete cascade,
 status text not null default 'pending' check(status in ('pending','accepted','rejected')),
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now(),
 constraint no_self_friend_request check(from_user<>to_user),
 constraint unique_friend_request_pair unique(from_user,to_user)
);
create table if not exists public.messages (
 id uuid primary key default gen_random_uuid(),
 sender_id uuid not null references public.profiles(id) on delete cascade,
 recipient_id uuid not null references public.profiles(id) on delete cascade,
 body text not null check(char_length(body) between 1 and 4000),
 created_at timestamptz not null default now(),
 constraint no_self_message check(sender_id<>recipient_id)
);
create table if not exists public.call_rooms (
 id uuid primary key default gen_random_uuid(),
 room_key text not null unique,
 title text not null default 'Llamada grupal',
 created_by uuid not null references public.profiles(id) on delete cascade,
 created_at timestamptz not null default now()
);
create table if not exists public.call_members (
 room_id uuid not null references public.call_rooms(id) on delete cascade,
 user_id uuid not null references public.profiles(id) on delete cascade,
 status text not null default 'invited' check(status in ('invited','joined','declined')),
 invited_at timestamptz not null default now(),
 joined_at timestamptz,
 primary key(room_id,user_id)
);
create index if not exists friend_requests_to_status_idx on public.friend_requests(to_user,status,created_at desc);
create index if not exists friend_requests_from_status_idx on public.friend_requests(from_user,status,created_at desc);
create index if not exists messages_pair_created_idx on public.messages(sender_id,recipient_id,created_at desc);
create index if not exists call_members_user_status_idx on public.call_members(user_id,status,invited_at desc);

create or replace function public.handle_new_voice_user()
returns trigger language plpgsql security definer set search_path=''
as $$
declare requested_nickname text;
begin
 requested_nickname:=new.raw_user_meta_data->>'nickname';
 if requested_nickname is null or requested_nickname !~ '^[A-Za-z0-9_]{3,16}$' then
  raise exception 'A valid VOICE nickname is required';
 end if;
 insert into public.profiles(id,nickname) values(new.id,requested_nickname);
 return new;
end;
$$;
revoke all on function public.handle_new_voice_user() from public,anon,authenticated;
drop trigger if exists on_voice_auth_user_created on auth.users;
create trigger on_voice_auth_user_created after insert on auth.users
for each row execute procedure public.handle_new_voice_user();

create or replace function public.touch_friend_request_updated_at()
returns trigger language plpgsql set search_path=''
as $$ begin new.updated_at=now(); return new; end; $$;
drop trigger if exists friend_request_updated_at on public.friend_requests;
create trigger friend_request_updated_at before update on public.friend_requests
for each row execute procedure public.touch_friend_request_updated_at();

create or replace function public.are_friends(a uuid,b uuid)
returns boolean language sql stable security invoker set search_path=''
as $$
 select exists(select 1 from public.friend_requests fr
  where fr.status='accepted'
  and ((fr.from_user=a and fr.to_user=b) or (fr.from_user=b and fr.to_user=a)));
$$;
revoke all on function public.are_friends(uuid,uuid) from public,anon;
grant execute on function public.are_friends(uuid,uuid) to authenticated;

alter table public.profiles enable row level security;
alter table public.friend_requests enable row level security;
alter table public.messages enable row level security;
alter table public.call_rooms enable row level security;
alter table public.call_members enable row level security;

drop policy if exists "Signed-in users can view profiles" on public.profiles;
create policy "Signed-in users can view profiles" on public.profiles for select to authenticated using(true);
drop policy if exists "Users can update their own profile" on public.profiles;
create policy "Users can update their own profile" on public.profiles for update to authenticated
using((select auth.uid())=id) with check((select auth.uid())=id);

drop policy if exists "Participants can read friend requests" on public.friend_requests;
create policy "Participants can read friend requests" on public.friend_requests for select to authenticated
using((select auth.uid())=from_user or (select auth.uid())=to_user);
drop policy if exists "Users can send friend requests" on public.friend_requests;
create policy "Users can send friend requests" on public.friend_requests for insert to authenticated
with check((select auth.uid())=from_user and status='pending');
drop policy if exists "Recipient can respond to friend requests" on public.friend_requests;
create policy "Recipient can respond to friend requests" on public.friend_requests for update to authenticated
using((select auth.uid())=to_user and status='pending')
with check((select auth.uid())=to_user and status in('accepted','rejected'));

drop policy if exists "Friends can read direct messages" on public.messages;
create policy "Friends can read direct messages" on public.messages for select to authenticated
using(((select auth.uid())=sender_id or (select auth.uid())=recipient_id) and public.are_friends(sender_id,recipient_id));
drop policy if exists "Users can send direct messages to friends" on public.messages;
create policy "Users can send direct messages to friends" on public.messages for insert to authenticated
with check((select auth.uid())=sender_id and public.are_friends(sender_id,recipient_id));

drop policy if exists "Call members can view their rooms" on public.call_rooms;
create policy "Call members can view their rooms" on public.call_rooms for select to authenticated
using(created_by=(select auth.uid()) or exists(
 select 1 from public.call_members cm where cm.room_id=id and cm.user_id=(select auth.uid())
));
drop policy if exists "Users can create call rooms" on public.call_rooms;
create policy "Users can create call rooms" on public.call_rooms for insert to authenticated
with check((select auth.uid())=created_by);
drop policy if exists "Room creator can update room" on public.call_rooms;
create policy "Room creator can update room" on public.call_rooms for update to authenticated
using((select auth.uid())=created_by) with check((select auth.uid())=created_by);

-- A user can read only their own membership row. This avoids recursive RLS.
drop policy if exists "Users can view their own call membership" on public.call_members;
create policy "Users can view their own call membership" on public.call_members for select to authenticated
using((select auth.uid())=user_id);
-- Break the call_rooms <-> call_members RLS recursion.
-- Run this migration in Supabase SQL Editor.
create schema if not exists private;
revoke all on schema private from public, anon;
grant usage on schema private to authenticated;

create or replace function private.can_invite_to_call(_room_id uuid, _invitee_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.call_rooms cr
    where cr.id = _room_id
      and cr.created_by = (select auth.uid())
      and (
        _invitee_id = (select auth.uid())
        or exists (
          select 1
          from public.friend_requests fr
          where fr.status = 'accepted'
            and (
              (fr.from_user = cr.created_by and fr.to_user = _invitee_id)
              or (fr.to_user = cr.created_by and fr.from_user = _invitee_id)
            )
        )
      )
  );
$$;

revoke all on function private.can_invite_to_call(uuid, uuid) from public, anon;
grant execute on function private.can_invite_to_call(uuid, uuid) to authenticated;

drop policy if exists "Room creator can invite friends" on public.call_members;
create policy "Room creator can invite friends"
on public.call_members
for insert
to authenticated
with check (private.can_invite_to_call(room_id, user_id));

drop policy if exists "Users can update their own call membership" on public.call_members;
create policy "Users can update their own call membership" on public.call_members for update to authenticated
using((select auth.uid())=user_id) with check((select auth.uid())=user_id and status in('joined','declined'));

grant select,update on public.profiles to authenticated;
grant select,insert,update on public.friend_requests to authenticated;
grant select,insert on public.messages to authenticated;
grant select,insert,update on public.call_rooms to authenticated;
grant select,insert,update on public.call_members to authenticated;

do $$ begin alter publication supabase_realtime add table public.friend_requests;
exception when duplicate_object then null; when undefined_object then null; end $$;
do $$ begin alter publication supabase_realtime add table public.messages;
exception when duplicate_object then null; when undefined_object then null; end $$;
do $$ begin alter publication supabase_realtime add table public.call_members;
exception when duplicate_object then null; when undefined_object then null; end $$;

-- VOICE GLOBAL COMMUNITY: public chat and one shared voice room.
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

-- Create the permanent LiveKit-backed room using an existing profile as owner.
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

-- Every existing account receives access to the global room.
insert into public.call_members(room_id,user_id,status,joined_at)
select cr.id,p.id,'invited',null
from public.call_rooms cr cross join public.profiles p
where cr.room_key='voice-global-community'
on conflict(room_id,user_id) do nothing;

-- Every newly registered profile is automatically added to the global room.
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

do $$ begin alter publication supabase_realtime add table public.global_messages;
exception when duplicate_object then null; when undefined_object then null; end $$;
