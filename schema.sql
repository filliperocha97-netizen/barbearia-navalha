-- =====================================================================
--  BARBEARIA NAVALHA — Banco de dados (Supabase / PostgreSQL)
--  Cole este script inteiro no SQL Editor do Supabase e clique em RUN.
--  Pode ser executado de novo sem problemas (é idempotente).
-- =====================================================================

-- ---------------------------------------------------------------------
-- 1) TABELA PRINCIPAL
-- ---------------------------------------------------------------------
create table if not exists public.agendamentos (
  id                 uuid primary key default gen_random_uuid(),
  cliente_nome       text        not null,
  cliente_email      text        not null,
  cliente_telefone   text,
  servico            text        not null,
  profissional       text        not null,   -- 'jose' | 'marcelo' | 'bruninho'
  duracao_minutos    integer     not null,   -- 30 ou 60
  data_agendamento   date        not null,
  horario_inicio     time        not null,
  horarios_ocupados  text[]      not null,   -- ex.: {14:00} ou {14:00,14:30}
  created_at         timestamptz not null default now(),

  constraint ag_nome_ok     check (char_length(btrim(cliente_nome)) between 2 and 80),
  constraint ag_email_ok    check (cliente_email ~* '^[^@\s]+@[^@\s]+\.[^@\s]{2,}$'
                                   and char_length(cliente_email) <= 254),
  constraint ag_telefone_ok check (cliente_telefone is null or char_length(cliente_telefone) <= 20),
  constraint ag_servico_ok  check (servico in ('Corte de Cabelo','Corte de Barba','Corte de Cabelo e Barba')),
  constraint ag_prof_ok     check (profissional in ('jose','marcelo','bruninho')),
  constraint ag_duracao_ok  check (
        (servico = 'Corte de Cabelo e Barba' and duracao_minutos = 60)
     or (servico <> 'Corte de Cabelo e Barba' and duracao_minutos = 30))
);

create index if not exists ag_prof_data_idx on public.agendamentos (profissional, data_agendamento);
create index if not exists ag_email_idx     on public.agendamentos (lower(cliente_email));

-- ---------------------------------------------------------------------
-- 2) LISTA DE BARBEIROS COM ACESSO AO PAINEL
--    (só quem estiver aqui consegue listar e cancelar agendamentos)
-- ---------------------------------------------------------------------
create table if not exists public.barbeiros_admin (
  email text primary key
);
alter table public.barbeiros_admin enable row level security;
-- Sem nenhuma policy: ninguém lê ou altera esta tabela pela API pública.

create or replace function public.is_barbeiro()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.barbeiros_admin
    where lower(email) = lower(coalesce(auth.jwt() ->> 'email', ''))
  );
$$;

-- ---------------------------------------------------------------------
-- 3) TRAVA ANTI-CONFLITO + VALIDAÇÕES (rodam no banco, antes do INSERT)
--    * calcula horarios_ocupados no servidor (ignora o que o site enviar)
--    * usa um "lock" por barbeiro+data: se dois clientes confirmarem no
--      mesmo segundo, o segundo espera o primeiro terminar, enxerga o
--      horário já ocupado e é BLOQUEADO com o erro HORARIO_OCUPADO.
-- ---------------------------------------------------------------------
create or replace function public.trg_agendamento_antes_insert()
returns trigger
language plpgsql
security definer                -- precisa enxergar todos os agendamentos, mesmo para o cliente anônimo
set search_path = public
as $$
declare
  v_hoje      date := (now() at time zone 'America/Sao_Paulo')::date;
  v_agora     time := (now() at time zone 'America/Sao_Paulo')::time;
  v_dow       int;
  v_dias      int[];
  v_blocos    int;
  v_futuros   int;
  c_max_futuros constant int := 5;   -- limite de agendamentos futuros por e-mail
