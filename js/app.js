// ===== Utilitários =====
function $(id) {
  return document.getElementById(id);
}

function esc(v) {
  if (v === null || v === undefined) return '';
  return String(v).replace(/[&<>"']/g, (c) => {
    switch (c) {
      case '&': return '&amp;';
      case '<': return '&lt;';
      case '>': return '&gt;';
      case '"': return '&quot;';
      default: return '&#039;';
    }
  });
}

function showMsg(id, text) {
  const el = $(id);
  if (el) el.textContent = text || '';
}

function canEdit() {
  return !!(currentUser && currentUser.role === 'editor');
}

// ===== Estado =====
let currentUser = null;
let db = { mercados: [], categorias: [], marcas: [], produtos: [], pesquisas: [], lista: [], prioridades: [], subcategorias: [] };
let mercadoMap = new Map();
let produtoMap = new Map();
let catMap = new Map();
let marcaMap = new Map();
let editingPesquisaId = null;
let editingListaId = null;
let moeda = 'R$';
function fmtMoeda(v) {
  const n = Number(v || 0);
  if (!isFinite(n)) return moeda + ' 0,00';
  return moeda + ' ' + n.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}
function fmtData(iso) {
  if (!iso) return '';
  const s = String(iso).slice(0,10);
  const m = s.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (m) return `${m[3]}/${m[2]}/${m[1]}`;
  return s;
}

// ===== Carregamento de dados =====
async function loadData() {
  const sb = await getSupabase();
  if (!sb) return;
  const [mercadosRes, catsRes, marcasRes, produtosRes, pesquisasRes, listaRes, prioRes, subRes, cfgRes] = await Promise.all([
    sb.from('mercados').select('*'),
    sb.from('categorias').select('*'),
    sb.from('marcas').select('*'),
    sb.from('produtos').select('*'),
    sb.from('pesquisas').select('*'),
    sb.from('lista_compras').select('*'),
    sb.from('prioridades').select('*'),
    sb.from('subcategorias').select('*'),
    sb.from('configuracoes').select('*')
  ]);
  const mercados = (mercadosRes.data || []).sort((a,b)=> (a.nome||'').localeCompare(b.nome||'', 'pt-BR'));
  const categorias = (catsRes.data || []).sort((a,b)=> (a.nome||'').localeCompare(b.nome||'', 'pt-BR'));
  const marcas = (marcasRes.data || []).sort((a,b)=> (a.nome||'').localeCompare(b.nome||'', 'pt-BR'));
  const produtos = (produtosRes.data || []).sort((a,b)=> (a.nome||'').localeCompare(b.nome||'', 'pt-BR'));
  const pesquisas = (pesquisasRes.data || []).slice();
  const lista = (listaRes.data || []).slice();
  const prioridades = (prioRes.data || []).sort((a,b)=> (a.nome||'').localeCompare(b.nome||'', 'pt-BR'));
  const subcategorias = (subRes.data || []).sort((a,b)=> (a.nome||'').localeCompare(b.nome||'', 'pt-BR'));
  const configuracoes = cfgRes.data || [];
  const cfgMoeda = configuracoes.find((c) => c.chave === 'moeda');
  if (cfgMoeda && cfgMoeda.valor) moeda = cfgMoeda.valor;
  [mercadosRes,catsRes,marcasRes,produtosRes,pesquisasRes,listaRes,prioRes,subRes,cfgRes].forEach((r) => { if (r.error) console.warn('loadData:', r.error.message); });

  mercadoMap = new Map(mercados.map((m) => [m.id, m]));
  produtoMap = new Map(produtos.map((p) => [p.id, p]));
  catMap = new Map(categorias.map((c) => [c.id, c]));
  marcaMap = new Map(marcas.map((m) => [m.id, m]));

  // Enriquecer produtos com nome da categoria e da marca
  const produtosEnriched = produtos.map((p) => ({
    ...p,
    categoriaNome: catMap.has(p.categoria_id) ? catMap.get(p.categoria_id).nome : '',
    marcaNome: marcaMap.has(p.marca_id) ? marcaMap.get(p.marca_id).nome : ''
  }));

  const subMap = new Map(subcategorias.map((s) => [s.id, s]));
  db = { mercados, categorias, marcas, produtos: produtosEnriched, pesquisas, lista: [], prioridades, subcategorias };

  // Enriquecer pesquisas com nomes de produto, mercado, categoria e marca
  db.pesquisas = pesquisas.map((p) => {
    const produto = produtoMap.get(p.produto_id);
    const mercado = mercadoMap.get(p.mercado_id);
    const categoria = produto && catMap.has(produto.categoria_id) ? catMap.get(produto.categoria_id) : null;
    const marcaId = p.marca_id || (produto ? produto.marca_id : null);
    const marca = marcaId && marcaMap.has(marcaId) ? marcaMap.get(marcaId) : null;
    return {
      ...p,
      produtoNome: produto ? produto.nome : '(produto removido)',
      mercadoNome: mercado ? mercado.nome : '(mercado removido)',
      categoriaNome: categoria ? categoria.nome : '',
      marcaNome: marca ? marca.nome : '',
      categoria_id: produto ? produto.categoria_id : null,
      marca_id: marcaId || null
    };
  });

  const prioMap = new Map(prioridades.map((p) => [p.id, p]));
  const subMap2 = new Map(subcategorias.map((s) => [s.id, s]));
  db.lista = lista.map((item) => {
    const produto = produtoMap.get(item.produto_id);
    const marca = item.marca_id ? marcaMap.get(item.marca_id) : null;
    const categoria = item.categoria_id ? catMap.get(item.categoria_id) : (produto && produto.categoria_id ? catMap.get(produto.categoria_id) : null);
    const subcategoria = item.subcategoria_id ? subMap2.get(item.subcategoria_id) : (produto && produto.subcategoria_id ? subMap2.get(produto.subcategoria_id) : null);
    const prioridade = item.prioridade_id ? prioMap.get(item.prioridade_id) : null;
    return {
      ...item,
      produtoNome: produto ? produto.nome : '',
      marcaNome: marca ? marca.nome : '',
      categoriaNome: categoria ? categoria.nome : '',
      subcategoriaNome: subcategoria ? subcategoria.nome : '',
      prioridadeNome: prioridade ? prioridade.nome : '',
      quantidade: item.quantidade || '',
      unidade: item.unidade || (produto ? (produto.unidade_base || '') : ''),
      comprado: !!item.comprado
    };
  });
}

async function loadUserProfile(user) {
  const sb = await getSupabase();
  if (!sb) return;
  const { data, error } = await sb.from('perfis').select('role').eq('user_id', user.id).single();
  if (error) {
    console.warn('Perfil não carregado:', error.message, 'user_id=', user.id);
  }
  currentUser = {
    id: user.id,
    email: user.email,
    role: data && data.role ? data.role : 'consultor'
  };
  renderUserArea();
}

// ===== Renderers =====
function populateForms() {
  // f-produto
  const fProduto = $('f-produto');
  if (fProduto) {
    fProduto.innerHTML = '';
    db.produtos.forEach((p) => {
      const o = document.createElement('option');
      o.value = p.id;
      o.textContent = p.nome;
      fProduto.appendChild(o);
    });
  }

  // f-marca
  const fMarca = $('f-marca');
  if (fMarca) {
    const v = fMarca.value;
    fMarca.innerHTML = '<option value="">(sem marca / tipo)</option>';
    db.marcas.forEach((m) => { const o=document.createElement('option'); o.value=m.id; o.textContent=m.nome; fMarca.appendChild(o); });
    fMarca.value = v;
  }
  // f-mercado
  const fMercado = $('f-mercado');
  if (fMercado) {
    fMercado.innerHTML = '';
    db.mercados.forEach((m) => {
      const o = document.createElement('option');
      o.value = m.id;
      o.textContent = m.nome;
      fMercado.appendChild(o);
    });
  }

  const gProduto = $('g-produto');
  if (gProduto) {
    const v = gProduto.value;
    gProduto.innerHTML = '<option value="">Todos</option>';
    db.produtos.forEach((p) => { const o=document.createElement('option'); o.value=p.id; o.textContent=p.nome; gProduto.appendChild(o); });
    gProduto.value = v;
  }
  const gCategoria = $('g-categoria');
  if (gCategoria) {
    const v = gCategoria.value;
    gCategoria.innerHTML = '<option value="">Todas</option>';
    db.categorias.forEach((c) => { const o=document.createElement('option'); o.value=c.id; o.textContent=c.nome; gCategoria.appendChild(o); });
    gCategoria.value = v;
  }
  const gMarca = $('g-marca');
  if (gMarca) {
    const v = gMarca.value;
    gMarca.innerHTML = '<option value="">Todas</option>';
    db.marcas.forEach((m) => { const o=document.createElement('option'); o.value=m.id; o.textContent=m.nome; gMarca.appendChild(o); });
    gMarca.value = v;
  }
  const gMercadoFiltro = $('g-mercado');
  if (gMercadoFiltro) {
    const v = gMercadoFiltro.value;
    gMercadoFiltro.innerHTML = '<option value="">Todos</option>';
    db.mercados.forEach((m) => { const o=document.createElement('option'); o.value=m.id; o.textContent=m.nome; gMercadoFiltro.appendChild(o); });
    gMercadoFiltro.value = v;
  }

  // c-produto
  const cProduto = $('c-produto');
  cProduto.innerHTML = '';
  db.produtos.forEach((p) => {
    const o = document.createElement('option');
    o.value = p.id;
    o.textContent = p.nome;
    cProduto.appendChild(o);
  });

  // h-produto (filtro)
  const hProduto = $('h-produto');
  hProduto.innerHTML = '<option value="">Todos</option>';
  db.produtos.forEach((p) => {
    const o = document.createElement('option');
    o.value = p.id;
    o.textContent = p.nome;
    hProduto.appendChild(o);
  });

  // h-mercado (filtro)
  const hMercado = $('h-mercado');
  hMercado.innerHTML = '<option value="">Todos</option>';
  db.mercados.forEach((m) => {
    const o = document.createElement('option');
    o.value = m.id;
    o.textContent = m.nome;
    hMercado.appendChild(o);
  });

  // p-categoria / p-marca (cadastro de produto)
  const pCat = $('p-categoria');
  if (pCat) {
    pCat.innerHTML = '<option value="">(sem categoria)</option>';
    db.categorias.forEach((c) => {
      const o = document.createElement('option');
      o.value = c.id;
      o.textContent = c.nome;
      pCat.appendChild(o);
    });
  }
  const lProduto = $('l-produto');
  if (lProduto) {
    lProduto.innerHTML = '';
    db.produtos.forEach((p) => {
      const o = document.createElement('option');
      o.value = p.id;
      o.textContent = p.nome;
      lProduto.appendChild(o);
    });
  }
  const lCategoria = $('l-categoria');
  if (lCategoria) {
    const v = lCategoria.value;
    lCategoria.innerHTML = '<option value="">(autom\u00e1tica)</option>';
    db.categorias.forEach((c) => {
      const o = document.createElement('option');
      o.value = c.id;
      o.textContent = c.nome;
      lCategoria.appendChild(o);
    });
    lCategoria.value = v;
  }
  const lPrioridade = $('l-prioridade');
  if (lPrioridade) {
    const v = lPrioridade.value;
    lPrioridade.innerHTML = '<option value="">(sem prioridade)</option>';
    db.prioridades.forEach((p) => {
      const o = document.createElement('option');
      o.value = p.id;
      o.textContent = p.nome;
      lPrioridade.appendChild(o);
    });
    lPrioridade.value = v;
  }
  populateSubcategoriaSelect('l-subcategoria', $('l-categoria') ? $('l-categoria').value : '', '(autom\u00e1tica)');
  populateSubcategoriaSelect('p-subcategoria', $('p-categoria') ? $('p-categoria').value : '', '(nenhuma)');
  const subcatCat = $('subcat-categoria');
  if (subcatCat) {
    const v = subcatCat.value;
    subcatCat.innerHTML = '';
    db.categorias.forEach((c) => {
      const o = document.createElement('option'); o.value = c.id; o.textContent = c.nome; subcatCat.appendChild(o);
    });
    if (v) subcatCat.value = v;
  }
  const lmMercado = $('lm-mercado');
  if (lmMercado) {
    const v = lmMercado.value;
    lmMercado.innerHTML = '';
    db.mercados.forEach((m) => {
      const o = document.createElement('option');
      o.value = m.id;
      o.textContent = m.nome;
      lmMercado.appendChild(o);
    });
    lmMercado.value = v || lmMercado.value;
  }

  const lfCat = $('lf-categoria');
  if (lfCat) {
    const v = lfCat.value;
    lfCat.innerHTML = '<option value="">Todas</option>';
    db.categorias.forEach((c) => { const o=document.createElement('option'); o.value=c.id; o.textContent=c.nome; lfCat.appendChild(o); });
    lfCat.value = v;
  }
  const lfPrio = $('lf-prioridade');
  if (lfPrio) {
    const v = lfPrio.value;
    lfPrio.innerHTML = '<option value="">Todas</option>';
    (db.prioridades||[]).forEach((pr) => { const o=document.createElement('option'); o.value=pr.id; o.textContent=pr.nome; lfPrio.appendChild(o); });
    lfPrio.value = v;
  }
  const imMarca = $('im-marca');
  if (imMarca) {
    const v = imMarca.value;
    imMarca.innerHTML = '<option value="">(sem marca / tipo)</option>';
    db.marcas.forEach((m) => { const o=document.createElement('option'); o.value=m.id; o.textContent=m.nome; imMarca.appendChild(o); });
    imMarca.value = v;
  }
  const imMercado = $('im-mercado');
  if (imMercado) {
    const v = imMercado.value;
    imMercado.innerHTML = '';
    db.mercados.forEach((m) => { const o=document.createElement('option'); o.value=m.id; o.textContent=m.nome; imMercado.appendChild(o); });
    imMercado.value = v || ($('lm-mercado')?.value || '');
  }

  const cfgMoedaEl = $('cfg-moeda');
  if (cfgMoedaEl) cfgMoedaEl.value = moeda;

  populateGerenciarSelect();
  syncListaProdutoDefaults();
  renderCadastrosListas();
}


