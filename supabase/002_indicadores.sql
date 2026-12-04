begin;

create or replace function public.geiot_valor_dimensao(valor text)
returns text language sql immutable set search_path = '' as $$
  select coalesce(nullif(btrim(valor), ''), '__SEM_INFORMACAO__');
$$;

create or replace function public.geiot_label_dimensao(valor text)
returns text language sql immutable set search_path = '' as $$
  select case when valor = '__SEM_INFORMACAO__' then 'Sem informação' else valor end;
$$;

-- Classificação explícita e centralizada de status para a proporção Finalizado vs. Em aberto.
-- Apenas "Finalizado" entra como finalizado e "Executando" como em aberto;
-- "Cancelado", campos vazios e eventuais novos status sem classificação ficam fora desse cálculo ("excluido").
create or replace function public.geiot_classificar_status(valor text)
returns text language sql immutable set search_path = '' as $$
  select case
    when valor is null or btrim(valor) = '' then 'excluido'
    when lower(btrim(valor)) = 'finalizado' then 'finalizado'
    when lower(btrim(valor)) = 'executando' then 'em_aberto'
    else 'excluido'
  end;
$$;

create index if not exists geiot_ocorrencias_status_idx
  on public.geiot_ocorrencias (nullif(btrim(dados->>1), ''));

create index if not exists geiot_ocorrencias_tipo_idx
  on public.geiot_ocorrencias (public.geiot_valor_dimensao(dados->>2));

create index if not exists geiot_ocorrencias_subtipo_idx
  on public.geiot_ocorrencias (public.geiot_valor_dimensao(dados->>3));

create index if not exists geiot_ocorrencias_area_idx
  on public.geiot_ocorrencias (public.geiot_valor_dimensao(dados->>5));

create index if not exists geiot_ocorrencias_motivo_idx
  on public.geiot_ocorrencias (public.geiot_valor_dimensao(dados->>15));