begin
  -- normalização
  new.cliente_nome    := btrim(new.cliente_nome);
  new.cliente_email   := lower(btrim(new.cliente_email));
  new.cliente_telefone := nullif(btrim(coalesce(new.cliente_telefone, '')), '');

  -- horário de funcionamento: 09:00 a 18:00, de 30 em 30 minutos
  if new.horario_inicio < time '09:00' or new.horario_inicio > time '18:00'
     or extract(minute from new.horario_inicio)::int not in (0, 30)
     or extract(second from new.horario_inicio) <> 0 then
    raise exception 'DADOS_INVALIDOS: horário fora do funcionamento (09:00 às 18:00, de 30 em 30 minutos).'
      using errcode = '22023';
  end if;

  -- datas: de hoje até 60 dias à frente
  if new.data_agendamento < v_hoje or new.data_agendamento > v_hoje + 60 then
    raise exception 'DADOS_INVALIDOS: data fora do período permitido.' using errcode = '22023';
  end if;
  if new.data_agendamento = v_hoje and new.horario_inicio <= v_agora then
    raise exception 'DADOS_INVALIDOS: este horário já passou.' using errcode = '22023';
  end if;

  -- segunda a sábado + dias de cada barbeiro (0 = domingo)
  v_dow  := extract(dow from new.data_agendamento)::int;
  v_dias := case new.profissional
              when 'jose'     then array[1,2,3,4,5]
              when 'marcelo'  then array[3,4,5,6]
              when 'bruninho' then array[1,2,4,6]
            end;
  if v_dow = 0 or not (v_dow = any (v_dias)) then
    raise exception 'DADOS_INVALIDOS: este barbeiro não atende neste dia.' using errcode = '22023';
  end if;

  -- blocos de 30 min ocupados, calculados aqui (60 min = bloco atual + seguinte)
  v_blocos := new.duracao_minutos / 30;
  new.horarios_ocupados := array(
    select to_char(new.horario_inicio + (g * interval '30 minutes'), 'HH24:MI')
    from generate_series(0, v_blocos - 1) as g
  );

  -- >>> TRAVA: serializa quem disputa o mesmo barbeiro + data <<<
  perform pg_advisory_xact_lock(hashtextextended(new.profissional || '|' || new.data_agendamento::text, 0));

  if exists (
    select 1 from public.agendamentos a
    where a.profissional = new.profissional
      and a.data_agendamento = new.data_agendamento
      and a.horarios_ocupados && new.horarios_ocupados     -- algum bloco em comum?
  ) then
    raise exception 'HORARIO_OCUPADO: Ops! Alguém acabou de reservar esse horário. Escolha outro horário disponível.'
      using errcode = '23505';
  end if;

  -- anti-abuso: limite de agendamentos futuros por e-mail
  select count(*) into v_futuros
  from public.agendamentos a
  where lower(a.cliente_email) = new.cliente_email
    and a.data_agendamento >= v_hoje;
  if v_futuros >= c_max_futuros then
    raise exception 'LIMITE_EMAIL: este e-mail já tem % agendamentos futuros.', c_max_futuros
      using errcode = '23514';
  end if;

  return new;
end;
$$;

drop trigger if exists agendamento_antes_insert on public.agendamentos;
create trigger agendamento_antes_insert
  before insert on public.agendamentos
  for each row execute function public.trg_agendamento_antes_insert();

-- ---------------------------------------------------------------------
-- 4) VIEW PÚBLICA: só barbeiro, data e horários ocupados (sem dados pessoais)
--    A view roda com os direitos do dono (por isso o cliente anônimo
--    consegue consultá-la sem ter acesso à tabela). O aviso de
--    "Security Definer View" do Supabase Advisor é esperado aqui.
-- ---------------------------------------------------------------------
create or replace view public.horarios_ocupados_publico as
  select profissional, data_agendamento, horarios_ocupados
  from public.agendamentos
  where data_agendamento >= current_date - 1;

-- ---------------------------------------------------------------------
-- 5) SEGURANÇA (RLS)
-- ---------------------------------------------------------------------
alter table public.agendamentos enable row level security;

revoke all on public.agendamentos from anon, authenticated;
grant insert         on public.agendamentos to anon, authenticated;
grant select, delete on public.agendamentos to authenticated;
grant select         on public.horarios_ocupados_publico to anon, authenticated;
grant execute        on function public.is_barbeiro() to anon, authenticated;

drop policy if exists clientes_inserem   on public.agendamentos;
drop policy if exists barbeiro_lista     on public.agendamentos;
drop policy if exists barbeiro_cancela   on public.agendamentos;
drop policy if exists cliente_lista      on public.agendamentos;
drop policy if exists cliente_cancela    on public.agendamentos;

-- qualquer visitante pode CRIAR um agendamento (o trigger valida tudo)
create policy clientes_inserem on public.agendamentos
  for insert to anon, authenticated
  with check (true);

-- o CLIENTE logado (login por código no e-mail) vê só os PRÓPRIOS agendamentos
-- e cancela só os próprios que ainda não começaram. O e-mail vem do token do
-- Supabase Auth, já verificado pelo código enviado: não dá para fingir outro e-mail.
create policy cliente_lista on public.agendamentos
  for select to authenticated
  using (lower(cliente_email) = lower(coalesce(auth.jwt() ->> 'email', '')));

create policy cliente_cancela on public.agendamentos
  for delete to authenticated
  using (
    lower(cliente_email) = lower(coalesce(auth.jwt() ->> 'email', ''))
    and (data_agendamento + horario_inicio) > (now() at time zone 'America/Sao_Paulo')
  );

-- o BARBEARIA (uma única conta, cadastrada em barbeiros_admin) LISTA e CANCELA tudo
create policy barbeiro_lista on public.agendamentos
  for select to authenticated
  using (public.is_barbeiro());

create policy barbeiro_cancela on public.agendamentos
  for delete to authenticated
  using (public.is_barbeiro());

-- 6) E-MAIL DA CONTA DA BARBEARIA (já preenchido; crie o mesmo e-mail em Authentication > Users)
-- 6) CADASTRE O E-MAIL DA CONTA DA BARBEARIA (troque pelo e-mail real e rode)
--    É UMA conta só, para o painel (não precisa ser de um barbeiro).
--    O mesmo e-mail precisa existir em Authentication > Users (com senha).
--    Clientes NÃO entram nesta lista: eles se cadastram sozinhos pelo código.
-- ---------------------------------------------------------------------
insert into public.barbeiros_admin (email) values ('pirox.melo@gmail.com') on conflict do nothing;
