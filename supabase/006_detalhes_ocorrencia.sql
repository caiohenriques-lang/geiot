begin;

create or replace function public.geiot_ocorrencia_detalhes(p_oid text)
returns jsonb
language sql
stable
set search_path = ''
as $$
  select jsonb_build_object(
    'valores', (select dados from public.geiot_ocorrencias where oid = p_oid)
  );
$$;

revoke all on function public.geiot_ocorrencia_detalhes(text) from public, anon, authenticated;
grant execute on function public.geiot_ocorrencia_detalhes(text) to service_role;

commit;
