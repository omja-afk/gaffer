-- GAFFER cloud saves — run this once in your Supabase project's SQL editor.
--
-- One table, one policy. Every career is owned by the account that uploaded it,
-- and row-level security is what keeps it private: the anon key the game ships
-- to the browser can only ever reach rows where user_id = the signed-in user.

create table if not exists public.gaffer_saves (
  id          text        not null,
  user_id     uuid        not null default auth.uid()
                          references auth.users (id) on delete cascade,
  edition     text        not null,
  club        text,
  manager     text,
  season      text,
  day         integer     not null default 0,
  encoding    text        not null default 'json'
                          check (encoding in ('json', 'gzip')),
  bytes       integer     not null default 0,
  -- The career itself: gzipped and base64'd by the browser, so text rather than
  -- jsonb. Nothing in here is ever queried by field.
  data        text        not null,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  primary key (user_id, id)
);

-- The save list is "my careers, newest first", which is this index exactly.
create index if not exists gaffer_saves_recent
  on public.gaffer_saves (user_id, updated_at desc);

alter table public.gaffer_saves enable row level security;

drop policy if exists "gaffer_saves are private to their owner" on public.gaffer_saves;
create policy "gaffer_saves are private to their owner"
  on public.gaffer_saves
  for all
  to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

-- Keep one account from filling the project: 40 careers is far more than anyone
-- plays, and the limit fails the upload rather than silently dropping a save.
create or replace function public.gaffer_saves_cap()
returns trigger
language plpgsql
security definer
set search_path = public, pg_catalog
as $$
begin
  if tg_op = 'INSERT'
     and (select count(*) from public.gaffer_saves where user_id = new.user_id) >= 40 then
    raise exception 'You already have 40 careers in the cloud. Delete one first.';
  end if;
  return new;
end;
$$;

drop trigger if exists gaffer_saves_cap_trg on public.gaffer_saves;
create trigger gaffer_saves_cap_trg
  before insert on public.gaffer_saves
  for each row execute function public.gaffer_saves_cap();
