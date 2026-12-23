-- Prova que uma conta não vê nem altera as marcações da outra.
-- Termina sempre com o erro "RESULTADO ...": é ele que desfaz tudo, sem deixar contas nem marcações.
do $$
declare
  a uuid := gen_random_uuid();
  b uuid := gen_random_uuid();
  ve_a int; ve_b int; apagou int; forjou text := 'bloqueado'; alterou text := 'bloqueado'; anonimo text := 'bloqueado';
begin
  insert into auth.users (id) values (a), (b);
  set local role authenticated;
  perform set_config('request.jwt.claims', json_build_object('sub', a, 'role', 'authenticated')::text, true);
  insert into public.vistos (filme_id) values ('teste-a');
  select count(*) into ve_a from public.vistos;
  perform set_config('request.jwt.claims', json_build_object('sub', b, 'role', 'authenticated')::text, true);
  select count(*) into ve_b from public.vistos;
  delete from public.vistos where filme_id = 'teste-a';
  get diagnostics apagou = row_count;
  begin insert into public.vistos (user_id, filme_id) values (a, 'forjado'); forjou := 'FALHOU'; exception when insufficient_privilege then null; end;
  begin update public.vistos set filme_id = 'x'; alterou := 'FALHOU'; exception when insufficient_privilege then null; end;
  set local role anon;
  begin perform 1 from public.vistos; anonimo := 'FALHOU'; exception when insufficient_privilege then null; end;
  raise exception 'RESULTADO: A ve % (esperado 1), B ve % (esperado 0), B apagou % (esperado 0), B grava como A: %, alterar: %, sem login: %', ve_a, ve_b, apagou, forjou, alterou, anonimo;
end $$;