function renderCadastrosListas() {
  const mk = (arr, fmt, emptyMsg) => {
    if (!arr || !arr.length) return '<p class="msg">' + (emptyMsg || 'Nenhum item cadastrado.') + '</p>';
    return '<div class="cad-items">' + arr.map((x) => '<span class="cad-chip">' + esc(fmt(x)) + '</span>').join('') + '</div>';
  };
  const set = (id, html) => { const el=$(id); if(el) el.innerHTML = html; };
  set('cad-list-mercado', mk(db.mercados, (m)=> m.nome));
  set('cad-list-categoria', mk(db.categorias, (c)=> c.nome));

  const catSub = $('subcat-categoria')?.value || '';
  const subsFiltradas = (db.subcategorias || []).filter((s) => !catSub || s.categoria_id === catSub);
  const subNomeFmt = (s) => catSub ? s.nome : ((s.categoriaNome ? s.categoriaNome + ' / ' : '') + s.nome);
  const subEmpty = catSub ? 'Nenhuma subcategoria cadastrada para esta categoria.' : 'Nenhum item cadastrado.';
  set('cad-list-subcategoria', mk(subsFiltradas, subNomeFmt, subEmpty));

  set('cad-list-marca', mk(db.marcas, (m)=> m.nome));
  set('cad-list-prioridade', mk(db.prioridades || [], (p)=> p.nome));
  set('cad-list-produto', mk(db.produtos, (p)=> {
    const bits = [p.nome];
    if (p.categoriaNome) bits.push('['+p.categoriaNome+']');
    if (p.marcaNome) bits.push('('+p.marcaNome+')');
    return bits.join(' ');
  }));
}

function renderListPesquisas() {
  // sem painel dedicado; hist?rico j? exibe os registros
  return;
}
function getPrecoPagoRegistro(r) {
  if (r && r.preco_pago != null && !isNaN(Number(r.preco_pago))) return Number(r.preco_pago);
  const text = ((r.observacao_compra || '') + ' ' + (r.observacao || ''));
  const m = text.match(/Pago:\s*(?:R\$|US\$|EUR|\$)\s*([0-9.,]+)/i);
  if (m) {
    const raw = m[1].trim();
    let v;
    if (raw.includes(',') && raw.includes('.')) v = parseFloat(raw.replace(/\./g,'').replace(',','.'));
    else v = parseFloat(raw.replace(',', '.'));
    if (!isNaN(v)) return v;
  }
  return null;
}

function getQtdCompradaRegistro(r) {
  const text = ((r && (r.observacao_compra || '')) + ' ' + ((r && r.observacao) || ''));
  const m = text.match(/Qtd comprada:\s*([0-9.,]+)/i);
  if (m) {
    const v = parseFloat(m[1].replace(',', '.'));
    if (!isNaN(v) && v > 0) return v;
  }
  return null;
}
function renderHistorico() {
  const div = $('historico-result');
  if (!div) return;
  const de = $('h-data-de') ? $('h-data-de').value : '';
  const ate = $('h-data-ate') ? $('h-data-ate').value : '';
  let rows = db.pesquisas.filter((r) => {
    if ($('h-produto')?.value && r.produto_id !== $('h-produto').value) return false;
    if ($('h-mercado')?.value && r.mercado_id !== $('h-mercado').value) return false;
    const tipo = $('h-tipo')?.value || '';
    if (tipo) {
      const isCompra = !!r.data_compra;
      if (tipo === 'compra' && !isCompra) return false;
      if (tipo === 'pesquisa' && isCompra) return false;
    }
    if (de && (r.data_pesquisa || '') < de) return false;
    if (ate && (r.data_pesquisa || '') > ate) return false;
    return true;
  }).sort((a, b) => (a.produtoNome||'').localeCompare(b.produtoNome||'', 'pt-BR') || (a.mercadoNome||'').localeCompare(b.mercadoNome||'', 'pt-BR') || (b.data_pesquisa || '').localeCompare(a.data_pesquisa || ''));

  if (!rows.length) {
    div.innerHTML = '<p>Nenhum registro encontrado.</p>';
    return;
  }
  const acoesHeader = canEdit() ? '<th>A\u00e7\u00f5es</th>' : '';
  const html = rows.map((r) => {
    const acoes = canEdit()
      ? `<td>
          <button type="button" class="btn-small" data-action="edit" data-id="${esc(r.id)}">\u270F\uFE0F Editar</button>
          <button type="button" class="btn-small btn-danger" data-action="delete" data-id="${esc(r.id)}">\uD83D\uDDD1 Excluir</button>
        </td>`
      : '';
    const totalPago = (r.data_compra || r.preco_pago != null) ? getTotalCompra(r) : null;
    const qtdComprada = getQtdCompradaRegistro(r);
    const qtdEmb = (r.quantidade_ref != null && !isNaN(Number(r.quantidade_ref))) ? Number(r.quantidade_ref) : null;
    const detalhe = [
      qtdEmb != null ? ('Emb.: ' + qtdEmb + ' ' + (r.unidade || '')) : '',
      qtdComprada != null ? ('Qtd: ' + qtdComprada) : ''
    ].filter(Boolean).join(' | ');
    const isCompra = !!r.data_compra;
    return `
    <tr>
      <td>${esc(r.produtoNome)}</td>
      <td>${fmtMoeda(r.preco)}</td>
      <td>${esc(r.marcaNome || '\u2014')}</td>
      <td>${esc(r.mercadoNome)}</td>
      <td>${esc(r.unidade)}</td>
      <td>${totalPago != null ? fmtMoeda(totalPago) : '\u2014'}</td>
      <td>${esc(detalhe || '\u2014')}</td>
      <td>${r.data_compra ? 'Compra' : 'Pesquisa'}</td>
      <td>${!isCompra ? esc(fmtData(r.data_pesquisa)) : '\u2014'}</td>
      <td>${isCompra ? esc(fmtData(r.data_compra)) : '\u2014'}</td>
      ${acoes}
    </tr>`;
  }).join('');
  const totalCompras = rows.filter((r) => r.data_compra).reduce((soma, r) => soma + getTotalCompra(r), 0);
  const qtdCompras = rows.filter((r) => r.data_compra).length;
  const resumo = `<p class="msg"><strong>Registros:</strong> ${rows.length} | <strong>Compras:</strong> ${qtdCompras} | <strong>Total gasto (compras filtradas):</strong> ${fmtMoeda(totalCompras)}</p>`;
  div.innerHTML = resumo + `<table class="data-table">
    <thead><tr><th>Produto</th><th>Pre\u00e7o/unid. (compara\u00e7\u00e3o)</th><th>Marca / Tipo</th><th>Mercado</th><th>Unid.</th><th>Total pago</th><th>Detalhe</th><th>Tipo</th><th>Data pesquisa</th><th>Data compra</th>${acoesHeader}</tr></thead>
    <tbody>${html}</tbody>
  </table>`;

  // wire actions
  div.querySelectorAll('button[data-action="edit"]').forEach((btn) => {
    btn.addEventListener('click', () => startEditPesquisa(btn.getAttribute('data-id')));
  });
  div.querySelectorAll('button[data-action="delete"]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const id = btn.getAttribute('data-id');
      if (!id) return;
      if (!canEdit()) { alert('Apenas editores podem excluir.'); return; }
      if (!confirm('Excluir este registro?')) return;
      const sb = await getSupabase(); if (!sb) return;
      const { error } = await sb.from('pesquisas').delete().eq('id', id);
      if (error) { alert('Erro ao excluir: ' + error.message); return; }
      await loadData();
      populateForms();
      renderHistorico();
      renderGuia();
      renderLista();
    });
  });
}
function renderLista() {
  const div = $('lista-itens');
  if (!div) return;

  const filtroCat = $('lf-categoria')?.value || '';
  const filtroPrio = $('lf-prioridade')?.value || '';
  const filtroStatus = $('lf-status')?.value || '';
  const mercadoSel = $('lm-mercado')?.value || '';
  const bestByProduto = getBestByProduto();

  const itens = db.lista.filter((item) => {
    if (filtroCat && item.categoria_id !== filtroCat) return false;
    if (filtroPrio && item.prioridade_id !== filtroPrio) return false;
    if (filtroStatus === 'pendente' && item.comprado) return false;
    if (filtroStatus === 'comprado' && !item.comprado) return false;
    return true;
  }).sort((a,b)=> (a.produtoNome||'').localeCompare(b.produtoNome||'', 'pt-BR') || (a.marcaNome||'').localeCompare(b.marcaNome||'', 'pt-BR'));

  let totalCarrinho = 0;
  for (const item of db.lista.filter((i) => i.comprado)) {
    const compras = db.pesquisas
      .filter((p) => p.produto_id === item.produto_id && p.data_compra)
      .sort((a,b) => (b.data_compra || b.data_pesquisa || '').localeCompare(a.data_compra || a.data_pesquisa || ''));
    const compra = compras.find((p) => mercadoSel && p.mercado_id === mercadoSel) || compras[0];
    if (compra) totalCarrinho += getTotalCompra(compra, item.quantidade);
  }
  const totalEl = $('cart-total');
  if (totalEl) totalEl.textContent = 'Total do carrinho (comprados): ' + fmtMoeda(totalCarrinho);

  if (!itens.length) {
    div.innerHTML = '<p>Nenhum item na lista.</p>';
    return;
  }

  const rows = itens.map((item) => {
    const qtd = item.quantidade ? esc(item.quantidade) : '\u2014';
    const un = item.unidade ? esc(item.unidade) : '\u2014';
    const checked = item.comprado ? 'checked' : '';
    const rowClass = item.comprado ? 'list-item-bought' : '';

    // ?ltimo pre?o pago/registrado (prefere compra mais recente)
    const regs = db.pesquisas
      .filter((p) => p.produto_id === item.produto_id)
      .sort((a,b) => ((b.data_compra || b.data_pesquisa || '').localeCompare(a.data_compra || a.data_pesquisa || '')));
    const ultimo = regs.find((p) => p.data_compra) || regs[0];
    const ultimoPreco = ultimo ? (fmtMoeda(ultimo.preco) + (ultimo.unidade ? '/' + ultimo.unidade : '')) : '\u2014';

    const acoes = canEdit()
      ? `<button type="button" class="btn-small" data-list-edit="${esc(item.id)}">\u270F\uFE0F Editar</button>
         <button type="button" class="btn-small btn-danger" data-list-del="${esc(item.id)}">\uD83D\uDDD1 Excluir</button>`
      : '';

    return `<tr class="${rowClass}">
      <td style="width:44px;text-align:center;"><input type="checkbox" data-list-toggle="${esc(item.id)}" ${checked} ${canEdit() ? '' : 'disabled'}></td>
      <td>${esc(item.produtoNome)}</td>
      <td>${esc(ultimoPreco)}</td>
      <td>${qtd}</td>
      <td>${un}</td>
      <td>${acoes}</td>
    </tr>`;
  }).join('');

  div.innerHTML = `<table class="data-table"><thead><tr><th style="width:44px;">OK</th><th>Produto</th><th>\u00daltimo pre\u00e7o pago</th><th>Qtd.</th><th>Un.</th><th>A\u00e7\u00f5es</th></tr></thead><tbody>${rows}</tbody></table>`;
}
function renderGuia() {
  const div = $('guia-result');
  if (!div) return;
  if (!db.produtos.length) {
    div.innerHTML = '<p>Nenhum produto cadastrado.</p>';
    return;
  }

  const fProduto = $('g-produto')?.value || '';
  const fCategoria = $('g-categoria')?.value || '';
  const fMercado = $('g-mercado')?.value || '';
  const fMarca = $('g-marca')?.value || '';
  const considerarMarca = ($('g-considerar-marca')?.value === 'sim');

  const rows = [];
  for (const p of db.produtos) {
    if (fProduto && p.id !== fProduto) continue;
    if (fCategoria && p.categoria_id !== fCategoria) continue;

    let rs = db.pesquisas.filter((r) => r.produto_id === p.id);
    if (fMarca) rs = rs.filter((r) => r.marca_id === fMarca);

    if (!rs.length) {
      if (!considerarMarca && !fMarca) rows.push({ produto: p.nome, marca: '?', categoria: p.categoriaNome || '?', preco: null, mercado: '?', mercadoId: '', data: '', unidade: p.unidade_base || '' });
      continue;
    }

    if (considerarMarca) {
      const byMarca = new Map();
      rs.forEach((r) => {
        const key = r.marca_id || '__sem_marca__';
        const arr = byMarca.get(key) || [];
        arr.push(r);
        byMarca.set(key, arr);
      });
      for (const [marcaId, arr] of byMarca.entries()) {
        arr.sort((a,b) => (Number(a.preco) - Number(b.preco)) || (b.data_pesquisa||'').localeCompare(a.data_pesquisa||''));
        const best = arr[0];
        if (fMercado && best.mercado_id !== fMercado) continue;
        if (fMarca && marcaId !== fMarca) continue;
        rows.push({ produto: p.nome, marca: best.marcaNome || '?', categoria: p.categoriaNome || '?', preco: Number(best.preco), mercado: best.mercadoNome, mercadoId: best.mercado_id, data: best.data_pesquisa, unidade: best.unidade || p.unidade_base || '' });
      }
    } else {
      rs.sort((a,b) => (Number(a.preco) - Number(b.preco)) || (b.data_pesquisa||'').localeCompare(a.data_pesquisa||''));
      const best = rs[0];
      if (fMercado && best.mercado_id !== fMercado) continue;
      rows.push({ produto: p.nome, marca: (fMarca ? (best.marcaNome || '?') : '?'), categoria: p.categoriaNome || '?', preco: Number(best.preco), mercado: best.mercadoNome, mercadoId: best.mercado_id, data: best.data_pesquisa, unidade: best.unidade || p.unidade_base || '' });
    }
  }

  rows.sort((a,b) => (a.produto||'').localeCompare(b.produto||'', 'pt-BR') || (a.marca||'').localeCompare(b.marca||'', 'pt-BR') || (a.mercado||'').localeCompare(b.mercado||'', 'pt-BR'));

  if (!rows.length) {
    div.innerHTML = '<p>Nenhum item encontrado para os filtros selecionados.</p>';
    return;
  }

  const html = rows.map((r) => `
    <tr>
      <td>${esc(r.produto)}</td>
      <td>${r.preco != null ? fmtMoeda(r.preco) : '\u2014'}</td>
      <td>${esc(r.unidade || '\u2014')}</td>
      <td>${esc(r.mercado || '\u2014')}</td>
      <td>${esc(r.marca || '\u2014')}</td>
      <td>${esc(r.categoria)}</td>
      <td>${r.data ? esc(fmtData(r.data)) : '\u2014'}</td>
    </tr>`).join('');

  div.innerHTML = `<table class="data-table">
    <thead><tr><th>Produto</th><th>Melhor pre\u00e7o (unid.)</th><th>Unid.</th><th>Mercado</th><th>Marca / Tipo</th><th>Categoria</th><th>Data</th></tr></thead>
    <tbody>${html}</tbody>
  </table>`;
}

