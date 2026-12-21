-- =============================================================
-- Schema do Acompanhamento de Pre?os (Supabase)
-- Execute no SQL editor do Supabase. Pode ser executado mais de uma vez.
-- =============================================================

create extension if not exists "pgcrypto";

-- Perfis (editor / consultor)
create table if not exists perfis (
  user_id uuid primary key references auth.users(id) on delete cascade,
  role text not null default 'consultor' check (role in ('editor', 'consultor'))
);

-- Categorias (ex.: Latic?nios, Mercearia, Padaria...)
create table if not exists categorias (
  id uuid primary key default gen_random_uuid(),
  nome text not null unique
);

-- Marcas
create table if not exists marcas (
  id uuid primary key default gen_random_uuid(),
  nome text not null unique
);

-- Prioridades (ex.: Urgente, Secund?rio, Sup?rfluo)
create table if not exists prioridades (
  id uuid primary key default gen_random_uuid(),
  nome text not null unique
);

-- Subcategorias (vinculadas a categoria)
create table if not exists subcategorias (
  id uuid primary key default gen_random_uuid(),
  nome text not null,
  categoria_id uuid not null references categorias(id) on delete cascade,
  unique (nome, categoria_id)
);

-- Mercados
create table if not exists mercados (
  id uuid primary key default gen_random_uuid(),
  nome text not null,
  cidade text,
  pais text
);

-- Produtos
create table if not exists produtos (
  id uuid primary key default gen_random_uuid(),
  nome text not null,
  categoria_id uuid references categorias(id) on delete set null,
  subcategoria_id uuid references subcategorias(id) on delete set null,
  marca_id uuid references marcas(id) on delete set null,
  unidade_base text not null default 'unidade'
);

-- Pesquisas (registro de pesquisa; compra efetiva quando data_compra n?o ? null)
create table if not exists pesquisas (
  id uuid primary key default gen_random_uuid(),
  produto_id uuid not null references produtos(id) on delete cascade,
  mercado_id uuid not null references mercados(id) on delete cascade,
  data_pesquisa date not null,
  preco numeric not null check (preco >= 0),
  unidade text not null,
  observacao text,
  data_compra date,
  observacao_compra text,
  preco_pago numeric(12,2),
  quantidade_ref numeric(12,4),
  marca_id uuid references marcas(id) on delete set null,
  created_at timestamptz not null default now(),
  constraint chk_data_compra check (data_compra is null or data_compra >= data_pesquisa)
);

-- Lista de compras (itens que preciso repor)
create table if not exists lista_compras (
  id uuid primary key default gen_random_uuid(),
  produto_id uuid not null references produtos(id) on delete cascade,
  marca_id uuid references marcas(id) on delete set null,
  categoria_id uuid references categorias(id) on delete set null,
  subcategoria_id uuid references subcategorias(id) on delete set null,
  prioridade_id uuid references prioridades(id) on delete set null,
  quantidade text,
  unidade text,
  observacao text,
  comprado boolean not null default false,
  created_at timestamptz not null default now()
);

-- Configura??es do app (ex.: moeda)
create table if not exists configuracoes (
  chave text primary key,
  valor text not null
);

-- Migra??es leves (para bancos j? criados)
alter table produtos add column if not exists subcategoria_id uuid references subcategorias(id) on delete set null;
alter table produtos add column if not exists marca_id uuid references marcas(id) on delete set null;
alter table lista_compras add column if not exists quantidade text;
alter table lista_compras add column if not exists comprado boolean not null default false;
alter table lista_compras add column if not exists categoria_id uuid references categorias(id) on delete set null;
alter table lista_compras add column if not exists subcategoria_id uuid references subcategorias(id) on delete set null;
alter table lista_compras add column if not exists prioridade_id uuid references prioridades(id) on delete set null;
alter table lista_compras add column if not exists unidade text;
alter table lista_compras add column if not exists marca_id uuid references marcas(id) on delete set null;
alter table mercados add column if not exists pais text;
alter table pesquisas add column if not exists marca_id uuid references marcas(id) on delete set null;
alter table pesquisas add column if not exists preco_pago numeric(12,2);
alter table pesquisas add column if not exists quantidade_ref numeric(12,4);

-- Habilitar RLS
alter table perfis enable row level security;
alter table categorias enable row level security;
alter table marcas enable row level security;
alter table prioridades enable row level security;
alter table subcategorias enable row level security;
alter table mercados enable row level security;
alter table produtos enable row level security;
alter table pesquisas enable row level security;
alter table lista_compras enable row level security;
alter table configuracoes enable row level security;

-- Grants (necess?rios al?m do RLS)
grant usage on schema public to anon, authenticated;
grant select on table perfis to authenticated;
grant select, insert, update, delete on table categorias, marcas, prioridades, subcategorias, mercados, produtos, pesquisas, lista_compras, configuracoes to authenticated;

-- Perfis: somente o pr?prio usu?rio pode ler seu perfil
drop policy if exists "perfis_select_own" on perfis;
create policy "perfis_select_own"
  on perfis for select
  to authenticated
  using (auth.uid() = user_id);

-- Tabelas de apoio (categorias, marcas, prioridades, subcategorias, mercados, produtos, pesquisas, lista_compras):
-- leitura liberada para usu?rios autenticados; escrita apenas para editores
do $$
declare
  t text;
begin
  foreach t in array array['categorias','marcas','prioridades','subcategorias','mercados','produtos','pesquisas','lista_compras','configuracoes'] loop
    execute format('drop policy if exists "%s_select_auth" on %s;', t, t);
    execute format('drop policy if exists "%s_insert_editor" on %s;', t, t);
    execute format('drop policy if exists "%s_update_editor" on %s;', t, t);
    execute format('drop policy if exists "%s_delete_editor" on %s;', t, t);
    execute format('create policy "%s_select_auth" on %s for select to authenticated using (auth.role() = ''authenticated'');', t, t);
    execute format('create policy "%s_insert_editor" on %s for insert to authenticated with check (exists (select 1 from perfis p where p.user_id = auth.uid() and p.role = ''editor''));', t, t);
    execute format('create policy "%s_update_editor" on %s for update to authenticated using (exists (select 1 from perfis p where p.user_id = auth.uid() and p.role = ''editor''));', t, t);
    execute format('create policy "%s_delete_editor" on %s for delete to authenticated using (exists (select 1 from perfis p where p.user_id = auth.uid() and p.role = ''editor''));', t, t);
  end loop;
end $$;
