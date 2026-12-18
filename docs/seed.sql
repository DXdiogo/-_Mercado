-- Dados de exemplo (execute depois do schema.sql)
-- Produtos: Leite, Manteiga, Chocolate, Pão e Café
-- Pode ser reexecutado: remove os dados de exemplo e reinserte.

-- Limpa dados de exemplo (ordem importa por causa das FKs)
delete from pesquisas;
delete from produtos;
delete from mercados;
delete from marcas;
delete from categorias;

insert into categorias (nome) values
  ('Laticínios'),
  ('Mercearia'),
  ('Padaria'),
  ('Bebidas');

insert into marcas (nome) values
  ('Amoena'),
  ('Sensations'),
  ('Qualy');

insert into mercados (nome, cidade) values
  ('Supermercado Bom', 'São Paulo'),
  ('Mercado Livre', 'São Paulo'),
  ('Atacadão', 'Rio de Janeiro');

insert into produtos (nome, categoria_id, marca_id, unidade_base)
values
  ('Leite', (select id from categorias where nome = 'Laticínios'), (select id from marcas where nome = 'Amoena'), 'litro'),
  ('Manteiga', (select id from categorias where nome = 'Laticínios'), (select id from marcas where nome = 'Sensations'), 'kg'),
  ('Chocolate', (select id from categorias where nome = 'Mercearia'), (select id from marcas where nome = 'Qualy'), 'unidade'),
  ('Pão', (select id from categorias where nome = 'Padaria'), null, 'unidade'),
  ('Café', (select id from categorias where nome = 'Bebidas'), null, 'unidade');

insert into pesquisas (produto_id, mercado_id, data_pesquisa, preco, unidade, observacao, data_compra, observacao_compra)
values
  ((select id from produtos where nome = 'Leite'), (select id from mercados where nome = 'Supermercado Bom'), '2026-12-01', 5.90, 'litro', 'Primeira pesquisa', null, null),
  ((select id from produtos where nome = 'Leite'), (select id from mercados where nome = 'Mercado Livre'), '2026-12-05', 5.50, 'litro', null, null, null),
  ((select id from produtos where nome = 'Leite'), (select id from mercados where nome = 'Supermercado Bom'), '2026-12-10', 6.20, 'litro', null, '2026-12-11', 'Comprado na padaria do bairro'),
  ((select id from produtos where nome = 'Manteiga'), (select id from mercados where nome = 'Supermercado Bom'), '2026-12-03', 12.90, 'kg', null, null, null),
  ((select id from produtos where nome = 'Manteiga'), (select id from mercados where nome = 'Atacadão'), '2026-12-08', 11.50, 'kg', null, '2026-12-09', 'Comprado no fim de semana'),
  ((select id from produtos where nome = 'Chocolate'), (select id from mercados where nome = 'Supermercado Bom'), '2026-12-02', 8.90, 'unidade', null, null, null),
  ((select id from produtos where nome = 'Chocolate'), (select id from mercados where nome = 'Mercado Livre'), '2026-12-09', 7.99, 'unidade', null, '2026-12-10', 'Comprado no fim de semana'),
  ((select id from produtos where nome = 'Pão'), (select id from mercados where nome = 'Supermercado Bom'), '2026-12-04', 4.50, 'unidade', null, null, null),
  ((select id from produtos where nome = 'Café'), (select id from mercados where nome = 'Mercado Livre'), '2026-12-06', 18.90, 'unidade', null, null, null);
