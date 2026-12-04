begin;

create table public.geiot_importacoes (
  id uuid primary key default gen_random_uuid(),
  arquivo text not null,
  exportado_em timestamptz not null,
  total integer not null check (total between 1 and 100000),
  criado_em timestamptz not null default now(),
  aplicado_em timestamptz,
  resumo jsonb,
  versao_previa bigint
);

create table public.geiot_pendentes (
  importacao uuid not null references public.geiot_importacoes on delete cascade,
  oid text not null check (oid ~ '^[1-9][0-9]{0,29}$'),
  dados jsonb not null,
  primary key (importacao, oid)
);

create table public.geiot_ocorrencias (
  oid text primary key,
  dados jsonb not null,
  exportado_em timestamptz not null,
  importacao uuid not null references public.geiot_importacoes
);

create index geiot_ocorrencias_criacao_idx
  on public.geiot_ocorrencias ((dados->>8) desc nulls last, oid);

create table public.geiot_estado (
  id boolean primary key default true check (id),
  versao bigint not null default 0
);
insert into public.geiot_estado default values;

create table public.geiot_tentativas (
  origem text primary key,
  inicio timestamptz not null,
  total integer not null
);

alter table public.geiot_importacoes enable row level security;
alter table public.geiot_pendentes enable row level security;
alter table public.geiot_ocorrencias enable row level security;
alter table public.geiot_estado enable row level security;
alter table public.geiot_tentativas enable row level security;
revoke all on public.geiot_importacoes, public.geiot_pendentes, public.geiot_ocorrencias,
  public.geiot_estado, public.geiot_tentativas from public, anon, authenticated;
grant select, insert, update, delete on public.geiot_importacoes, public.geiot_pendentes,
  public.geiot_ocorrencias, public.geiot_estado, public.geiot_tentativas to service_role;

create function public.geiot_portal(acao text, entrada jsonb)
returns jsonb language plpgsql set search_path = '' as $$
declare
  lote public.geiot_importacoes;
  revisao bigint;
  comparacao jsonb;
  tentativas integer;
