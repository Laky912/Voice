-- VOICE database foundation
-- Run this file in the Supabase SQL Editor after creating a project.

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
  status text not null default 'pending' check (status in ('pending','accepted','rejected')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint no_self_friend_request check (from_user <> to_user),
  constraint unique_friend_request_pair unique (from_user, to_user)
);

create table if not exists public.messages (
  id uuid primary key default gen_random_uuid(),
  sender_id uuid not null references public.profiles(id) on delete cascade,
  recipient_id uuid not null references public.profiles(id) on delete cascade,
  body text not null check (char_length(body) between 1 and 4000),
  created_at timestamptz not null default now(),
  constraint no_self_message check (sender_id <> recipient_id)
);

create index if not exists friend_requests_to_status_idx
  on public.friend_requests(to_user, status, created_at desc);
create index if not exists friend_requests_from_status_idx
  on public.friend_requests(from_user, status, created_at desc);
create index if not exists messages_pair_created_idx
  on public.messages(sender_id, recipient_id, created_at desc);
create index if not exists messages_recipient_created_idx
  on public.messages(recipient_id, created_at desc);

alter table public.profiles enable row level security;
alter table public.friend_requests enable row level security;
alter table public.messages enable row level security;

-- A profile is created automatically when an Auth user is registered with
-- user_metadata.nickname. The client cannot choose another user's profile ID.
create or replace function public.handle_new_voice_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  requested_nickname text;
begin
  requested_nickname := new.raw_user_meta_data ->> 'nickname';
  if requested_nickname is null
     or requested_nickname !~ '^[A-Za-z0-9_]{3,16}$' then
    raise exception 'A valid VOICE nickname is required';
  end if;

  insert into public.profiles (id, nickname)
  values (new.id, requested_nickname);

  return new;
end;
$$;

drop trigger if exists on_voice_auth_user_created on auth.users;
create trigger on_voice_auth_user_created
  after insert on auth.users
  for each row execute procedure public.handle_new_voice_user();

create or replace function public.touch_friend_request_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists friend_request_updated_at on public.friend_requests;
create trigger friend_request_updated_at
  before update on public.friend_requests
  for each row execute procedure public.touch_friend_request_updated_at();

-- Profiles are searchable by signed-in users; only the owner can modify one.
drop policy if exists "Signed-in users can view profiles" on public.profiles;
create policy "Signed-in users can view profiles"
  on public.profiles for select to authenticated using (true);
drop policy if exists "Users can update their own profile" on public.profiles;
create policy "Users can update their own profile"
  on public.profiles for update to authenticated
  using (auth.uid() = id) with check (auth.uid() = id);

-- Friend requests can be created by the sender and read by either participant.
drop policy if exists "Participants can read friend requests" on public.friend_requests;
create policy "Participants can read friend requests"
  on public.friend_requests for select to authenticated
  using (auth.uid() = from_user or auth.uid() = to_user);
drop policy if exists "Users can send friend requests" on public.friend_requests;
create policy "Users can send friend requests"
  on public.friend_requests for insert to authenticated
  with check (auth.uid() = from_user and status = 'pending');
drop policy if exists "Recipient can respond to friend requests" on public.friend_requests;
create policy "Recipient can respond to friend requests"
  on public.friend_requests for update to authenticated
  using (auth.uid() = to_user and status = 'pending')
  with check (auth.uid() = to_user and status in ('accepted','rejected'));

-- Direct messages are available only to the two users in an accepted friendship.
drop policy if exists "Friends can read direct messages" on public.messages;
create policy "Friends can read direct messages"
  on public.messages for select to authenticated
  using (
    auth.uid() = sender_id or auth.uid() = recipient_id
  );
drop policy if exists "Users can send direct messages to friends" on public.messages;
create policy "Users can send direct messages to friends"
  on public.messages for insert to authenticated
  with check (
    auth.uid() = sender_id
    and exists (
      select 1 from public.friend_requests fr
      where fr.status = 'accepted'
        and (
          (fr.from_user = sender_id and fr.to_user = recipient_id)
          or
          (fr.from_user = recipient_id and fr.to_user = sender_id)
        )
    )
  );

-- Realtime is used for incoming direct messages and friend-request updates.
do $$
begin
  alter publication supabase_realtime add table public.messages;
exception when duplicate_object then null;
when undefined_object then null;
end $$;

do $$
begin
  alter publication supabase_realtime add table public.friend_requests;
exception when duplicate_object then null;
when undefined_object then null;
end $$;