create or replace function public.geiot_portal(acao text, entrada jsonb)
returns jsonb language plpgsql set search_path = '' as $$
declare
  lote public.geiot_importacoes;
  revisao bigint;
  comparacao jsonb;
  tentativas integer;
  d_ini date;
  d_fim date;
  ts_ini timestamptz;
  ts_fim_excl timestamptz;
  f_tipo text;
  f_subtipo text;
  f_statuses text[];
  f_area text;
  f_motivo text;
  req_pagina integer;
  req_tamanho integer;
  total_base bigint;
  total_filtrado bigint;
  total_paginas integer;
  pagina_efetiva integer;
  ultima_atualizacao timestamptz;
  ocorrencias_json jsonb;
  graficos_json jsonb;
  opcoes_json jsonb;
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
    d_ini := nullif(btrim(coalesce(entrada->>'dataInicio', '')), '')::date;
    d_fim := nullif(btrim(coalesce(entrada->>'dataFim', '')), '')::date;
    if d_ini is not null and d_fim is not null and d_ini > d_fim then
      raise exception 'A data inicial não pode ser posterior à data final.';
    end if;
    if d_ini is not null and d_fim is not null then
      ts_ini := (to_char(d_ini, 'YYYY-MM-DD') || 'T00:00:00-03:00')::timestamptz;
      ts_fim_excl := (to_char(d_fim + 1, 'YYYY-MM-DD') || 'T00:00:00-03:00')::timestamptz;
    elsif d_ini is not null then
      ts_ini := (to_char(d_ini, 'YYYY-MM-DD') || 'T00:00:00-03:00')::timestamptz;
      ts_fim_excl := (to_char(d_ini + 1, 'YYYY-MM-DD') || 'T00:00:00-03:00')::timestamptz;
    elsif d_fim is not null then
      ts_ini := (to_char(d_fim, 'YYYY-MM-DD') || 'T00:00:00-03:00')::timestamptz;
      ts_fim_excl := (to_char(d_fim + 1, 'YYYY-MM-DD') || 'T00:00:00-03:00')::timestamptz;
    end if;

    f_tipo := nullif(btrim(coalesce(entrada->>'tipo', '')), '');
    f_subtipo := nullif(btrim(coalesce(entrada->>'subtipo', '')), '');
    if jsonb_typeof(entrada->'statuses') = 'array' and jsonb_array_length(entrada->'statuses') > 0 then
      f_statuses := array(select jsonb_array_elements_text(entrada->'statuses'));
    else
      f_statuses := null;
    end if;
    f_area := nullif(btrim(coalesce(entrada->>'area', '')), '');
    f_motivo := nullif(btrim(coalesce(entrada->>'motivo', '')), '');
    req_pagina := greatest(1, coalesce(nullif(entrada->>'pagina', '')::integer, 1));
    req_tamanho := least(100, greatest(1, coalesce(nullif(entrada->>'tamanho', '')::integer, 25)));

    select count(*) into total_base from public.geiot_ocorrencias;
    select max(aplicado_em) into ultima_atualizacao from public.geiot_importacoes;

    select count(*)
    into total_filtrado
    from public.geiot_ocorrencias o
    where (ts_ini is null or ((o.dados->>8)::timestamptz >= ts_ini and (o.dados->>8)::timestamptz < ts_fim_excl))
      and (f_tipo is null or public.geiot_valor_dimensao(o.dados->>2) = f_tipo)
      and (f_subtipo is null or public.geiot_valor_dimensao(o.dados->>3) = f_subtipo)
      and (f_statuses is null or nullif(btrim(o.dados->>1), '') = any(f_statuses))
      and (f_area is null or public.geiot_valor_dimensao(o.dados->>5) = f_area)
      and (f_motivo is null or public.geiot_valor_dimensao(o.dados->>15) = f_motivo);

    total_paginas := greatest(1, ceil(total_filtrado::numeric / req_tamanho)::integer);
    pagina_efetiva := least(req_pagina, total_paginas);

    select coalesce(jsonb_agg(to_jsonb(item) order by item.data desc nulls last, item.oid), '[]'::jsonb)
    into ocorrencias_json
    from (
      select
        o.oid,
        o.dados->>0 as numero,
        o.dados->>8 as data,
        o.dados->>2 as tipo,
        o.dados->>3 as subtipo,
        o.dados->>1 as status,
        o.dados->>5 as area,
        o.dados->>15 as motivo,
        o.dados->>10 as criador,
        o.dados->>11 as acionador
      from public.geiot_ocorrencias o
      where (ts_ini is null or ((o.dados->>8)::timestamptz >= ts_ini and (o.dados->>8)::timestamptz < ts_fim_excl))
        and (f_tipo is null or public.geiot_valor_dimensao(o.dados->>2) = f_tipo)
        and (f_subtipo is null or public.geiot_valor_dimensao(o.dados->>3) = f_subtipo)
        and (f_statuses is null or nullif(btrim(o.dados->>1), '') = any(f_statuses))
        and (f_area is null or public.geiot_valor_dimensao(o.dados->>5) = f_area)
        and (f_motivo is null or public.geiot_valor_dimensao(o.dados->>15) = f_motivo)
      order by o.dados->>8 desc nulls last, o.oid
      limit req_tamanho
      offset (pagina_efetiva - 1) * req_tamanho
    ) item;

    with filtradas as (
      select
        nullif(btrim(o.dados->>1), '') as status_val,
        public.geiot_valor_dimensao(o.dados->>2) as tipo_val,
        public.geiot_valor_dimensao(o.dados->>3) as subtipo_val,
        public.geiot_valor_dimensao(o.dados->>15) as motivo_val
      from public.geiot_ocorrencias o
      where (ts_ini is null or ((o.dados->>8)::timestamptz >= ts_ini and (o.dados->>8)::timestamptz < ts_fim_excl))
        and (f_tipo is null or public.geiot_valor_dimensao(o.dados->>2) = f_tipo)
        and (f_subtipo is null or public.geiot_valor_dimensao(o.dados->>3) = f_subtipo)
        and (f_statuses is null or nullif(btrim(o.dados->>1), '') = any(f_statuses))
        and (f_area is null or public.geiot_valor_dimensao(o.dados->>5) = f_area)
        and (f_motivo is null or public.geiot_valor_dimensao(o.dados->>15) = f_motivo)
    )
    select jsonb_build_object(
      'porTipo', coalesce((
        select jsonb_agg(jsonb_build_object(
          'valor', g.val,
          'label', public.geiot_label_dimensao(g.val),
          'total', g.qtd
        ) order by g.qtd desc, (g.val = '__SEM_INFORMACAO__'), public.geiot_label_dimensao(g.val))
        from (select tipo_val as val, count(*) as qtd from filtradas group by tipo_val) g
      ), '[]'::jsonb),
      'porMotivo', coalesce((
        select jsonb_agg(jsonb_build_object(
          'valor', g.val,
          'label', public.geiot_label_dimensao(g.val),
          'total', g.qtd
        ) order by g.qtd desc, (g.val = '__SEM_INFORMACAO__'), public.geiot_label_dimensao(g.val))
        from (select motivo_val as val, count(*) as qtd from filtradas group by motivo_val) g
      ), '[]'::jsonb),
      'porSubtipo', coalesce((
        select jsonb_agg(jsonb_build_object(
          'valor', g.val,
          'label', public.geiot_label_dimensao(g.val),
          'total', g.qtd
        ) order by g.qtd desc, (g.val = '__SEM_INFORMACAO__'), public.geiot_label_dimensao(g.val))
        from (select subtipo_val as val, count(*) as qtd from filtradas group by subtipo_val) g
      ), '[]'::jsonb),
      'proporcao', (
        select jsonb_build_object(
          'finalizado', count(*) filter (where public.geiot_classificar_status(status_val) = 'finalizado'),
          'emAberto', count(*) filter (where public.geiot_classificar_status(status_val) = 'em_aberto'),
          'excluidos', count(*) filter (where public.geiot_classificar_status(status_val) = 'excluido')
        )
        from filtradas
      )
    ) into graficos_json;

    with base_dim as (
      select distinct
        nullif(btrim(dados->>1), '') as status_val,
        public.geiot_valor_dimensao(dados->>2) as tipo_val,
        public.geiot_valor_dimensao(dados->>3) as subtipo_val,
        public.geiot_valor_dimensao(dados->>5) as area_val,
        public.geiot_valor_dimensao(dados->>15) as motivo_val
      from public.geiot_ocorrencias
    )
    select jsonb_build_object(
      'tipos', coalesce((
        select jsonb_agg(jsonb_build_object('valor', v, 'label', public.geiot_label_dimensao(v))
          order by (v = '__SEM_INFORMACAO__'), public.geiot_label_dimensao(v))
        from (select distinct tipo_val as v from base_dim) t
      ), '[]'::jsonb),
      'subtipos', coalesce((
        select jsonb_agg(jsonb_build_object('valor', v, 'label', public.geiot_label_dimensao(v))
          order by (v = '__SEM_INFORMACAO__'), public.geiot_label_dimensao(v))
        from (select distinct subtipo_val as v from base_dim) s
      ), '[]'::jsonb),
      'subtiposPorTipo', coalesce((
        select jsonb_object_agg(t.tipo_val, t.itens)
        from (
          select
            p.tipo_val,
            jsonb_agg(jsonb_build_object('valor', p.subtipo_val, 'label', public.geiot_label_dimensao(p.subtipo_val))
              order by (p.subtipo_val = '__SEM_INFORMACAO__'), public.geiot_label_dimensao(p.subtipo_val)) as itens
          from (select distinct tipo_val, subtipo_val from base_dim) p
          group by p.tipo_val
        ) t
      ), '{}'::jsonb),
      'statuses', coalesce((
        select jsonb_agg(jsonb_build_object(
          'valor', v,
          'label', v,
          'categoria', public.geiot_classificar_status(v)
        ) order by v)
        from (select distinct status_val as v from base_dim where status_val is not null) st
      ), '[]'::jsonb),
      'areas', coalesce((
        select jsonb_agg(jsonb_build_object('valor', v, 'label', public.geiot_label_dimensao(v))
          order by (v = '__SEM_INFORMACAO__'), public.geiot_label_dimensao(v))
        from (select distinct area_val as v from base_dim) a
      ), '[]'::jsonb),
      'motivos', coalesce((
        select jsonb_agg(jsonb_build_object('valor', v, 'label', public.geiot_label_dimensao(v))
          order by (v = '__SEM_INFORMACAO__'), public.geiot_label_dimensao(v))
        from (select distinct motivo_val as v from base_dim) m
      ), '[]'::jsonb)
    ) into opcoes_json;

    return jsonb_build_object(
      'total', total_base,
      'totalFiltrado', total_filtrado,
      'atualizado', ultima_atualizacao,
      'pagina', pagina_efetiva,
      'tamanhoPagina', req_tamanho,
      'totalPaginas', total_paginas,
      'ocorrencias', ocorrencias_json,
      'graficos', graficos_json,
      'opcoes', opcoes_json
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

revoke all on function public.geiot_valor_dimensao(text) from public, anon, authenticated;
revoke all on function public.geiot_label_dimensao(text) from public, anon, authenticated;
revoke all on function public.geiot_classificar_status(text) from public, anon, authenticated;
revoke all on function public.geiot_portal(text, jsonb) from public, anon, authenticated;

grant execute on function public.geiot_valor_dimensao(text) to service_role;
grant execute on function public.geiot_label_dimensao(text) to service_role;
grant execute on function public.geiot_classificar_status(text) to service_role;
grant execute on function public.geiot_portal(text, jsonb) to service_role;

commit;
