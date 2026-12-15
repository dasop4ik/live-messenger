-- ============================================================
-- Live Messenger — схема базы данных Supabase
-- Выполните этот файл целиком в Supabase Dashboard → SQL Editor.
-- Скрипт идемпотентный: его можно запускать повторно.
-- ============================================================

create extension if not exists pgcrypto;

-- ------------------------------------------------------------
-- 1. Профили (зеркало auth.users)
-- ------------------------------------------------------------
create table if not exists public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  login_key text not null unique,
  username text not null unique,
  display_name text not null,
  phone text,
  avatar text,
  role text not null default 'User',
  bio text not null default '',
  status text not null default 'online',
  phone_visibility text not null default 'all',
  avatar_visibility text not null default 'all',
  last_username_change bigint not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Для баз, созданных до появления настроек приватности.
alter table public.profiles add column if not exists phone_visibility text not null default 'all';
alter table public.profiles add column if not exists avatar_visibility text not null default 'all';

-- ------------------------------------------------------------
-- 2. Диалоги и участники
-- ------------------------------------------------------------
create table if not exists public.conversations (
  id uuid primary key default gen_random_uuid(),
  is_group boolean not null default false,
  title text,
  avatar text,
  admin_id uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now()
);

create table if not exists public.conversation_members (
  conversation_id uuid not null references public.conversations (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  role text not null default 'member',
  joined_at timestamptz not null default now(),
  primary key (conversation_id, user_id)
);

-- ------------------------------------------------------------
-- 3. Контакты (адресная книга каждого пользователя)
-- ------------------------------------------------------------
create table if not exists public.contacts (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references public.profiles (id) on delete cascade,
  conversation_id uuid references public.conversations (id) on delete cascade,
  peer_id uuid references public.profiles (id) on delete set null,
  name text not null,
  phone text,
  username text,
  avatar text,
  status text not null default 'online',
  role text not null default 'User',
  bio text not null default '',
  is_group boolean not null default false,
  members jsonb not null default '[]'::jsonb,
  admin text,
  archived boolean not null default false,
  muted boolean not null default false,
  blocked boolean not null default false,
  pinned_message_id uuid,
  created_at timestamptz not null default now(),
  unique (owner_id, conversation_id)
);

-- ------------------------------------------------------------
-- 4. Сообщения
-- ------------------------------------------------------------
create table if not exists public.messages (
  id uuid primary key default gen_random_uuid(),
  conversation_id uuid not null references public.conversations (id) on delete cascade,
  sender_id uuid references public.profiles (id) on delete set null,
  author text,
  who text not null default 'them' check (who in ('me', 'them')),
  body text,
  type text not null default 'text',
  media text,
  filename text,
  location_data jsonb,
  poll jsonb,
  reply_to jsonb,
  forwarded_from text,
  reactions jsonb not null default '{}'::jsonb,
  read boolean not null default false,
  edited_at timestamptz,
  duration integer,
  created_at timestamptz not null default now()
);

-- Для баз, созданных до появления редактирования сообщений и голосовых.
alter table public.messages add column if not exists edited_at timestamptz;
alter table public.messages add column if not exists duration integer;

-- ------------------------------------------------------------
-- 5. Истории (24 часа)
-- ------------------------------------------------------------
create table if not exists public.stories (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  username text,
  author text not null,
  avatar text,
  content text not null default '',
  image text,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default (now() + interval '24 hours')
);

create index if not exists messages_conversation_idx on public.messages (conversation_id, created_at);
create index if not exists contacts_owner_idx on public.contacts (owner_id);
create index if not exists conversation_members_user_idx on public.conversation_members (user_id);
create index if not exists stories_expires_idx on public.stories (expires_at);

-- ------------------------------------------------------------
-- 5b. Сигналы звонков (резервный канал доставки offer/answer/ICE)
-- ------------------------------------------------------------
create table if not exists public.call_signals (
  id uuid primary key,
  from_id uuid not null references public.profiles (id) on delete cascade,
  to_id uuid not null references public.profiles (id) on delete cascade,
  call_id uuid not null,
  kind text not null,
  sdp text,
  candidate jsonb,
  created_at timestamptz not null default now()
);

create index if not exists call_signals_to_idx on public.call_signals (to_id, created_at);
create index if not exists call_signals_call_idx on public.call_signals (call_id);

-- ------------------------------------------------------------
-- 6. Автоматическое создание профиля при регистрации
-- ------------------------------------------------------------
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  meta jsonb := coalesce(new.raw_user_meta_data, '{}'::jsonb);
  uname text := coalesce(meta ->> 'username', split_part(coalesce(new.email, 'user'), '@', 1));
  dname text := coalesce(meta ->> 'display_name', uname);
begin
  begin
    insert into public.profiles (id, login_key, username, display_name, phone, avatar, role, bio, status, last_username_change)
    values (
      new.id,
      coalesce(meta ->> 'login_key', new.email, new.id::text),
      uname,
      dname,
      nullif(meta ->> 'phone', ''),
      nullif(meta ->> 'avatar', ''),
      coalesce(meta ->> 'role', 'User'),
      coalesce(meta ->> 'bio', ''),
      coalesce(meta ->> 'status', 'online'),
      coalesce((meta ->> 'last_username_change')::bigint, 0)
    )
    on conflict (id) do nothing;
  exception when unique_violation then
    -- username занят: добавляем короткий суффикс, чтобы регистрация не падала
    insert into public.profiles (id, login_key, username, display_name, phone, avatar, role, bio, status, last_username_change)
    values (
      new.id,
      coalesce(meta ->> 'login_key', new.email, new.id::text) || '-' || substr(new.id::text, 1, 6),
      uname || '_' || substr(new.id::text, 1, 6),
      dname,
      nullif(meta ->> 'phone', ''),
      nullif(meta ->> 'avatar', ''),
      coalesce(meta ->> 'role', 'User'),
      coalesce(meta ->> 'bio', ''),
      coalesce(meta ->> 'status', 'online'),
      coalesce((meta ->> 'last_username_change')::bigint, 0)
    )
    on conflict (id) do nothing;
  end;
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- ------------------------------------------------------------
-- 7. RPC: личный диалог (создаётся один раз)
-- ------------------------------------------------------------
create or replace function public.get_or_create_direct_conversation(peer uuid)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  cid uuid;
begin
  if auth.uid() is null then
    raise exception 'Not authenticated';
  end if;
  if peer = auth.uid() then
    raise exception 'Cannot create a conversation with yourself';
  end if;
  if not exists (select 1 from public.profiles where id = peer) then
    raise exception 'Peer profile not found';
  end if;

  select c.id into cid
  from public.conversations c
  join public.conversation_members m1 on m1.conversation_id = c.id and m1.user_id = auth.uid()
  join public.conversation_members m2 on m2.conversation_id = c.id and m2.user_id = peer
  where c.is_group = false
  limit 1;

  if cid is null then
    insert into public.conversations (is_group) values (false) returning id into cid;
    insert into public.conversation_members (conversation_id, user_id)
    values (cid, auth.uid()), (cid, peer)
    on conflict do nothing;
  end if;
  return cid;
end;
$$;

-- ------------------------------------------------------------
-- 8. RPC: групповой чат
-- ------------------------------------------------------------
create or replace function public.create_group_conversation(title text, member_ids uuid[])
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  cid uuid;
  mid uuid;
begin
  if auth.uid() is null then
    raise exception 'Not authenticated';
  end if;
  insert into public.conversations (is_group, title, admin_id)
  values (true, title, auth.uid())
  returning id into cid;

  insert into public.conversation_members (conversation_id, user_id)
  values (cid, auth.uid())
  on conflict do nothing;

  foreach mid in array coalesce(member_ids, array[]::uuid[]) loop
    if mid <> auth.uid() and exists (select 1 from public.profiles where id = mid) then
      insert into public.conversation_members (conversation_id, user_id)
      values (cid, mid)
      on conflict do nothing;
    end if;
  end loop;
  return cid;
end;
$$;

revoke all on function public.get_or_create_direct_conversation(uuid) from public;
revoke all on function public.create_group_conversation(text, uuid[]) from public;
grant execute on function public.get_or_create_direct_conversation(uuid) to authenticated;
grant execute on function public.create_group_conversation(text, uuid[]) to authenticated;

-- ------------------------------------------------------------
-- 8a. RPC: вход по username / телефону / email
-- Позволяет входить по username, даже если аккаунт был создан по телефону
-- или через GitHub. Возвращает сохранённый login_key (или null).
-- ------------------------------------------------------------
create or replace function public.resolve_login_key(login text)
returns text
language sql
security definer
set search_path = public
stable
as $$
  with x as (
    select
      trim(login) as raw,
      regexp_replace(trim(login), '^@+', '') as uname,
      regexp_replace(trim(login), '[^0-9]', '', 'g') as digits
  ),
  y as (
    select
      raw, uname,
      case
        when length(digits) = 11 and left(digits, 1) in ('7', '8')
          then '+7' || right(digits, 10)
        when length(digits) = 10 then '+7' || digits
        when length(digits) > 10 then '+' || digits
        else null
      end as phone
    from x
  )
  select p.login_key
  from public.profiles p, y
  where lower(p.username) = lower(y.uname)
     or p.phone = y.raw
     or lower(p.login_key) = lower(y.raw)
     or (y.phone is not null and p.phone = y.phone)
  limit 1;
$$;

revoke all on function public.resolve_login_key(text) from public;
grant execute on function public.resolve_login_key(text) to anon, authenticated;

-- ------------------------------------------------------------
-- 9. RLS
-- ------------------------------------------------------------
alter table public.profiles enable row level security;
alter table public.conversations enable row level security;
alter table public.conversation_members enable row level security;
alter table public.contacts enable row level security;
alter table public.messages enable row level security;
alter table public.stories enable row level security;

-- profiles: читать могут все авторизованные, менять — только свой профиль
drop policy if exists "profiles_select" on public.profiles;
create policy "profiles_select" on public.profiles
  for select to authenticated using (true);

drop policy if exists "profiles_insert_own" on public.profiles;
create policy "profiles_insert_own" on public.profiles
  for insert to authenticated with check (id = auth.uid());

drop policy if exists "profiles_update_own" on public.profiles;
create policy "profiles_update_own" on public.profiles
  for update to authenticated using (id = auth.uid()) with check (id = auth.uid());

-- conversations: видят только участники
drop policy if exists "conversations_select_member" on public.conversations;
create policy "conversations_select_member" on public.conversations
  for select to authenticated using (
    exists (select 1 from public.conversation_members m
            where m.conversation_id = id and m.user_id = auth.uid())
  );

drop policy if exists "conversations_insert_authenticated" on public.conversations;
create policy "conversations_insert_authenticated" on public.conversations
  for insert to authenticated with check (admin_id is null or admin_id = auth.uid());

drop policy if exists "conversations_update_admin" on public.conversations;
create policy "conversations_update_admin" on public.conversations
  for update to authenticated using (
    exists (select 1 from public.conversation_members m
            where m.conversation_id = id and m.user_id = auth.uid())
  );

-- conversation_members
-- Вспомогательная функция обходит RLS, чтобы политика не ссылалась на саму
-- таблицу (иначе Postgres выдаёт "infinite recursion detected in policy").
create or replace function public.is_conversation_member(conversation uuid)
returns boolean
language sql
security definer
set search_path = public
stable
as $$
  select exists (
    select 1 from public.conversation_members m
    where m.conversation_id = conversation and m.user_id = auth.uid()
  );
$$;

grant execute on function public.is_conversation_member(uuid) to authenticated;

-- Проверяет, заблокировал ли кто-то из собеседников отправителя.
-- security definer нужен, чтобы политика RLS видела чужие строки contacts.
create or replace function public.is_sender_blocked(conversation uuid, sender uuid)
returns boolean
language sql
security definer
set search_path = public
stable
as $$
  select exists (
    select 1
    from public.contacts c
    join public.conversation_members owner
      on owner.conversation_id = c.conversation_id and owner.user_id = c.owner_id
    join public.conversation_members peer
      on peer.conversation_id = c.conversation_id and peer.user_id = sender
    where c.conversation_id = conversation
      and c.owner_id <> sender
      and c.peer_id = sender
      and c.blocked = true
  );
$$;

revoke all on function public.is_sender_blocked(uuid, uuid) from public;
grant execute on function public.is_sender_blocked(uuid, uuid) to authenticated;

drop policy if exists "members_select" on public.conversation_members;
create policy "members_select" on public.conversation_members
  for select to authenticated using (public.is_conversation_member(conversation_id));

drop policy if exists "members_insert_self" on public.conversation_members;
create policy "members_insert_self" on public.conversation_members
  for insert to authenticated with check (user_id = auth.uid());

-- contacts: только владелец
drop policy if exists "contacts_select_own" on public.contacts;
create policy "contacts_select_own" on public.contacts
  for select to authenticated using (owner_id = auth.uid());

drop policy if exists "contacts_insert_own" on public.contacts;
create policy "contacts_insert_own" on public.contacts
  for insert to authenticated with check (owner_id = auth.uid());

drop policy if exists "contacts_update_own" on public.contacts;
create policy "contacts_update_own" on public.contacts
  for update to authenticated using (owner_id = auth.uid()) with check (owner_id = auth.uid());

drop policy if exists "contacts_delete_own" on public.contacts;
create policy "contacts_delete_own" on public.contacts
  for delete to authenticated using (owner_id = auth.uid());

-- messages: только участники диалога
drop policy if exists "messages_select_member" on public.messages;
create policy "messages_select_member" on public.messages
  for select to authenticated using (
    exists (select 1 from public.conversation_members m
            where m.conversation_id = conversation_id and m.user_id = auth.uid())
  );

drop policy if exists "messages_insert_member" on public.messages;
create policy "messages_insert_member" on public.messages
  for insert to authenticated with check (
    sender_id = auth.uid() and
    exists (select 1 from public.conversation_members m
            where m.conversation_id = conversation_id and m.user_id = auth.uid()) and
    not public.is_sender_blocked(conversation_id, auth.uid())
  );

drop policy if exists "messages_update_member" on public.messages;
create policy "messages_update_member" on public.messages
  for update to authenticated using (
    exists (select 1 from public.conversation_members m
            where m.conversation_id = conversation_id and m.user_id = auth.uid())
  );

drop policy if exists "messages_delete_sender" on public.messages;
create policy "messages_delete_sender" on public.messages
  for delete to authenticated using (sender_id = auth.uid());

-- stories: читают все авторизованные, пишут/удаляют только свои
-- stories: story is visible only to its author and the author's contacts
-- (users the author added to their own contact list). security definer reads
-- contacts bypassing contacts_select_own RLS.
create or replace function public.can_view_story(author uuid)
returns boolean
language sql
security definer
set search_path = public
stable
as $$
  select auth.uid() = author or exists (
    select 1 from public.contacts c
    where c.owner_id = author
      and c.peer_id = auth.uid()
      and c.is_group = false
  );
$$;

revoke all on function public.can_view_story(uuid) from public;
grant execute on function public.can_view_story(uuid) to authenticated;

drop policy if exists "stories_select" on public.stories;
create policy "stories_select" on public.stories
  for select to authenticated using (public.can_view_story(user_id));

drop policy if exists "stories_insert_own" on public.stories;
create policy "stories_insert_own" on public.stories
  for insert to authenticated with check (user_id = auth.uid());

drop policy if exists "stories_delete_own" on public.stories;
create policy "stories_delete_own" on public.stories
  for delete to authenticated using (user_id = auth.uid());

-- call_signals: отправитель пишет только от своего имени, читать и удалять
-- сигналы могут только отправитель и получатель.
alter table public.call_signals enable row level security;

drop policy if exists "call_signals_select" on public.call_signals;
create policy "call_signals_select" on public.call_signals
  for select to authenticated using (to_id = auth.uid() or from_id = auth.uid());

drop policy if exists "call_signals_insert" on public.call_signals;
create policy "call_signals_insert" on public.call_signals
  for insert to authenticated with check (from_id = auth.uid());

drop policy if exists "call_signals_delete" on public.call_signals;
create policy "call_signals_delete" on public.call_signals
  for delete to authenticated using (from_id = auth.uid() or to_id = auth.uid());

-- ------------------------------------------------------------
-- 10. Realtime
-- ------------------------------------------------------------
do $$
begin
  if not exists (select 1 from pg_publication_tables
                 where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'messages') then
    alter publication supabase_realtime add table public.messages;
  end if;
  if not exists (select 1 from pg_publication_tables
                 where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'contacts') then
    alter publication supabase_realtime add table public.contacts;
  end if;
  if not exists (select 1 from pg_publication_tables
                 where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'conversation_members') then
    alter publication supabase_realtime add table public.conversation_members;
  end if;
  if not exists (select 1 from pg_publication_tables
                 where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'stories') then
    alter publication supabase_realtime add table public.stories;
  end if;
  if not exists (select 1 from pg_publication_tables
                 where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'call_signals') then
    alter publication supabase_realtime add table public.call_signals;
  end if;
  if not exists (select 1 from pg_publication_tables
                 where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'profiles') then
    alter publication supabase_realtime add table public.profiles;
  end if;
end;
$$;

-- ------------------------------------------------------------
-- 11. Storage для вложений (фото, видео, файлы)
-- ------------------------------------------------------------
insert into storage.buckets (id, name, public)
values ('media', 'media', true)
on conflict (id) do update set public = true;

drop policy if exists "media_public_read" on storage.objects;
create policy "media_public_read" on storage.objects
  for select using (bucket_id = 'media');

drop policy if exists "media_authenticated_upload" on storage.objects;
create policy "media_authenticated_upload" on storage.objects
  for insert to authenticated with check (bucket_id = 'media');

drop policy if exists "media_owner_delete" on storage.objects;
create policy "media_owner_delete" on storage.objects
  for delete to authenticated using (bucket_id = 'media' and owner = auth.uid());