begin
  if acao = 'login' then
    delete from public.geiot_tentativas where inicio < now() - interval '1 hour';
    insert into public.geiot_tentativas as t values (entrada->>'origem', now(), 1)
    on conflict (origem) do update
      set inicio = case when t.inicio < now() - interval '15 minutes' then now() else t.inicio end,
          total = case when t.inicio < now() - interval '15 minutes' then 1 else t.total + 1 end
    returning total into tentativas;
    return to_jsonb(tentativas <= 10);
  end if;

  if acao = 'painel' then
    return jsonb_build_object(
      'total', (select count(*) from public.geiot_ocorrencias),
      'atualizado', (select max(aplicado_em) from public.geiot_importacoes),
      'ocorrencias', (
        select coalesce(jsonb_agg(to_jsonb(item) order by item.data desc nulls last, item.oid), '[]')
        from (
          select oid, dados->>0 as numero, dados->>1 as status, dados->>2 as tipo,
            dados->>8 as data, dados->>10 as criador, dados->>11 as acionador
          from public.geiot_ocorrencias
          order by dados->>8 desc nulls last, oid limit 25
        ) item
      )
    );
  end if;

  if acao = 'historico' then
    return coalesce((
      select jsonb_agg(to_jsonb(item) order by aplicado_em desc)
      from (
        select arquivo, exportado_em, aplicado_em, resumo
        from public.geiot_importacoes where aplicado_em is not null
        order by aplicado_em desc limit 20
      ) item
    ), '[]');
  end if;

  if acao = 'iniciar' then
    delete from public.geiot_importacoes where aplicado_em is null
      and criado_em < now() - interval '1 day';
    insert into public.geiot_importacoes (arquivo, exportado_em, total)
    values (entrada->>'arquivo', (entrada->>'exportado')::timestamptz, (entrada->>'total')::integer)
    returning * into lote;
    return jsonb_build_object('id', lote.id);
  end if;

  select * into lote from public.geiot_importacoes
  where id = (entrada->>'id')::uuid for update;
  if not found then
    raise exception 'Importação não encontrada.';
  end if;
  if lote.aplicado_em is not null then
    return lote.resumo;
  end if;

  if acao = 'lote' then
    if lote.versao_previa is not null then
      raise exception 'A prévia já foi calculada para este envio.';
    end if;
    insert into public.geiot_pendentes as destino (importacao, oid, dados)
    select lote.id, item->>18, item from jsonb_array_elements(entrada->'linhas') as item
    on conflict (importacao, oid) do update set dados = excluded.dados
    where destino.dados = excluded.dados;
    if (select count(*) from public.geiot_pendentes where importacao = lote.id) > lote.total then
      raise exception 'O envio excedeu a quantidade de registros informada.';
    end if;
    return '{}'::jsonb;
  end if;

  if acao not in ('previa', 'confirmar') then
    raise exception 'Ação inválida.';
  end if;
  if (select count(*) from public.geiot_pendentes where importacao = lote.id) <> lote.total then
    raise exception 'Envio incompleto ou com OIDs duplicados.';
  end if;

  select versao into revisao from public.geiot_estado where id for update;
  select jsonb_build_object(
    'novos', count(*) filter (where c.oid is null),
    'alterados', count(*) filter (where c.oid is not null and p.dados <> c.dados
      and lote.exportado_em > c.exportado_em),
    'status', count(*) filter (where c.oid is not null and (p.dados->>1 is distinct from c.dados->>1)
      and lote.exportado_em > c.exportado_em),
    'finalizados', count(*) filter (where c.oid is not null and lote.exportado_em > c.exportado_em
      and lower(trim(p.dados->>1)) = 'finalizado'
      and (lower(trim(c.dados->>1)) is distinct from 'finalizado')),
    'deixaramFinalizado', count(*) filter (where c.oid is not null and lote.exportado_em > c.exportado_em
      and lower(trim(c.dados->>1)) = 'finalizado'
      and (lower(trim(p.dados->>1)) is distinct from 'finalizado')),
    'semAlteracao', count(*) filter (where p.dados = c.dados),
    'antigos', count(*) filter (where p.dados <> c.dados and lote.exportado_em < c.exportado_em),
    'conflitos', count(*) filter (where p.dados <> c.dados and lote.exportado_em = c.exportado_em)
  ) into comparacao
  from public.geiot_pendentes p left join public.geiot_ocorrencias c using (oid)
  where p.importacao = lote.id;

  if acao = 'previa' then
    update public.geiot_importacoes set versao_previa = revisao where id = lote.id;
    return comparacao;
  end if;
  if lote.versao_previa is distinct from revisao then
    raise exception 'A base foi atualizada. Recalcule a prévia antes de confirmar.';
  end if;
  if (comparacao->>'conflitos')::integer > 0 then
    raise exception 'Há registros divergentes com a mesma data e hora de exportação.';
  end if;

  insert into public.geiot_ocorrencias as atual (oid, dados, exportado_em, importacao)
  select oid, dados, lote.exportado_em, lote.id from public.geiot_pendentes where importacao = lote.id
  on conflict (oid) do update
    set dados = excluded.dados, exportado_em = excluded.exportado_em, importacao = excluded.importacao
    where excluded.exportado_em > atual.exportado_em;

  update public.geiot_importacoes set aplicado_em = now(), resumo = comparacao where id = lote.id;
  delete from public.geiot_pendentes where importacao = lote.id;
  update public.geiot_estado set versao = versao + 1 where id;
  return comparacao;
end;
$$;

revoke all on function public.geiot_portal(text, jsonb) from public, anon, authenticated;
grant execute on function public.geiot_portal(text, jsonb) to service_role;
commit;
