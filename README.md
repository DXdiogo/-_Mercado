# Acompanhamento de Preços

App web (funciona no desktop e no celular, via PWA) para registrar custos de
itens de consumo (leite, manteiga, chocolate…) em vários mercados, comparar
preços, gerar um guia dos melhores preços × mercados e manter o histórico de
pesquisas (registro sem compra) e compras efetivas.

## Stack

- Frontend: HTML/CSS/JS puro + PWA (manifest + service worker).
- Backend/Dados: [Supabase](https://supabase.com) (plano gratuito).
- Hospedagem do frontend: GitHub Pages (gratuito).

## Estrutura do projeto

```
index.html          # página principal
manifest.json       # manifest PWA
sw.js               # service worker (cache da aplicação)
css/style.css       # estilos
js/config.js        # credenciais do Supabase (URL e chave anon)
js/supabase.js      # inicialização do cliente Supabase
js/app.js           # lógica da aplicação
server.js          # servidor estático simples (para teste local)
docs/schema.sql     # tabelas e políticas RLS
```

## Como configurar

### 1. Criar o projeto no Supabase

1. Crie um projeto em [supabase.com](https://supabase.com) (plano free).
2. Copie a URL do projeto e a chave `anon` (Settings → API).
3. Cole as credenciais em `js/config.js`:

```js
const SUPABASE_URL = 'https://SEU-PROJETO.supabase.co';
const SUPABASE_ANON_KEY = 'SUA-CHAVE-ANONIMA';
```

### 2. Aplicar o schema

No SQL editor do Supabase, execute `docs/schema.sql`.

### 3. Criar usuários e perfis

1. Crie usuários em Authentication (email/senha).
2. Para definir alguém como `editor` (pode alimentar o banco), execute no SQL:

```sql
insert into perfis (user_id, role) values ('<uuid-do-usuario>', 'editor')
on conflict (user_id) do update set role = 'editor';
```

Usuários sem linha em `perfis` são `consultor` (somente leitura).

### 4. Popular dados iniciais

Cadastre mercados, categorias, marcas e produtos no app (aba **Pesquisas**),
ou insira manualmente via SQL. Para um conjunto de exemplo, execute `docs/seed.sql` (pode ser reexecutado).

## Uso

- **Pesquisas**: cadastrar uma pesquisa (produto, mercado, data, preço,
  unidade) e marcar se houve compra efetiva (data_compra).
- **Comparar**: escolher um produto e ver, por mercado, o preço do último
  registro, o menor preço e a variação.
- **Guia**: melhor preço por produto (menor preço encontrado).
- **Histórico**: filtrar por produto, mercado e tipo (pesquisa/compra).

## Como rodar localmente

Para testar localmente, sirva a pasta do projeto com um servidor HTTP e abra `http://localhost:8000` no navegador. Opções:

- `node server.js` (servidor incluso no projeto)
- `run-local.bat` (atalho para Windows que inicia o servidor e abre o navegador em `http://localhost:8000`)
- `npx serve -l 8000 .`
- Extensão **Live Server** do VS Code

## Deploy

O frontend pode ser publicado no GitHub Pages (push na branch `main`).
O service worker (`sw.js`) funciona no repositório como está, mas para
uso offline real é preciso servir via HTTPS (GitHub Pages já fornece).

## Segurança

- O frontend usa apenas a chave `anon` (pública) e o RLS controla acesso.
- Nunca exponha a `service_role` no frontend.
- Somente usuários autenticados podem ler os dados.

## Roadmap

1. Protótipo local (HTML estático + localStorage).
2. Backend Supabase + auth + RLS.
3. Comparativos, ranking e guia de melhores preços.
4. PWA/offline (service worker já incluso; sincronização via Supabase).
5. Liberação para usuários autorizados.
