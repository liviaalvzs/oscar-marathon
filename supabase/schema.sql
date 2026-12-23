-- Rode no Supabase: SQL Editor > New query > colar > Run.
-- O banco guarda só o que cada pessoa viu. A lista de filmes fica em public/dados.json.
create table public.vistos (
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  filme_id text not null check (char_length(filme_id) between 1 and 120),
  visto_em timestamptz not null default now(),
  primary key (user_id, filme_id)
);

alter table public.vistos enable row level security;

create policy "cada pessoa le as proprias marcacoes" on public.vistos
  for select to authenticated using (user_id = (select auth.uid()));
create policy "cada pessoa marca para si" on public.vistos
  for insert to authenticated with check (user_id = (select auth.uid()));
create policy "cada pessoa desmarca as proprias" on public.vistos
  for delete to authenticated using (user_id = (select auth.uid()));

revoke all on public.vistos from anon, authenticated;
grant select, insert, delete on public.vistos to authenticated;