function renderImpactos() {
  const tipo = $('g-tipo').value;
  const id = $('g-item').value;
  const div = $('impactos-result');
  if (!div) return;
  if (!id) { div.innerHTML = '<p class="msg">Selecione um item.</p>'; return; }
  const nome = ($('g-item').selectedOptions[0] || {}).textContent || '';
  const impactos = getImpactos(tipo, id);

  const prodHtml = impactos.produtos.length ? `
    <h4>Produtos impactados (${impactos.produtos.length})</h4>
    <ul class="impact-list">
      ${impactos.produtos.map((p) => `<li><label style="flex-direction:row;gap:8px;"><input type="checkbox" class="imp-prod" value="${esc(p.id)}"> ${esc(p.nome)} (${esc(p.categoriaNome || 'sem categoria')} / ${esc(p.marcaNome || 'sem marca')})</label></li>`).join('')}
    </ul>` : '<p class="msg">Nenhum produto impactado.</p>';

  const pesqHtml = impactos.pesquisas.length ? `
    <h4>Pesquisas/compras impactadas (${impactos.pesquisas.length})</h4>
    <ul class="impact-list">
      ${impactos.pesquisas.map((r) => `<li><label style=\"flex-direction:row;gap:8px;\"><input type=\"checkbox\" class=\"imp-pesq\" value=\"${esc(r.id)}\"> ${esc(fmtData(r.data_pesquisa))} - ${esc(r.produtoNome)} @ ${esc(r.mercadoNome)} (${esc(fmtMoeda(r.preco))})</label></li>`).join('')}
    </ul>` : '<p class="msg">Nenhuma pesquisa/compra impactada.</p>';

  const listaHtml = impactos.lista.length ? `
    <h4>Itens na lista de compras impactados (${impactos.lista.length})</h4>
    <ul class="impact-list">
      ${impactos.lista.map((i) => `<li><label style="flex-direction:row;gap:8px;"><input type="checkbox" class="imp-lista" value="${esc(i.id)}"> ${esc(i.produtoNome)} ${i.marcaNome ? '(' + esc(i.marcaNome) + ')' : ''}</label></li>`).join('')}
    </ul>` : '<p class="msg">Nenhum item da lista de compras impactado.</p>';

  const showProdutos = tipo === 'categoria' || tipo === 'marca' || tipo === 'subcategoria';
  const showLista = tipo === 'categoria' || tipo === 'marca' || tipo === 'prioridade' || tipo === 'subcategoria' || tipo === 'produto';

  const editFields = (tipo === 'produto')
    ? `<div class="form-grid" style="margin-top:10px;">
        <label>Novo nome<input type="text" id="g-edit-nome" value="${esc(nome)}"></label>
        <label>Categoria<select id="g-edit-categoria"></select></label>
        <label>Subcategoria<select id="g-edit-subcategoria"></select></label>
        <label>Marca / Tipo<select id="g-edit-marca"></select></label>
        <label>Unidade base<select id="g-edit-unidade"><option value="unidade">unidade</option><option value="kg">kg</option><option value="litro">litro</option><option value="metro">metro</option></select></label>
        <button type="button" id="btn-salvar-edicao-entidade">\uD83D\uDCBE Salvar edi\u00e7\u00e3o</button>
      </div>`
    : (tipo === 'subcategoria')
      ? `<div class="form-grid" style="margin-top:10px;">
          <label>Novo nome<input type="text" id="g-edit-nome" value="${esc(nome.includes(' / ') ? nome.split(' / ').slice(1).join(' / ') : nome)}"></label>
          <label>Categoria<select id="g-edit-categoria"></select></label>
          <button type="button" id="btn-salvar-edicao-entidade">\uD83D\uDCBE Salvar edi\u00e7\u00e3o</button>
        </div>`
      : `<div class="form-grid" style="margin-top:10px;">
          <label>Novo nome<input type="text" id="g-edit-nome" value="${esc(nome)}"></label>
          <button type="button" id="btn-salvar-edicao-entidade">\uD83D\uDCBE Salvar edi\u00e7\u00e3o</button>
        </div>`;

  div.innerHTML = `
    <div class="impact-box">
      <h4>Editar / excluir: ${esc(tipo)} "${esc(nome)}"</h4>
      ${editFields}
      ${showProdutos ? prodHtml : ''}
      ${pesqHtml}
      ${showLista ? listaHtml : ''}
      <div class="impact-actions">
        <button type="button" id="btn-del-selecionados" class="btn-small btn-danger">\uD83D\uDDD1 Excluir itens selecionados</button>
        <button type="button" id="btn-del-entidade" class="btn-small btn-danger">\uD83D\uDDD1 Excluir ${esc(tipo)} "${esc(nome)}"</button>
      </div>
      <p class="msg">Dica: marque os itens que deseja remover. Para excluir apenas o cadastro principal (ex.: categoria) sem apagar pesquisas, deixe as pesquisas desmarcadas. Produtos de categoria/marca excluída podem ficar sem categoria/marca (conforme regra do banco).</p>
      <p id="msg-impactos" class="msg"></p>
    </div>`;

  $('btn-del-selecionados').addEventListener('click', async () => {
    await excluirSelecionadosImpacto(tipo, id);
  });
  $('btn-del-entidade').addEventListener('click', async () => {
    await excluirEntidade(tipo, id, nome);
  });

  // preencher selects de edição
  if (tipo === 'produto' || tipo === 'subcategoria') {
    const catSel = $('g-edit-categoria');
    if (catSel) {
      catSel.innerHTML = '';
      db.categorias.forEach((c) => { const o=document.createElement('option'); o.value=c.id; o.textContent=c.nome; catSel.appendChild(o); });
      const obj = tipo === 'produto' ? db.produtos.find(p=>p.id===id) : (db.subcategorias||[]).find(s=>s.id===id);
      if (obj && obj.categoria_id) catSel.value = obj.categoria_id;
      catSel.addEventListener('change', () => populateSubcategoriaSelect('g-edit-subcategoria', catSel.value, '(nenhuma)'));
    }
    if (tipo === 'produto') {
      const prod = db.produtos.find(p=>p.id===id);
      populateSubcategoriaSelect('g-edit-subcategoria', prod ? prod.categoria_id : '', '(nenhuma)');
      const subSel = $('g-edit-subcategoria'); if (subSel && prod && prod.subcategoria_id) subSel.value = prod.subcategoria_id;
      const marcaSel = $('g-edit-marca');
      if (marcaSel) { marcaSel.innerHTML = '<option value="">(sem marca / tipo)</option>'; db.marcas.forEach(m=>{ const o=document.createElement('option'); o.value=m.id; o.textContent=m.nome; marcaSel.appendChild(o); }); if (prod && prod.marca_id) marcaSel.value = prod.marca_id; }
      const unSel = $('g-edit-unidade'); if (unSel && prod && prod.unidade_base) unSel.value = prod.unidade_base;
    }
  }
  const saveBtn = $('btn-salvar-edicao-entidade');
  if (saveBtn) saveBtn.addEventListener('click', async () => { await salvarEdicaoEntidade(tipo, id); });
}

async function excluirSelecionadosImpacto(tipo, entidadeId) {
  if (!canEdit()) { showMsg('msg-impactos', 'Apenas editores podem excluir.'); return; }
  const sb = await getSupabase(); if (!sb) return;
  const selPesq = Array.from(document.querySelectorAll('.imp-pesq:checked')).map((el) => el.value);
  const selProd = Array.from(document.querySelectorAll('.imp-prod:checked')).map((el) => el.value);
  const selLista = Array.from(document.querySelectorAll('.imp-lista:checked')).map((el) => el.value);
  if (!selPesq.length && !selProd.length && !selLista.length) { showMsg('msg-impactos', 'Selecione ao menos um item.'); return; }
  if (!confirm('Excluir os itens selecionados?')) return;

  // Ordem: pesquisas -> lista -> produtos
  for (const id of selPesq) {
    const { error } = await sb.from('pesquisas').delete().eq('id', id);
    if (error) { showMsg('msg-impactos', 'Erro ao excluir pesquisa: ' + error.message); return; }
  }
  for (const id of selLista) {
    const { error } = await sb.from('lista_compras').delete().eq('id', id);
    if (error) { showMsg('msg-impactos', 'Erro ao excluir item da lista: ' + error.message); return; }
  }
  for (const id of selProd) {
    // remove dependencias primeiro
    await sb.from('pesquisas').delete().eq('produto_id', id);
    await sb.from('lista_compras').delete().eq('produto_id', id);
    const { error } = await sb.from('produtos').delete().eq('id', id);
    if (error) { showMsg('msg-impactos', 'Erro ao excluir produto: ' + error.message); return; }
  }

  await loadData();
  populateForms();
  renderListPesquisas();
  renderHistorico();
  renderGuia();
  renderLista();
  renderImpactos();
  showMsg('msg-impactos', 'Itens selecionados excluídos.');
}

async function salvarEdicaoEntidade(tipo, id) {
  if (!canEdit()) { showMsg('msg-impactos', 'Apenas editores podem editar.'); return; }
  const sb = await getSupabase(); if (!sb) return;
  const nome = ($('g-edit-nome')?.value || '').trim();
  if (!nome) { showMsg('msg-impactos', 'Informe o nome.'); return; }

  let tabela = '';
  let payload = { nome };
  if (tipo === 'mercado') tabela = 'mercados';
  else if (tipo === 'categoria') tabela = 'categorias';
  else if (tipo === 'marca') tabela = 'marcas';
  else if (tipo === 'prioridade') tabela = 'prioridades';
  else if (tipo === 'subcategoria') {
    tabela = 'subcategorias';
    payload.categoria_id = $('g-edit-categoria')?.value || null;
    if (!payload.categoria_id) { showMsg('msg-impactos', 'Selecione a categoria.'); return; }
  } else if (tipo === 'produto') {
    tabela = 'produtos';
    payload.categoria_id = $('g-edit-categoria')?.value || null;
    payload.subcategoria_id = $('g-edit-subcategoria')?.value || null;
    payload.marca_id = $('g-edit-marca')?.value || null;
    payload.unidade_base = $('g-edit-unidade')?.value || 'unidade';
  } else return;

  const { error } = await sb.from(tabela).update(payload).eq('id', id);
  if (error) { showMsg('msg-impactos', 'Erro ao salvar: ' + error.message); return; }
  await loadData();
  populateForms();
  renderListPesquisas();
  renderHistorico();
  renderGuia();
  renderLista();
  renderImpactos();
  showMsg('msg-impactos', 'Alterações salvas.');
}

async function excluirEntidade(tipo, id, nome) {
  if (!canEdit()) { showMsg('msg-impactos', 'Apenas editores podem excluir.'); return; }
  const sb = await getSupabase(); if (!sb) return;
  const warn = (tipo === 'mercado')
    ? '\nAtenção: pesquisas desse mercado também serão removidas (cascade).'
    : (tipo === 'produto')
      ? '\nAtenção: pesquisas e itens da lista vinculados a este produto também serão removidos (cascade).'
      : '\nOs vínculos serão removidos (sem apagar automaticamente os produtos/pesquisas, salvo cascade do banco).';
  if (!confirm(`Excluir ${tipo} "${nome}"?${warn}`)) return;

  if (tipo === 'categoria') {
    await sb.from('produtos').update({ categoria_id: null }).eq('categoria_id', id);
    await sb.from('subcategorias').delete().eq('categoria_id', id);
  }
  if (tipo === 'marca') {
    await sb.from('produtos').update({ marca_id: null }).eq('marca_id', id);
    await sb.from('lista_compras').update({ marca_id: null }).eq('marca_id', id);
  }
  if (tipo === 'prioridade') {
    await sb.from('lista_compras').update({ prioridade_id: null }).eq('prioridade_id', id);
  }
  if (tipo === 'subcategoria') {
    await sb.from('produtos').update({ subcategoria_id: null }).eq('subcategoria_id', id);
    await sb.from('lista_compras').update({ subcategoria_id: null }).eq('subcategoria_id', id);
  }

  const tabela = tipo === 'mercado' ? 'mercados'
    : tipo === 'categoria' ? 'categorias'
    : tipo === 'marca' ? 'marcas'
    : tipo === 'prioridade' ? 'prioridades'
    : tipo === 'subcategoria' ? 'subcategorias'
    : tipo === 'produto' ? 'produtos' : '';
  if (!tabela) return;
  const { error } = await sb.from(tabela).delete().eq('id', id);
  if (error) { showMsg('msg-impactos', 'Erro ao excluir: ' + error.message); return; }

  await loadData();
  populateForms();
  renderListPesquisas();
  renderHistorico();
  renderGuia();
  renderLista();
  $('impactos-result').innerHTML = `<p class="msg">${tipo} excluído.</p>`;
}

function setupLista() {
  const lProd = $('l-produto');
  if (lProd) lProd.addEventListener('change', syncListaProdutoDefaults);
  const lCat = $('l-categoria');
  if (lCat) lCat.addEventListener('change', () => populateSubcategoriaSelect('l-subcategoria', lCat.value, '(automática)'));
  const form = $('form-lista');
  if (form) form.addEventListener('submit', async (e) => {
    e.preventDefault();
    if (!canEdit()) { showMsg('msg-lista', 'Apenas editores podem alterar a lista.'); return; }
    const sb = await getSupabase(); if (!sb) return;
    const produto_id = $('l-produto').value;
    const marca_id = null; // marca definida na compra/pesquisa (janela ITEM)
    const categoria_id = $('l-categoria') ? ($('l-categoria').value || null) : null;
    const prioridade_id = $('l-prioridade') ? ($('l-prioridade').value || null) : null;
    const quantidade = $('l-qtd').value.trim() || null;
    const unidade = $('l-unidade') ? ($('l-unidade').value.trim() || null) : null;
    const observacao = $('l-obs').value.trim() || null;
    if (!produto_id) { showMsg('msg-lista', 'Selecione um produto.'); return; }
    const subcategoria_id = $('l-subcategoria') ? ($('l-subcategoria').value || null) : null;
    let payload = { produto_id, marca_id, categoria_id, subcategoria_id, prioridade_id, quantidade, unidade, observacao };
    let error;
    const runSave = async (pl) => {
      if (editingListaId) return await sb.from('lista_compras').update(pl).eq('id', editingListaId);
      return await sb.from('lista_compras').insert([pl]);
    };
    ({ error } = await runSave(payload));
    let avisoFallback = '';
    if (error) {
      // fallback para bancos que ainda não têm as colunas novas
      const fallback = { produto_id, marca_id, quantidade, observacao };
      const r2 = await runSave(fallback);
      if (!r2.error) {
        error = null;
        avisoFallback = ' (salvo sem campos novos - execute o schema.sql no Supabase)';
      } else {
        error = r2.error;
      }
    }
    if (error) { showMsg('msg-lista', 'Erro: ' + error.message); console.error(error); return; }
    const wasEditing = !!editingListaId;
    cancelEditLista();
    await loadData();
    populateForms();
    renderLista();
    showMsg('msg-lista', (wasEditing ? 'Item atualizado.' : 'Item adicionado.') + avisoFallback);
  });

  const cancelBtn = $('btn-cancelar-lista');
  if (cancelBtn) cancelBtn.addEventListener('click', cancelEditLista);

  const listaDiv = $('lista-itens');
  if (listaDiv) listaDiv.addEventListener('click', async (e) => {
    const delBtn = e.target.closest('button[data-list-del]');
    const editBtn = e.target.closest('button[data-list-edit]');
    const regBtn = e.target.closest('button[data-list-reg]');
    if (regBtn) {
      const item = db.lista.find((i) => i.id === regBtn.getAttribute('data-list-reg'));
      if (item) {
        $('f-produto').value = item.produto_id || '';
        const prod = produtoMap.get(item.produto_id);
        const unSel = getUnidadSelect();
        if (unSel) unSel.value = item.unidade || (prod ? (prod.unidade_base || 'unidade') : 'unidade');
        $('f-obs').value = item.observacao || '';
        showMsg('form-msg', 'Registre o preço/compra para: ' + (item.produtoNome || '') + '. Marque "Houve compra efetiva?" se comprou.');
        document.getElementById('form-pesquisa').scrollIntoView({ behavior: 'smooth', block: 'start' });
      }
      return;
    }
    if (editBtn) {
      startEditLista(editBtn.getAttribute('data-list-edit'));
      return;
    }
    if (delBtn) {
      if (!canEdit()) { alert('Apenas editores podem excluir.'); return; }
      const id = delBtn.getAttribute('data-list-del');
      if (!confirm('Remover este item da lista?')) return;
      const sb = await getSupabase(); if (!sb) return;
      const { error } = await sb.from('lista_compras').delete().eq('id', id);
      if (error) { alert('Erro ao remover: ' + error.message); return; }
      if (editingListaId === id) cancelEditLista();
      await loadData();
      populateForms();
      renderLista();
      return;
    }
  });

  if (listaDiv) listaDiv.addEventListener('change', async (e) => {
    const toggle = e.target.closest('input[data-list-toggle]');
    if (!toggle) return;
    if (!canEdit()) { toggle.checked = !toggle.checked; return; }
    const id = toggle.getAttribute('data-list-toggle');
    const checked = toggle.checked;
    if (checked) toggle.checked = false; // aguarda confirmação no modal
    await toggleItemComprado(id, checked);
  });

  const btnModo = $('btn-modo-mercado');
  if (btnModo) btnModo.addEventListener('click', () => { renderModoMercado(); renderLista(); });
  const btnToggleMelhor = $('btn-toggle-melhor');
  if (btnToggleMelhor) btnToggleMelhor.addEventListener('click', () => {
    const el = $('modo-mercado-result');
    if (el) el.classList.toggle('hidden');
  });

  const btnCompraDireta = $('btn-compra-direta');
  if (btnCompraDireta) btnCompraDireta.addEventListener('click', () => abrirModalItemDireto('compra'));
  const btnPesquisaDireta = $('btn-pesquisa-direta');
  if (btnPesquisaDireta) btnPesquisaDireta.addEventListener('click', () => abrirModalItemDireto('pesquisa'));

  const btnLimpar = $('btn-limpar-lista');
  if (btnLimpar) btnLimpar.addEventListener('click', async () => {
    if (!canEdit()) { alert('Apenas editores podem excluir.'); return; }
    if (!db.lista.length) { showMsg('msg-lista', 'A lista j? est? vazia.'); return; }
    if (!confirm('Excluir TODOS os itens da lista de compras?')) return;
    const sb = await getSupabase(); if (!sb) return;
    const ids = db.lista.map((i) => i.id);
    const { error } = await sb.from('lista_compras').delete().in('id', ids);
    if (error) { alert('Erro ao excluir lista: ' + error.message); return; }
    await loadData();
    populateForms();
    renderLista();
    showMsg('msg-lista', 'Lista excluída.');
  });

  ['lf-categoria','lf-prioridade','lf-status','lm-mercado'].forEach((id) => {
    const el = $(id);
    if (el) el.addEventListener('change', renderLista);
  });
}

function setupFiltros() {
  ['h-produto','h-mercado','h-tipo','h-data-de','h-data-ate'].forEach((id) => {
    const el = $(id);
    if (el) {
      el.addEventListener('change', renderHistorico);
      el.addEventListener('input', renderHistorico);
    }
  });
  ['g-produto','g-categoria','g-mercado','g-marca','g-considerar-marca'].forEach((id) => {
    const el = $(id);
    if (el) el.addEventListener('change', renderGuia);
  });
}


function normalizarUnidadePreco(unidade, precoPago, qtdRef) {
  const u = (unidade || '').toLowerCase();
  let qtdBase = qtdRef;
  let unidadeBase = u || 'unidade';
  if (u === 'g') { qtdBase = qtdRef / 1000; unidadeBase = 'kg'; }
  else if (u === 'ml') { qtdBase = qtdRef / 1000; unidadeBase = 'litro'; }
  else if (u === 'kg') { unidadeBase = 'kg'; }
  else if (u === 'litro' || u === 'l') { unidadeBase = 'litro'; }
  else if (u === 'unidade' || u === 'un') { unidadeBase = 'unidade'; }
  else if (u === 'metro' || u === 'm') { unidadeBase = 'metro'; }
  const precoUnitBase = (qtdBase > 0) ? (precoPago / qtdBase) : 0;
  return { precoUnitBase, unidadeBase, qtdBase };
}

function calcularTotalItemModal() {
  const precoPago = parseFloat(($('im-preco-pago')?.value || '').replace(',', '.'));
  const qtdRef = parseFloat(($('im-qtd-ref')?.value || '').replace(',', '.'));
  const qtdComprada = parseFloat(($('im-qtd')?.value || '').replace(',', '.'));
  const unidade = $('im-unidade')?.value || 'unidade';
  const total = (!isNaN(precoPago) && !isNaN(qtdComprada)) ? (precoPago * qtdComprada) : (!isNaN(precoPago) ? precoPago : 0);

  let precoUnitBase = 0;
  let unidadeBase = unidade;
  if (!isNaN(precoPago) && !isNaN(qtdRef) && qtdRef > 0) {
    const norm = normalizarUnidadePreco(unidade, precoPago, qtdRef);
    precoUnitBase = norm.precoUnitBase;
    unidadeBase = norm.unidadeBase;
  } else if (!isNaN(precoPago)) {
    precoUnitBase = precoPago;
  }

  const elTotal = $('im-total');
  if (elTotal) elTotal.value = total ? fmtMoeda(total) : '';
  const elUnit = $('im-preco-unit');
  if (elUnit) elUnit.value = precoUnitBase ? (fmtMoeda(precoUnitBase) + ' / ' + unidadeBase) : '';

  return { precoPago, qtdRef, qtdComprada, total, precoUnitBase, unidadeBase, unidade };
}

function abrirModalItem(itemId) {
  const item = db.lista.find((i) => i.id === itemId);
  if (!item) return;
  pendingItemId = itemId;
  pendingItemDireto = null;
  const prod = produtoMap.get(item.produto_id);
  $('item-modal-title').textContent = 'ITEM';
  $('item-modal-produto').textContent = (item.produtoNome || '') + (item.marcaNome ? ' - ' + item.marcaNome : '');
  const wrap = $('im-produto-wrap'); if (wrap) wrap.classList.add('hidden');
  if ($('im-mercado')) $('im-mercado').value = $('lm-mercado')?.value || $('im-mercado').value || '';
  if ($('im-marca')) $('im-marca').value = item.marca_id || '';
  if ($('im-preco-pago')) $('im-preco-pago').value = '';
  if ($('im-qtd-ref')) $('im-qtd-ref').value = '1';
  if ($('im-qtd')) {
    const q = parseFloat((item.quantidade || '').replace(',', '.'));
    $('im-qtd').value = !isNaN(q) && q > 0 ? String(q) : '1';
  }
  const un = item.unidade || (prod ? (prod.unidade_base || 'unidade') : 'unidade');
  if ($('im-unidade')) $('im-unidade').value = ['kg','g','litro','ml','unidade','metro'].includes(un) ? un : 'unidade';
  if ($('im-obs')) $('im-obs').value = item.observacao || '';
  if ($('im-tipo')) $('im-tipo').value = 'compra';
  const btn = $('im-confirmar'); if (btn) btn.textContent = '\uD83D\uDCBE Salvar compra';
  if ($('im-data')) $('im-data').value = new Date().toISOString().slice(0,10);
  showMsg('im-msg', '');
  calcularTotalItemModal();
  $('item-modal').classList.remove('hidden');
}

function abrirModalItemDireto(tipo) {
  pendingItemId = null;
  pendingItemDireto = { tipo: tipo || 'compra' };
  $('item-modal-title').textContent = tipo === 'pesquisa' ? 'PESQUISA DE PRE\u00c7O' : 'CADASTRO DE COMPRA';
  $('item-modal-produto').textContent = 'Selecione o produto e registre os dados.';
  const wrap = $('im-produto-wrap'); if (wrap) wrap.classList.remove('hidden');
  const sel = $('im-produto');
  if (sel) {
    sel.innerHTML = '';
    db.produtos.forEach((p) => { const o=document.createElement('option'); o.value=p.id; o.textContent=p.nome; sel.appendChild(o); });
    const lprod = $('l-produto'); if (lprod && lprod.value) sel.value = lprod.value;
  }
  if ($('im-mercado')) $('im-mercado').value = $('lm-mercado')?.value || $('im-mercado').value || '';
  if ($('im-marca')) $('im-marca').value = '';
  if ($('im-preco-pago')) $('im-preco-pago').value = '';
  if ($('im-qtd-ref')) $('im-qtd-ref').value = '1';
  if ($('im-qtd')) $('im-qtd').value = '1';
  const prod = produtoMap.get($('im-produto')?.value);
  const un = prod ? (prod.unidade_base || 'unidade') : 'unidade';
  if ($('im-unidade')) $('im-unidade').value = ['kg','g','litro','ml','unidade','metro'].includes(un) ? un : 'unidade';
  if ($('im-obs')) $('im-obs').value = '';
  if ($('im-tipo')) $('im-tipo').value = tipo || 'compra';
  const btn = $('im-confirmar'); if (btn) btn.textContent = (tipo === 'pesquisa') ? '\uD83D\uDCBE Salvar pesquisa' : '\uD83D\uDCBE Salvar compra';
  if ($('im-data')) $('im-data').value = new Date().toISOString().slice(0,10);
  showMsg('im-msg', '');
  calcularTotalItemModal();
  $('item-modal').classList.remove('hidden');
}

function fecharModalItem(desmarcar) {
  const id = pendingItemId;
  pendingItemId = null;
  pendingItemDireto = null;
  $('item-modal').classList.add('hidden');
  showMsg('im-msg', '');
  const wrap = $('im-produto-wrap'); if (wrap) wrap.classList.add('hidden');
  if (desmarcar && id) renderLista();
}

async function confirmarModalItem() {
  if (!canEdit()) { showMsg('im-msg', 'Apenas editores podem registrar.'); return; }
  const item = pendingItemId ? db.lista.find((i) => i.id === pendingItemId) : null;
  const isDireto = !item && !!pendingItemDireto;
  if (!item && !isDireto) { showMsg('im-msg', 'Item n\u00e3o encontrado.'); return; }
  const sb = await getSupabase(); if (!sb) return;

  const mercadoId = $('im-mercado')?.value || '';
  const marca_id = $('im-marca')?.value || null;
  const { precoPago, qtdRef, qtdComprada, total, precoUnitBase, unidadeBase, unidade } = calcularTotalItemModal();
  const produtoId = item ? item.produto_id : ($('im-produto')?.value || '');
  const prod = produtoMap.get(produtoId);
  const obs = ($('im-obs')?.value || '').trim();
  const tipo = $('im-tipo')?.value || (pendingItemDireto?.tipo) || 'compra';
  const data = $('im-data')?.value || new Date().toISOString().slice(0,10);

  if (!produtoId) { showMsg('im-msg', 'Selecione o produto.'); return; }
  if (!mercadoId) { showMsg('im-msg', 'Selecione o mercado.'); return; }
  if (isNaN(precoPago) || precoPago < 0) { showMsg('im-msg', 'Informe o pre\u00e7o pago.'); return; }
  if (isNaN(qtdRef) || qtdRef <= 0) { showMsg('im-msg', 'Informe a quantidade da embalagem/fra\u00e7\u00e3o.'); return; }
  if (isNaN(qtdComprada) || qtdComprada <= 0) { showMsg('im-msg', 'Informe a quantidade comprada.'); return; }

  const precoParaComparacao = precoUnitBase > 0 ? precoUnitBase : precoPago;
  const unidadeParaComparacao = unidadeBase || unidade || 'unidade';

  const obsFinal = [
    obs,
    `Pago: ${fmtMoeda(precoPago)}`,
    `Qtd emb.: ${qtdRef} ${unidade}`,
    `Qtd comprada: ${qtdComprada}`,
    `Total: ${fmtMoeda(total)}`,
    `Pre\u00e7o/unid: ${fmtMoeda(precoParaComparacao)}/${unidadeParaComparacao}`
  ].filter(Boolean).join(' | ');

  const payload = {
    produto_id: produtoId,
    mercado_id: mercadoId,
    marca_id: marca_id,
    data_pesquisa: data,
    preco: Number(precoParaComparacao.toFixed(4)),
    unidade: unidadeParaComparacao,
    observacao: tipo === 'pesquisa' ? obsFinal : obs,
    data_compra: tipo === 'compra' ? data : null,
    observacao_compra: tipo === 'compra' ? obsFinal : null,
    preco_pago: Number(precoPago.toFixed(2)),
    quantidade_ref: Number(qtdRef.toFixed(4))
  };

  let { error } = await sb.from('pesquisas').insert([payload]);
  let avisoSchema = '';
  if (error && /column|Could not find/i.test(error.message || '')) {
    const fallback = { ...payload };
    delete fallback.preco_pago;
    delete fallback.quantidade_ref;
    const perdeuMarca = !!fallback.marca_id;
    delete fallback.marca_id;
    ({ error } = await sb.from('pesquisas').insert([fallback]));
    if (!error && (perdeuMarca || payload.preco_pago != null || payload.quantidade_ref != null)) {
      avisoSchema = ' (Aten??o: execute docs/schema.sql no Supabase para salvar marca/quantidade da embalagem.)';
    }
  }
  if (error) { showMsg('im-msg', 'Erro ao salvar: ' + error.message); return; }

  if (tipo === 'compra' && item) {
    const { error: e2 } = await sb.from('lista_compras').update({ comprado: true }).eq('id', item.id);
    if (e2) console.warn('N\u00e3o marcou comprado:', e2.message);
  }

  pendingItemId = null;
  pendingItemDireto = null;
  $('item-modal').classList.add('hidden');
  const wrap = $('im-produto-wrap'); if (wrap) wrap.classList.add('hidden');
  await loadData();
  populateForms();
  renderLista();
  renderListPesquisas();
  renderHistorico();
  renderGuia();
  showMsg('msg-lista', (tipo === 'compra' ? (item ? 'Compra registrada e item marcado como comprado.' : 'Compra cadastrada.') : 'Pesquisa registrada.') + avisoSchema);
}

function setupModal() {
  const cancel = $('im-cancelar');
  if (cancel) cancel.addEventListener('click', () => fecharModalItem(true));
  const confirmar = $('im-confirmar');
  if (confirmar) confirmar.addEventListener('click', confirmarModalItem);
  ['im-preco-pago','im-qtd-ref','im-qtd'].forEach((id) => {
    const el = $(id);
    if (el) el.addEventListener('input', calcularTotalItemModal);
  });
  const imUn = $('im-unidade');
  if (imUn) imUn.addEventListener('change', calcularTotalItemModal);
  const tipoEl = $('im-tipo');
  if (tipoEl) tipoEl.addEventListener('change', () => {
    const btn = $('im-confirmar');
    if (btn) btn.textContent = tipoEl.value === 'compra' ? '\uD83D\uDCBE Salvar compra' : '\uD83D\uDCBE Salvar pesquisa';
  });
  const imProd = $('im-produto');
  if (imProd) imProd.addEventListener('change', () => {
    const prod = produtoMap.get(imProd.value);
    if ($('im-unidade')) $('im-unidade').value = prod ? (prod.unidade_base || 'unidade') : 'unidade';
    calcularTotalItemModal();
  });
  const modal = $('item-modal');
  if (modal) modal.addEventListener('click', (e) => {
    if (e.target === modal) fecharModalItem(true);
  });
}

function setupCadastros() {
  const pCat = $('p-categoria');
  if (pCat) pCat.addEventListener('change', () => populateSubcategoriaSelect('p-subcategoria', pCat.value, '(nenhuma)'));
  const gTipo = $('g-tipo');
  if (gTipo) gTipo.addEventListener('change', () => { populateGerenciarSelect(); const r = $('impactos-result'); if (r) r.innerHTML = ''; });
  const subcatCat = $('subcat-categoria');
  if (subcatCat) subcatCat.addEventListener('change', renderCadastrosListas);

  const fcfg = $('form-config');
  if (fcfg) fcfg.addEventListener('submit', async (e) => {
    e.preventDefault();
    if (!canEdit()) { showMsg('msg-config', 'Apenas editores podem salvar.'); return; }
    const sb = await getSupabase(); if (!sb) return;
    const val = $('cfg-moeda').value || 'R$';
    const { error } = await sb.from('configuracoes').upsert([{ chave: 'moeda', valor: val }], { onConflict: 'chave' });
    if (error) { showMsg('msg-config', 'Erro: ' + error.message); return; }
    moeda = val;
    renderLista();
    renderListPesquisas();
    renderHistorico();
    renderGuia();
    showMsg('msg-config', 'Configuração salva.');
  });

  const btnImp = $('btn-ver-impactos');
  if (btnImp) btnImp.addEventListener('click', renderImpactos);

  const fm = $('form-mercado');
  if (fm) fm.addEventListener('submit', async (e) => {
    e.preventDefault();
    if (!canEdit()) { showMsg('msg-mercado', 'Apenas editores podem cadastrar.'); return; }
    const sb = await getSupabase(); if (!sb) return;
    const nome = $('m-nome').value.trim();
    const pais = $('m-pais').value.trim() || null;
    if (!nome) { showMsg('msg-mercado', 'Informe o nome.'); return; }
    let { error } = await sb.from('mercados').insert([{ nome, pais, cidade: pais }]);
    if (error && /column|Could not find/i.test(error.message||'')) {
      ({ error } = await sb.from('mercados').insert([{ nome, cidade: pais }]));
    }
    if (error) { showMsg('msg-mercado', 'Erro: ' + error.message); return; }
    fm.reset(); await loadData(); populateForms(); showMsg('msg-mercado', 'Mercado salvo.');
  });

  const fc = $('form-categoria');
  if (fc) fc.addEventListener('submit', async (e) => {
    e.preventDefault();
    if (!canEdit()) { showMsg('msg-categoria', 'Apenas editores podem cadastrar.'); return; }
    const sb = await getSupabase(); if (!sb) return;
    const nome = $('cat-nome').value.trim();
    if (!nome) { showMsg('msg-categoria', 'Informe o nome.'); return; }
    const { error } = await sb.from('categorias').insert([{ nome }]);
    if (error) { showMsg('msg-categoria', 'Erro: ' + error.message); return; }
    fc.reset(); await loadData(); populateForms(); showMsg('msg-categoria', 'Categoria salva.');
  });

  const fma = $('form-marca');
  if (fma) fma.addEventListener('submit', async (e) => {
    e.preventDefault();
    if (!canEdit()) { showMsg('msg-marca', 'Apenas editores podem cadastrar.'); return; }
    const sb = await getSupabase(); if (!sb) return;
    const nome = $('marca-nome').value.trim();
    if (!nome) { showMsg('msg-marca', 'Informe o nome.'); return; }
    const { error } = await sb.from('marcas').insert([{ nome }]);
    if (error) { showMsg('msg-marca', 'Erro: ' + error.message); return; }
    fma.reset(); await loadData(); populateForms(); showMsg('msg-marca', 'Marca salva.');
  });

  const fprio = $('form-prioridade');
  if (fprio) fprio.addEventListener('submit', async (e) => {
    e.preventDefault();
    if (!canEdit()) { showMsg('msg-prioridade', 'Apenas editores podem cadastrar.'); return; }
    const sb = await getSupabase(); if (!sb) return;
    const nome = $('prio-nome').value.trim();
    if (!nome) { showMsg('msg-prioridade', 'Informe o nome.'); return; }
    const { error } = await sb.from('prioridades').insert([{ nome }]);
    if (error) { showMsg('msg-prioridade', 'Erro: ' + error.message); return; }
    fprio.reset(); await loadData(); populateForms(); showMsg('msg-prioridade', 'Prioridade salva.');
  });

  const fsub = $('form-subcategoria');
  if (fsub) fsub.addEventListener('submit', async (e) => {
    e.preventDefault();
    if (!canEdit()) { showMsg('msg-subcategoria', 'Apenas editores podem cadastrar.'); return; }
    const sb = await getSupabase(); if (!sb) return;
    const categoria_id = $('subcat-categoria').value;
    const nome = $('subcat-nome').value.trim();
    if (!categoria_id || !nome) { showMsg('msg-subcategoria', 'Selecione a categoria e informe o nome.'); return; }
    const { error } = await sb.from('subcategorias').insert([{ categoria_id, nome }]);
    if (error) { showMsg('msg-subcategoria', 'Erro: ' + error.message); return; }
    const keepCat = $('subcat-categoria')?.value || '';
    fsub.reset();
    if ($('subcat-categoria') && keepCat) $('subcat-categoria').value = keepCat;
    await loadData(); populateForms(); showMsg('msg-subcategoria', 'Subcategoria salva.');
  });

  const fp = $('form-produto');
  if (fp) fp.addEventListener('submit', async (e) => {
    e.preventDefault();
    if (!canEdit()) { showMsg('msg-produto', 'Apenas editores podem cadastrar.'); return; }
    const sb = await getSupabase(); if (!sb) return;
    const nome = $('p-nome').value.trim();
    const categoria_id = $('p-categoria').value || null;
    const subcategoria_id = $('p-subcategoria') ? ($('p-subcategoria').value || null) : null;
    const marca_id = $('p-marca') ? ($('p-marca').value || null) : null;
    const unidade_base = $('p-unidade').value || 'unidade';
    if (!nome) { showMsg('msg-produto', 'Informe o nome.'); return; }
    const { error } = await sb.from('produtos').insert([{ nome, categoria_id, subcategoria_id, marca_id, unidade_base }]);
    if (error) { showMsg('msg-produto', 'Erro: ' + error.message); return; }
    fp.reset(); await loadData(); populateForms(); showMsg('msg-produto', 'Produto salvo.');
  });
}

// ===== UI de autenticação =====
function renderUserArea() {
  if (currentUser) {
    $('login-form').classList.add('hidden');
    $('user-info').classList.remove('hidden');
    $('user-nome').textContent = currentUser.email;
    $('user-role').textContent = currentUser.role === 'editor' ? 'editor' : 'consultor';
  } else {
    $('user-info').classList.add('hidden');
    $('login-form').classList.remove('hidden');
  }
}

async function handleLogin() {
  const email = $('login-email').value;
  const senha = $('login-senha').value;
  $('login-erro').textContent = '';
  const sb = await getSupabase();
  if (!sb) return;
  const { error } = await sb.auth.signInWithPassword({ email, password: senha });
  if (error) {
    $('login-erro').textContent = error.message;
    return;
  }
  // onAuthStateChange carrega os dados e atualiza a UI.
}

async function handleLogout() {
  const sb = await getSupabase();
  if (sb) {
    await sb.auth.signOut();
  }
  currentUser = null;
  renderUserArea();
}



function getUnidadSelect(){ return $('f-unid') || $('f-unidade') || null; }


function startEditLista(id) {
  if (!canEdit()) { showMsg('msg-lista', 'Apenas editores podem editar.'); return; }
  const item = db.lista.find((i) => i.id === id);
  if (!item) return;
  editingListaId = id;
  if ($('l-produto')) $('l-produto').value = item.produto_id || '';
  if ($('l-categoria')) $('l-categoria').value = item.categoria_id || (produtoMap.get(item.produto_id)?.categoria_id || '');
  populateSubcategoriaSelect('l-subcategoria', $('l-categoria')?.value || '', '(autom\u00e1tica)');
  if ($('l-subcategoria')) $('l-subcategoria').value = item.subcategoria_id || '';
  if ($('l-qtd')) $('l-qtd').value = item.quantidade || '';
  if ($('l-unidade')) $('l-unidade').value = item.unidade || (produtoMap.get(item.produto_id)?.unidade_base || '');
  if ($('l-prioridade')) $('l-prioridade').value = item.prioridade_id || '';
  if ($('l-obs')) $('l-obs').value = item.observacao || '';
  const btn = $('btn-salvar-lista'); if (btn) btn.textContent = '\uD83D\uDCBE Salvar altera\u00e7\u00f5es';
  const cancel = $('btn-cancelar-lista'); if (cancel) cancel.classList.remove('hidden');
  showMsg('msg-lista', 'Editando item da lista. Altere os campos e clique em "Salvar altera\u00e7\u00f5es".');
  document.getElementById('form-lista')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
}
function cancelEditLista() {
  editingListaId = null;
  const form = $('form-lista');
  if (form) form.reset();
  const btn = $('btn-salvar-lista'); if (btn) btn.textContent = '\u2795 Adicionar \u00e0 lista';
  const cancel = $('btn-cancelar-lista'); if (cancel) cancel.classList.add('hidden');
  showMsg('msg-lista','');
  syncListaProdutoDefaults();
}

function syncListaProdutoDefaults() {
  const prodId = $('l-produto')?.value || '';
  const prod = produtoMap.get(prodId);
  if (prod) {
    if ($('l-categoria') && !editingListaId) $('l-categoria').value = prod.categoria_id || '';
    populateSubcategoriaSelect('l-subcategoria', $('l-categoria')?.value || prod.categoria_id || '', '(autom\u00e1tica)');
    if ($('l-subcategoria') && !editingListaId && prod.subcategoria_id) $('l-subcategoria').value = prod.subcategoria_id;
    if ($('l-unidade')) $('l-unidade').value = prod.unidade_base || 'unidade';
  }
}


function getTotalCompra(r, qtdFallback) {
  const text = ((r && (r.observacao_compra || '')) + ' ' + ((r && r.observacao) || ''));
  const m = text.match(/Total:\s*(?:R\$|US\$|EUR|\$)\s*([0-9.,]+)/i);
  if (m) {
    const raw = m[1].trim();
    let v;
    if (raw.includes(',') && raw.includes('.')) v = parseFloat(raw.replace(/\./g,'').replace(',','.'));
    else v = parseFloat(raw.replace(',', '.'));
    if (!isNaN(v)) return v;
  }
  const mq = text.match(/Qtd:\s*([0-9.,]+)/i);
  let qtd = mq ? parseFloat(mq[1].replace(',', '.')) : NaN;
  if ((isNaN(qtd) || qtd <= 0) && qtdFallback != null) {
    const qf = parseFloat(String(qtdFallback).replace(',', '.'));
    if (!isNaN(qf) && qf > 0) qtd = qf;
  }
  const preco = Number(r && r.preco) || 0;
  if (!isNaN(qtd) && qtd > 0) return preco * qtd;
  return preco;
}
function getBestByProduto() {
  const map = new Map();
  for (const r of db.pesquisas) {
    const key = r.produto_id;
    if (!key) continue;
    const prev = map.get(key);
    if (!prev || Number(r.preco) < Number(prev.preco)) map.set(key, r);
  }
  return map;
}

async function toggleItemComprado(itemId, checked) {
  if (!canEdit()) { renderLista(); return; }
  const sb = await getSupabase(); if (!sb) return;
  if (checked) { abrirModalItem(itemId); return; }
  const { error } = await sb.from('lista_compras').update({ comprado: false }).eq('id', itemId);
  if (error) { alert('Erro ao desmarcar: ' + error.message); return; }
  await loadData();
  renderLista();
}

function populateSubcategoriaSelect(selectId, categoriaId, placeholder) {
  const sel = $(selectId);
  if (!sel) return;
  const current = sel.value;
  sel.innerHTML = '';
  const opt0 = document.createElement('option');
  opt0.value = '';
  opt0.textContent = placeholder || '(nenhuma)';
  sel.appendChild(opt0);
  (db.subcategorias || [])
    .filter((s) => !categoriaId || s.categoria_id === categoriaId)
    .sort((a,b)=> (a.nome||'').localeCompare(b.nome||'', 'pt-BR'))
    .forEach((s) => {
      const o = document.createElement('option');
      o.value = s.id;
      o.textContent = s.nome;
      sel.appendChild(o);
    });
  if (current) sel.value = current;
}

function getImpactos(tipo, id) {
  const impactos = { produtos: [], pesquisas: [], lista: [] };
  if (tipo === 'categoria') {
    impactos.produtos = db.produtos.filter((p) => p.categoria_id === id);
    impactos.pesquisas = db.pesquisas.filter((r) => impactos.produtos.some((p) => p.id === r.produto_id));
    impactos.lista = db.lista.filter((i) => impactos.produtos.some((p) => p.id === i.produto_id) || i.categoria_id === id);
  } else if (tipo === 'subcategoria') {
    impactos.produtos = db.produtos.filter((p) => p.subcategoria_id === id);
    impactos.pesquisas = db.pesquisas.filter((r) => impactos.produtos.some((p) => p.id === r.produto_id));
    impactos.lista = db.lista.filter((i) => impactos.produtos.some((p) => p.id === i.produto_id) || i.subcategoria_id === id);
  } else if (tipo === 'marca') {
    impactos.produtos = db.produtos.filter((p) => p.marca_id === id);
    impactos.pesquisas = db.pesquisas.filter((r) => impactos.produtos.some((p) => p.id === r.produto_id));
    impactos.lista = db.lista.filter((i) => i.marca_id === id || impactos.produtos.some((p) => p.id === i.produto_id));
  } else if (tipo === 'prioridade') {
    impactos.lista = db.lista.filter((i) => i.prioridade_id === id);
  } else if (tipo === 'produto') {
    impactos.pesquisas = db.pesquisas.filter((r) => r.produto_id === id);
    impactos.lista = db.lista.filter((i) => i.produto_id === id);
  } else if (tipo === 'mercado') {
    impactos.pesquisas = db.pesquisas.filter((r) => r.mercado_id === id);
  }
  return impactos;
}

function populateGerenciarSelect() {
  const tipo = $('g-tipo')?.value || 'mercado';
  const sel = $('g-item');
  if (!sel) return;
  sel.innerHTML = '';
  let items = [];
  if (tipo === 'mercado') items = db.mercados.map((m)=>({id:m.id, nome:m.nome}));
  if (tipo === 'categoria') items = db.categorias.map((c)=>({id:c.id, nome:c.nome}));
  if (tipo === 'subcategoria') items = (db.subcategorias||[]).map((s)=>({id:s.id, nome:(s.categoriaNome? s.categoriaNome+' / ' : '') + s.nome}));
  if (tipo === 'marca') items = db.marcas.map((m)=>({id:m.id, nome:m.nome}));
  if (tipo === 'prioridade') items = (db.prioridades||[]).map((p)=>({id:p.id, nome:p.nome}));
  if (tipo === 'produto') items = db.produtos.map((p)=>({id:p.id, nome:p.nome}));
  items.sort((a,b)=> (a.nome||'').localeCompare(b.nome||'', 'pt-BR'));
  items.forEach((it) => {
    const o = document.createElement('option');
    o.value = it.id;
    o.textContent = it.nome;
    sel.appendChild(o);
  });
}

function renderModoMercado() {
  const mercadoId = $('lm-mercado')?.value || '';
  const div = $('modo-mercado-result');
  if (!div) return;
  if (!mercadoId) { div.innerHTML = '<p class="msg">Selecione um mercado.</p>'; return; }
  const bestByProduto = getBestByProduto();
  const itens = db.lista.filter((i) => !i.comprado).sort((a,b)=> (a.produtoNome||'').localeCompare(b.produtoNome||'', 'pt-BR'));
  if (!itens.length) { div.innerHTML = '<p class="msg">Nenhum item pendente na lista.</p>'; return; }

  const rows = itens.map((item) => {
    const best = bestByProduto.get(item.produto_id);
    const precoNeste = db.pesquisas
      .filter((r) => r.produto_id === item.produto_id && r.mercado_id === mercadoId)
      .sort((a,b)=> (Number(a.preco)-Number(b.preco)))[0];
    const valeAqui = !!(best && best.mercado_id === mercadoId);
    return {
      produto: item.produtoNome || '',
      melhorMercado: best ? best.mercadoNome : 'Sem dados',
      melhorPreco: best ? Number(best.preco) : null,
      unidade: best ? best.unidade : (item.unidade || ''),
      precoAqui: precoNeste ? Number(precoNeste.preco) : null,
      valeAqui
    };
  }).sort((a,b)=> (b.valeAqui - a.valeAqui) || (a.produto||'').localeCompare(b.produto||'', 'pt-BR'));

  div.innerHTML = `<table class="data-table"><thead><tr><th>Produto</th><th>Melhor mercado</th><th>Melhor pre\u00e7o</th><th>Pre\u00e7o aqui</th><th>Unid.</th><th>Comprar aqui?</th></tr></thead><tbody>${
    rows.map((r)=> `<tr class="${r.valeAqui ? 'best-price' : ''}">
      <td>${esc(r.produto)}</td>
      <td>${esc(r.melhorMercado)}</td>
      <td>${r.melhorPreco!=null?fmtMoeda(r.melhorPreco):'\u2014'}</td>
      <td>${r.precoAqui!=null?fmtMoeda(r.precoAqui):'\u2014'}</td>
      <td>${esc(r.unidade||'\u2014')}</td>
      <td>${r.valeAqui ? '\u2B50 Sim' : 'N\u00e3o'}</td>
    </tr>`).join('')
  }</tbody></table>`;
}

// ===== Tabs =====
function switchTab(tabName) {
  document.querySelectorAll('.tab').forEach((btn) => {
    btn.classList.toggle('active', btn.getAttribute('data-tab') === tabName);
  });
  document.querySelectorAll('.tab-pane').forEach((sec) => {
    sec.classList.toggle('active', sec.id === 'section-' + tabName);
  });
}
function setupTabs() {
  document.querySelectorAll('.tab').forEach((btn) => {
    btn.addEventListener('click', () => switchTab(btn.getAttribute('data-tab')));
  });
}

// ===== Pesquisa form (edição no histórico) =====
function setupForm() {
  const form = $('form-pesquisa');
  if (!form) return;
  form.addEventListener('submit', handleFormSubmit);
  const checkbox = $('f-compra');
  if (checkbox) checkbox.addEventListener('change', () => {
    const box = $('compra-fields');
    if (box) box.classList.toggle('hidden', !checkbox.checked);
  });
  const cancelBtn = $('btn-cancelar-edicao');
  if (cancelBtn) cancelBtn.addEventListener('click', cancelEditPesquisa);
}

async function handleFormSubmit(e) {
  e.preventDefault();
  if (!canEdit()) { showMsg('form-msg', 'Apenas editores podem salvar.'); return; }
  const sb = await getSupabase(); if (!sb) return;
  const produto_id = $('f-produto')?.value || '';
  const mercado_id = $('f-mercado')?.value || '';
  const marca_id = $('f-marca')?.value || null;
  console.log('[DEBUG] marca_id lido do form:', marca_id, 'editingPesquisaId:', editingPesquisaId);
  const data_pesquisa = $('f-date')?.value || '';
  const preco = parseFloat(($('f-preco')?.value || '').replace(',', '.'));
  const unidade = getUnidadSelect()?.value || 'unidade';
  const observacao = ($('f-obs')?.value || '').trim() || null;
  const compra = !!$('f-compra')?.checked;
  const data_compra = compra ? ($('f-data-compra')?.value || data_pesquisa) : null;
  const observacao_compra = compra ? (($('f-obs-compra')?.value || '').trim() || null) : null;
  if (!produto_id || !mercado_id || !data_pesquisa || isNaN(preco)) { showMsg('form-msg', 'Preencha produto, mercado, data e pre\u00e7o.'); return; }
  const payload = { produto_id, mercado_id, marca_id, data_pesquisa, preco, unidade, observacao, data_compra, observacao_compra };
  let error;
  if (editingPesquisaId) ({ error } = await sb.from('pesquisas').update(payload).eq('id', editingPesquisaId));
  else ({ error } = await sb.from('pesquisas').insert([payload]));
  let avisoSchema2 = '';
  if (error && /column|Could not find|marca_id/i.test(error.message || '')) {
    const fallback = { ...payload };
    const perdeuMarca = !!fallback.marca_id;
    delete fallback.marca_id;
    delete fallback.preco_pago;
    delete fallback.quantidade_ref;
    if (editingPesquisaId) ({ error } = await sb.from('pesquisas').update(fallback).eq('id', editingPesquisaId));
    else ({ error } = await sb.from('pesquisas').insert([fallback]));
    if (!error && (perdeuMarca || payload.preco_pago != null || payload.quantidade_ref != null)) {
      avisoSchema2 = ' (Aten??o: execute docs/schema.sql no Supabase para salvar marca/quantidade da embalagem.)';
    }
  }
  if (error) { showMsg('form-msg', 'Erro: ' + error.message); console.error(error); return; }
  const wasEditing = !!editingPesquisaId;
  const msgText = (wasEditing ? 'Registro atualizado.' : 'Pesquisa salva.') + (typeof avisoSchema2 !== 'undefined' ? avisoSchema2 : '');
  cancelEditPesquisa();
  await loadData();
  populateForms();
  renderListPesquisas();
  renderHistorico();
  renderGuia();
  renderLista();
  const panel = $('edit-pesquisa-panel'); if (panel) panel.classList.remove('hidden');
  showMsg('form-msg', msgText);
}

function startEditPesquisa(id) {
  if (!canEdit()) { showMsg('form-msg', 'Apenas editores podem editar.'); return; }
  const r = db.pesquisas.find((p) => p.id === id);
  if (!r) return;
  editingPesquisaId = id;
  if ($('f-produto')) $('f-produto').value = r.produto_id || '';
  if ($('f-mercado')) $('f-mercado').value = r.mercado_id || '';
  if ($('f-marca')) $('f-marca').value = r.marca_id || '';
  if ($('f-date')) $('f-date').value = r.data_pesquisa || '';
  const unidadSelect = getUnidadSelect();
  if (unidadSelect) unidadSelect.value = r.unidade || 'unidade';
  if ($('f-preco')) $('f-preco').value = r.preco ?? '';
  if ($('f-obs')) $('f-obs').value = r.observacao || '';
  const hasCompra = !!r.data_compra;
  if ($('f-compra')) $('f-compra').checked = hasCompra;
  if ($('compra-fields')) $('compra-fields').classList.toggle('hidden', !hasCompra);
  if ($('f-data-compra')) $('f-data-compra').value = r.data_compra || '';
  if ($('f-obs-compra')) $('f-obs-compra').value = r.observacao_compra || '';
  if ($('btn-salvar')) $('btn-salvar').textContent = '\uD83D\uDCBE Salvar altera\u00e7\u00f5es';
  if ($('btn-cancelar-edicao')) $('btn-cancelar-edicao').classList.remove('hidden');
  showMsg('form-msg', 'Editando registro. Altere os campos e clique em "Salvar altera\u00e7\u00f5es".');
  const panel = $('edit-pesquisa-panel');
  if (panel) panel.classList.remove('hidden');
  switchTab('historico');
  if (panel) panel.scrollIntoView({ behavior: 'smooth', block: 'start' });
}

function cancelEditPesquisa() {
  editingPesquisaId = null;
  const form = $('form-pesquisa');
  if (form) form.reset();
  if ($('f-compra')) $('f-compra').checked = false;
  if ($('compra-fields')) $('compra-fields').classList.add('hidden');
  if ($('btn-salvar')) $('btn-salvar').textContent = '\uD83D\uDCBE Salvar registro';
  const cancelBtn = $('btn-cancelar-edicao');
  if (cancelBtn) cancelBtn.classList.add('hidden');
  const panel = $('edit-pesquisa-panel'); if (panel) panel.classList.add('hidden');
  showMsg('form-msg', '');
}

// ===== Comparar =====
function renderComparar() {
  const produtoId = $('c-produto')?.value || '';
  const considerarMarca = ($('c-considerar-marca')?.value === 'sim');
  const div = $('comparar-result');
  if (!div) return;
  if (!produtoId) { div.innerHTML = '<p>Selecione um produto.</p>'; return; }
  let rows = db.pesquisas.filter((r) => r.produto_id === produtoId)
    .sort((a,b)=> (Number(a.preco)-Number(b.preco)) || (a.mercadoNome||'').localeCompare(b.mercadoNome||'', 'pt-BR') || (a.marcaNome||'').localeCompare(b.marcaNome||'', 'pt-BR'));
  if (!rows.length) { div.innerHTML = '<p>Nenhuma pesquisa encontrada para este produto.</p>'; return; }

  if (considerarMarca) {
    // mostra por marca (cada registro) mas destaca melhor por marca
    const bestByMarca = new Map();
    rows.forEach((r) => {
      const k = r.marca_id || '__sem__';
      const prev = bestByMarca.get(k);
      if (!prev || Number(r.preco) < Number(prev.preco)) bestByMarca.set(k, r);
    });
    const html = rows.map((r) => {
      const best = bestByMarca.get(r.marca_id || '__sem__');
      const isBest = best && best.id === r.id;
      return `<tr class="${isBest?'best-price':''}">
        <td>${esc(r.mercadoNome)}</td>
        <td>${esc(r.marcaNome || '—')}</td>
        <td>${fmtMoeda(r.preco)}</td>
        <td>${esc(r.unidade||'')}</td>
        <td>${esc(fmtData(r.data_pesquisa))}</td>
        <td>${r.data_compra ? 'Compra' : 'Pesquisa'}</td>
      </tr>`;
    }).join('');
    div.innerHTML = `<p class="msg">Compara\u00e7\u00e3o considerando marca (melhor por marca destacado).</p>
    <table class="data-table"><thead><tr><th>Mercado</th><th>Marca / Tipo</th><th>Pre\u00e7o/unid.</th><th>Unid.</th><th>Data</th><th>Tipo</th></tr></thead><tbody>${html}</tbody></table>`;
    return;
  }

  const melhor = rows[0];
  const html = rows.map((r) => `<tr class="${r.id===melhor.id?'best-price':''}">
    <td>${esc(r.mercadoNome)}</td>
    <td>${esc(r.marcaNome || '—')}</td>
    <td>${fmtMoeda(r.preco)}</td>
    <td>${esc(r.unidade||'')}</td>
    <td>${esc(fmtData(r.data_pesquisa))}</td>
    <td>${r.data_compra ? 'Compra' : 'Pesquisa'}</td>
  </tr>`).join('');
  div.innerHTML = `<p class="msg"><strong>Melhor pre\u00e7o (ignorando marca):</strong> ${esc(melhor.mercadoNome)} - ${fmtMoeda(melhor.preco)} / ${esc(melhor.unidade||'')}</p>
  <table class="data-table"><thead><tr><th>Mercado</th><th>Marca / Tipo</th><th>Pre\u00e7o/unid.</th><th>Unid.</th><th>Data</th><th>Tipo</th></tr></thead><tbody>${html}</tbody></table>`;
}

function setupHistoricoFilters() { /* filtros ligados em setupFiltros */ }


function updateSupabaseConfigStatus(msg, type) {
  const status = $('status-config-supabase');
  const cfg = (typeof getSupabaseConfig === 'function') ? getSupabaseConfig() : {url:'',anonKey:''};
  const has = !!(cfg.url && cfg.anonKey);
  if ($('cfg-supabase-url') && !$('cfg-supabase-url').value && cfg.url) $('cfg-supabase-url').value = cfg.url;
  if ($('cfg-supabase-key') && !$('cfg-supabase-key').value && cfg.anonKey) $('cfg-supabase-key').value = cfg.anonKey;
  if (status) {
    status.className = 'msg ' + (type || (has ? 'ok' : ''));
    status.textContent = msg || (has ? 'Configura\u00e7\u00e3o detectada para: ' + cfg.url : 'Nenhuma configura\u00e7\u00e3o do Supabase encontrada. Preencha acima para usar seu pr\u00f3prio banco.');
  }
}


const BACKUP_TABLES = [
  'categorias',
  'marcas',
  'prioridades',
  'mercados',
  'subcategorias',
  'produtos',
  'pesquisas',
  'lista_compras',
  'configuracoes'
];

function downloadJson(filename, data) {
  const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

async function exportarBackupDados() {
  if (!canEdit()) { showMsg('msg-backup', 'Apenas editores podem fazer backup/restaura??o.'); return; }
  const sb = await getSupabase(); if (!sb) { showMsg('msg-backup', 'Supabase n?o configurado.'); return; }
  showMsg('msg-backup', 'Gerando backup...');
  try {
    const tables = {};
    for (const t of BACKUP_TABLES) {
      let all = [];
      let from = 0;
      const pageSize = 1000;
      while (true) {
        const { data, error } = await sb.from(t).select('*').range(from, from + pageSize - 1);
        if (error) throw new Error(t + ': ' + error.message);
        const chunk = data || [];
        all = all.concat(chunk);
        if (chunk.length < pageSize) break;
        from += pageSize;
      }
      tables[t] = all;
    }
    const payload = {
      app: 'acompanhamento-precos',
      version: 1,
      exported_at: new Date().toISOString(),
      tables
    };
    const stamp = new Date().toISOString().slice(0,19).replace(/[:T]/g,'-');
    downloadJson('backup-acompanhamento-precos-' + stamp + '.json', payload);
    const total = Object.values(tables).reduce((n, arr) => n + arr.length, 0);
    showMsg('msg-backup', 'Backup gerado com sucesso (' + total + ' registros).');
  } catch (err) {
    console.error(err);
    showMsg('msg-backup', 'Erro ao gerar backup: ' + (err.message || err));
  }
}

async function limparTabela(sb, tabela) {
  if (tabela === 'configuracoes') {
    return await sb.from(tabela).delete().neq('chave', '__never__');
  }
  return await sb.from(tabela).delete().not('id', 'is', null);
}

async function apagarTodosDados() {
  if (!canEdit()) { showMsg('msg-backup', 'Apenas editores podem fazer isso.'); return; }
  const sb = await getSupabase(); if (!sb) { showMsg('msg-backup', 'Supabase n?o configurado.'); return; }
  if (!confirm('Tem certeza que deseja APAGAR TODOS os dados (produtos, compras, pesquisas, categorias etc.)?')) return;
  if (!confirm('Confirma??o final: isso N?O pode ser desfeito. Deseja continuar?')) return;
  showMsg('msg-backup', 'Apagando dados...');
  try {
    const ordemDelete = ['lista_compras','pesquisas','produtos','subcategorias','prioridades','marcas','categorias','mercados','configuracoes'];
    for (const t of ordemDelete) {
      const { error } = await limparTabela(sb, t);
      if (error) throw new Error(t + ': ' + error.message);
    }
    moeda = 'R$';
    await loadData();
    populateForms();
    renderListPesquisas();
    renderHistorico();
    renderGuia();
    renderLista();
    showMsg('msg-backup', 'Todos os dados foram apagados. Voc? j? pode come?ar do zero.');
  } catch (err) {
    console.error(err);
    showMsg('msg-backup', 'Erro ao apagar dados: ' + (err.message || err));
  }
}

async function restaurarBackupDados(file) {
  if (!canEdit()) { showMsg('msg-backup', 'Apenas editores podem fazer backup/restaura??o.'); return; }
  const sb = await getSupabase(); if (!sb) { showMsg('msg-backup', 'Supabase n?o configurado.'); return; }
  if (!file) return;
  showMsg('msg-backup', 'Lendo arquivo de backup...');
  try {
    const text = await file.text();
    const backup = JSON.parse(text);
    if (!backup || typeof backup !== 'object' || !backup.tables || typeof backup.tables !== 'object') {
      throw new Error('Arquivo de backup inv?lido.');
    }
    const tables = backup.tables;
    const total = BACKUP_TABLES.reduce((n, t) => n + (Array.isArray(tables[t]) ? tables[t].length : 0), 0);
    if (!confirm('Restaurar backup com ' + total + ' registros?\n\nIsso vai SUBSTITUIR os dados atuais pelos dados do backup.')) return;
    if (!confirm('Confirma??o final: os dados atuais ser?o apagados e substitu?dos pelo backup. Continuar?')) return;

    showMsg('msg-backup', 'Restaurando backup...');
    const ordemDelete = ['lista_compras','pesquisas','produtos','subcategorias','prioridades','marcas','categorias','mercados','configuracoes'];
    for (const t of ordemDelete) {
      const { error } = await limparTabela(sb, t);
      if (error) throw new Error('Limpar ' + t + ': ' + error.message);
    }

    const ordemInsert = ['categorias','marcas','prioridades','mercados','subcategorias','produtos','pesquisas','lista_compras','configuracoes'];
    for (const t of ordemInsert) {
      const rows = Array.isArray(tables[t]) ? tables[t] : [];
      if (!rows.length) continue;
      // inserir em lotes para evitar payload grande
      const chunkSize = 200;
      for (let i = 0; i < rows.length; i += chunkSize) {
        const chunk = rows.slice(i, i + chunkSize);
        const { error } = await sb.from(t).insert(chunk);
        if (error) throw new Error('Inserir ' + t + ': ' + error.message);
      }
    }

    await loadData();
    populateForms();
    renderListPesquisas();
    renderHistorico();
    renderGuia();
    renderLista();
    showMsg('msg-backup', 'Backup restaurado com sucesso (' + total + ' registros).');
  } catch (err) {
    console.error(err);
    showMsg('msg-backup', 'Erro ao restaurar backup: ' + (err.message || err));
  } finally {
    const inp = $('input-restaurar-backup');
    if (inp) inp.value = '';
  }
}

function setupBackup() {
  const btnBackup = $('btn-backup-dados');
  if (btnBackup) btnBackup.addEventListener('click', exportarBackupDados);
  const btnLimpar = $('btn-limpar-dados');
  if (btnLimpar) btnLimpar.addEventListener('click', apagarTodosDados);
  const btnRestore = $('btn-restaurar-dados');
  const inputRestore = $('input-restaurar-backup');
  if (btnRestore && inputRestore) {
    btnRestore.addEventListener('click', () => inputRestore.click());
    inputRestore.addEventListener('change', async (e) => {
      const file = e.target.files && e.target.files[0];
      if (file) await restaurarBackupDados(file);
    });
  }
}

function setupConfigSupabase() {
  updateSupabaseConfigStatus();
  const form = $('form-supabase-config');
  if (form) form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const url = ($('cfg-supabase-url')?.value || '').trim();
    const key = ($('cfg-supabase-key')?.value || '').trim();
    if (!url || !key) { showMsg('msg-config-supabase', 'Preencha URL e chave.'); return; }
    saveSupabaseConfig(url, key);
    resetSupabaseClient();
    showMsg('msg-config-supabase', 'Configura\u00e7\u00e3o salva neste navegador. Recarregando...');
    updateSupabaseConfigStatus('Configura\u00e7\u00e3o salva. Recarregando...', 'ok');
    setTimeout(() => location.reload(), 600);
  });

  const btnClear = $('btn-limpar-config-supabase');
  if (btnClear) btnClear.addEventListener('click', () => {
    if (!confirm('Limpar configura\u00e7\u00e3o local deste navegador?')) return;
    clearSupabaseConfig();
    resetSupabaseClient();
    if ($('cfg-supabase-url')) $('cfg-supabase-url').value = '';
    if ($('cfg-supabase-key')) $('cfg-supabase-key').value = '';
    showMsg('msg-config-supabase', 'Configura\u00e7\u00e3o local removida. Recarregue a p\u00e1gina.');
    updateSupabaseConfigStatus('Configura\u00e7\u00e3o local removida.', '');
  });

  const btnTest = $('btn-testar-config-supabase');
  if (btnTest) btnTest.addEventListener('click', async () => {
    const url = ($('cfg-supabase-url')?.value || '').trim();
    const key = ($('cfg-supabase-key')?.value || '').trim();
    if (!url || !key) { showMsg('msg-config-supabase', 'Preencha URL e chave para testar.'); return; }
    showMsg('msg-config-supabase', 'Testando conex\u00e3o...');
    try {
      const lib = window.supabase;
      if (!lib) throw new Error('Biblioteca Supabase n\u00e3o carregou.');
      const temp = lib.createClient(url, key);
      const { error } = await temp.from('produtos').select('id').limit(1);
      if (error) throw error;
      showMsg('msg-config-supabase', 'Conex\u00e3o OK. Clique em "Salvar configura\u00e7\u00e3o".');
      updateSupabaseConfigStatus('Conex\u00e3o testada com sucesso.', 'ok');
    } catch (err) {
      showMsg('msg-config-supabase', 'Falha no teste: ' + (err.message || err));
      updateSupabaseConfigStatus('Falha no teste de conex\u00e3o.', 'err');
    }
  });

  const btnCopy = $('btn-copiar-config-supabase');
  if (btnCopy) btnCopy.addEventListener('click', async () => {
    const url = ($('cfg-supabase-url')?.value || '').trim();
    const key = ($('cfg-supabase-key')?.value || '').trim();
    if (!url || !key) { showMsg('msg-config-supabase', 'Preencha URL e chave antes de copiar.'); return; }
    const texto = 'Configura\u00e7\u00e3o do app (Supabase)\nURL: ' + url + '\nChave (publishable/anon): ' + key;
    try {
      await navigator.clipboard.writeText(texto);
      showMsg('msg-config-supabase', 'URL e chave copiadas.');
    } catch {
      const ta = document.createElement('textarea');
      ta.value = texto; document.body.appendChild(ta); ta.select(); document.execCommand('copy'); ta.remove();
      showMsg('msg-config-supabase', 'URL e chave copiadas.');
    }
  });

  const btnWhats = $('btn-whatsapp-config-supabase');
  if (btnWhats) btnWhats.addEventListener('click', () => {
    const url = ($('cfg-supabase-url')?.value || '').trim();
    const key = ($('cfg-supabase-key')?.value || '').trim();
    if (!url || !key) { showMsg('msg-config-supabase', 'Preencha URL e chave antes de compartilhar.'); return; }
    const texto = 'Configura\u00e7\u00e3o do app (Supabase)\nURL: ' + url + '\nChave (publishable/anon): ' + key;
    window.open('https://wa.me/?text=' + encodeURIComponent(texto), '_blank');
  });
}

// ===== Init =====
async function init() {
  const sb = await getSupabase();

  setupTabs();
  setupForm();
  setupHistoricoFilters();
  setupLista();
  setupFiltros();
  setupModal();
  setupCadastros();
  setupConfigSupabase();
  setupBackup();
  $('btn-comparar')?.addEventListener('click', renderComparar);
  $('btn-login')?.addEventListener('click', handleLogin);
  $('btn-sair')?.addEventListener('click', handleLogout);

  if (!sb) {
    updateSupabaseConfigStatus();
    showMsg('login-erro', 'Supabase n\u00e3o configurado. Abra a aba Configura\u00e7\u00e3o para conectar seu banco.');
    // permite usar a aba de configura\u00e7\u00e3o mesmo sem banco
    return;
  }

  async function applySession(session) {
    if (session) {
      await loadUserProfile(session.user);
      await loadData();
      populateForms();
      renderListPesquisas();
      renderHistorico();
      renderGuia();
      renderLista();
    } else {
      currentUser = null;
      db = { mercados: [], categorias: [], marcas: [], produtos: [], pesquisas: [], lista: [], prioridades: [], subcategorias: [] };
      mercadoMap = new Map();
      produtoMap = new Map();
      catMap = new Map();
      marcaMap = new Map();
      renderUserArea();
      populateForms();
      renderListPesquisas();
      renderHistorico();
      renderGuia();
      renderLista();
    }
  }

  const { data: sessionData } = await sb.auth.getSession();
  await applySession(sessionData.session);

  sb.auth.onAuthStateChange(async (_event, session) => {
    if (_event === 'INITIAL_SESSION') return;
    await applySession(session);
  });
}

init();
