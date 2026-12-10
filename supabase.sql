-- Kritzel-Riff: the table for the animals and who may do what with it.
-- Run once in your Supabase project: SQL Editor > New query > paste all of this > Run.
-- Also needed: Authentication > Sign In / Providers > "Allow anonymous sign-ins" switched on,
-- and your Verwalter code (see ANLEITUNG.md, step 1.3); it is never written into this file.

create table if not exists public.tiere (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(name) between 1 and 24),
  -- the cut-out drawing as a data URL (WebP or PNG)
  img text not null check (img ~ '^data:image/(png|webp);base64,' and octet_length(img) < 200000),
  face smallint not null default 1 check (face in (-1, 1)),
  move text not null default 'swim',
  home smallint not null default -1 check (home between -1 and 5),
  born bigint not null,
  -- a recorded call (mu-law audio as a data URL) and the painted rig, both optional
  snd text check (snd is null or (snd ~ '^data:audio/basic;rate=[0-9]{4,5};base64,' and octet_length(snd) < 70000)),
  rig text check (rig is null or rig ~ '^[A-Za-z0-9+/]{768}$'),
  -- who drew it, typed in by hand (optional, no login), and when the animal was last changed (ms, 0 = never)
  von text check (von is null or char_length(von) <= 30),
  ed bigint not null default 0,
  -- its character (empty: the page picks one from the id)
  trait text check (trait is null or trait in ('curious', 'shy', 'playful', 'calm')),
  -- a part of a siphonophore: the id of its first part (several people build one together)
  kette text check (kette is null or char_length(kette) <= 64),
  -- who added it: the anonymous sign-in of that browser
  owner uuid not null default auth.uid() references auth.users (id) on delete cascade,
  created_at timestamptz not null default now()
);
create index if not exists tiere_born on public.tiere (born desc);
-- for a reef set up with an older version of this file
alter table public.tiere add column if not exists von text check (von is null or char_length(von) <= 30);
alter table public.tiere add column if not exists ed bigint not null default 0;
alter table public.tiere add column if not exists trait text check (trait is null or trait in ('curious', 'shy', 'playful', 'calm'));
alter table public.tiere add column if not exists kette text check (kette is null or char_length(kette) <= 64);
-- the ways to move: swim, float, crawl, moray (eel), siphonophore (chain), pufferfish (puff), school
alter table public.tiere drop constraint if exists tiere_move_check;
alter table public.tiere add constraint tiere_move_check check (move in ('swim', 'float', 'crawl', 'eel', 'chain', 'puff', 'school'));

alter table public.tiere enable row level security;

-- everyone who opens the reef sees every animal
drop policy if exists "alle sehen" on public.tiere;
create policy "alle sehen" on public.tiere for select to anon, authenticated using (true);

-- whoever runs the reef: browsers unlocked with the owner's code (button "Freischalten" in the list of animals)
create table if not exists public.riff_verwalter (
  uid uuid primary key references auth.users (id) on delete cascade,
  seit timestamptz not null default now()
);
alter table public.riff_verwalter enable row level security;
drop policy if exists "sich selbst sehen" on public.riff_verwalter;
create policy "sich selbst sehen" on public.riff_verwalter for select to authenticated using (uid = auth.uid());

-- the owner's code, stored only as a hash; no rule lets the page read this table
create table if not exists public.riff_geheim (
  id int primary key default 1 check (id = 1),
  code_hash text not null
);
alter table public.riff_geheim enable row level security;

-- the right code makes this browser a Verwalter
create or replace function public.riff_verwalter_werden(code text) returns boolean
language plpgsql security definer set search_path = public, extensions as $$
begin
  if auth.uid() is null then return false; end if;
  if exists (select 1 from public.riff_geheim g where g.code_hash = extensions.crypt(code, g.code_hash)) then
    insert into public.riff_verwalter (uid) values (auth.uid()) on conflict do nothing;
    return true;
  end if;
  return false;
end $$;
revoke all on function public.riff_verwalter_werden(text) from public, anon;
grant execute on function public.riff_verwalter_werden(text) to authenticated;

-- the Mitmach-Passwort (optional, see ANLEITUNG.md, step 1.4): while this table is empty, every browser may add
-- animals; once it holds a password, only browsers that typed it in once (or a Verwalter). Stored only as a hash.
create table if not exists public.riff_passwort (
  id int primary key default 1 check (id = 1),
  code_hash text not null
);
alter table public.riff_passwort enable row level security;
create table if not exists public.riff_mitglieder (
  uid uuid primary key references auth.users (id) on delete cascade,
  seit timestamptz not null default now()
);
alter table public.riff_mitglieder enable row level security;

-- the right password lets this browser add animals
create or replace function public.riff_beitreten(code text) returns boolean
language plpgsql security definer set search_path = public, extensions as $$
begin
  if auth.uid() is null then return false; end if;
  if not exists (select 1 from public.riff_passwort)
     or exists (select 1 from public.riff_passwort p where p.code_hash = extensions.crypt(code, p.code_hash)) then
    insert into public.riff_mitglieder (uid) values (auth.uid()) on conflict do nothing;
    return true;
  end if;
  return false;
end $$;
revoke all on function public.riff_beitreten(text) from public, anon;
grant execute on function public.riff_beitreten(text) to authenticated;

-- may this browser add animals?
create or replace function public.riff_darf_malen() returns boolean
language sql stable security definer set search_path = public as $$
  select auth.uid() is not null and (
    not exists (select 1 from public.riff_passwort)
    or exists (select 1 from public.riff_mitglieder m where m.uid = auth.uid())
    or exists (select 1 from public.riff_verwalter v where v.uid = auth.uid()));
$$;
revoke all on function public.riff_darf_malen() from public, anon;
grant execute on function public.riff_darf_malen() to authenticated;

-- every signed-in browser (anonymous counts) may add animals, as itself, once it knows the Mitmach-Passwort (if set)
drop policy if exists "eintragen" on public.tiere;
create policy "eintragen" on public.tiere for insert to authenticated with check (owner = auth.uid() and public.riff_darf_malen());

-- change your own animals; a Verwalter may change any. Only these columns: id, birth and owner stay as they are
drop policy if exists "aendern" on public.tiere;
create policy "aendern" on public.tiere for update to authenticated
  using (owner = auth.uid() or exists (select 1 from public.riff_verwalter v where v.uid = auth.uid()))
  with check (owner = auth.uid() or exists (select 1 from public.riff_verwalter v where v.uid = auth.uid()));
revoke update on public.tiere from anon, authenticated;
grant update (name, von, img, face, move, home, snd, rig, ed, trait) on public.tiere to authenticated;

-- newer Supabase projects no longer open new tables to the page by themselves: what the page may touch at all (the
-- rules above and below then decide which rows). riff_geheim, riff_passwort and riff_mitglieder stay closed.
grant usage on schema public to anon, authenticated;
grant select on public.tiere to anon, authenticated;
grant insert, delete on public.tiere to authenticated;
grant select on public.riff_verwalter to authenticated;

-- take back your own animals; a Verwalter may throw out any
drop policy if exists "eigene entfernen" on public.tiere;
drop policy if exists "entfernen" on public.tiere;
create policy "entfernen" on public.tiere for delete to authenticated
  using (owner = auth.uid() or exists (select 1 from public.riff_verwalter v where v.uid = auth.uid()));

-- new and changed animals show up at once in every open reef (without this the page still checks once a minute)
do $$ begin
  alter publication supabase_realtime add table public.tiere;
exception when duplicate_object then null;
end $$;
