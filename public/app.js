import { SUPABASE_URL, SUPABASE_KEY } from './config.js';
import { acompanhada, progresso, filmesDaCategoria, filmesDaEdicao } from './progresso.js';

const $ = (id) => document.getElementById(id);
const el = (tag, props = {}, ...filhos) => {
  const no = Object.assign(document.createElement(tag), props);
  no.append(...filhos);
  return no;
};

// O que está aberto agora. Para liberar outra edição que já está em dados.json, inclua o id aqui.
const ABERTAS = ['oscar-2026', 'oscar-2025', 'cannes-2026'];
const FESTIVAIS = [
  { id: 'oscar', nome: 'Oscar', sobre: 'Os indicados, categoria por categoria', grupos: 'categorias', emBreve: ['2027'] },
  { id: 'cannes', nome: 'Cannes', sobre: 'A seleção oficial do festival', grupos: 'mostras', emBreve: ['2027'] },
];

let dados, filmes, sb;
let usuario = null;
let filtro = 'todos';
let modo = 'entrar';
// Quem chega pelo link do e-mail escolhe a senha antes de ver a maratona. Lido aqui porque o Supabase limpa o endereço.
let recuperando = /[#&]type=recovery(&|$)/.test(location.hash);
const linkVencido = /[#&]error=/.test(location.hash);
let vistos = new Set(); // o que a tela mostra
let salvos = new Set(); // o que o banco confirmou
let ocultas = new Set(); // categorias que a pessoa não acompanha, como "oscar-2026/melhor-som"
const fila = new Map(); // uma gravação por vez em cada filme

/* ---------- entrada ---------- */

const ERROS = {
  invalid_credentials: 'E-mail ou senha incorretos.',
  user_already_exists: 'Já existe uma conta com esse e-mail. Tente entrar.',
  email_exists: 'Já existe uma conta com esse e-mail. Tente entrar.',
  weak_password: 'Essa senha é fraca. Use pelo menos 6 caracteres.',
  email_address_invalid: 'Esse e-mail não é válido.',
  validation_failed: 'Confira o e-mail e a senha.',
  over_request_rate_limit: 'Muitas tentativas seguidas. Espere um pouco e tente de novo.',
  same_password: 'Essa já é a sua senha atual. Escolha outra ou recarregue a página para continuar.',
  over_email_send_rate_limit: 'O limite de e-mails foi atingido. Tente de novo daqui a uma hora.',
  email_address_not_authorized: 'Ainda não é possível enviar o link para esse e-mail.',
  signup_disabled: 'A criação de contas está desligada.',
};

const MODOS = {
  entrar: { botao: 'Entrar', pergunta: 'Primeira vez aqui?', trocar: 'Criar conta', vaiPara: 'criar' },
  criar: { botao: 'Criar conta', pergunta: 'Já tem conta?', trocar: 'Entrar', vaiPara: 'entrar' },
  esqueci: { botao: 'Enviar link', pergunta: 'Lembrou a senha?', trocar: 'Entrar', vaiPara: 'entrar' },
  nova: { botao: 'Salvar nova senha' },
};

function modoEntrada(novo) {
  modo = novo;
  const m = MODOS[modo];
  $('enviar').textContent = m.botao;
  $('troca').hidden = !m.trocar;
  $('troca-texto').textContent = m.pergunta ?? '';
  $('trocar').textContent = m.trocar ?? '';
  $('esqueci').hidden = modo !== 'entrar';
  $('campo-email').hidden = modo === 'nova';
  $('email').disabled = modo === 'nova';
  $('campo-senha').hidden = modo === 'esqueci';
  $('senha').disabled = modo === 'esqueci';
  $('senha').autocomplete = modo === 'entrar' ? 'current-password' : 'new-password';
  $('rotulo-senha').textContent = modo === 'nova' ? 'Nova senha' : 'Senha';
  $('dica-senha').hidden = modo === 'entrar' || modo === 'esqueci';
  $('erro-entrada').textContent = '';
  $('ok-entrada').textContent = '';
}

async function enviar(evento) {
  evento.preventDefault();
  $('erro-entrada').textContent = '';
  $('ok-entrada').textContent = '';
  $('enviar').disabled = true;
  const email = $('email').value.trim();
  const password = $('senha').value;
  const { data, error } = await {
    entrar: () => sb.auth.signInWithPassword({ email, password }),
    criar: () => sb.auth.signUp({ email, password }),
    esqueci: () => sb.auth.resetPasswordForEmail(email, { redirectTo: `${location.origin}/` }),
    nova: () => sb.auth.updateUser({ password }),
  }[modo]();
  $('enviar').disabled = false;
  if (error) $('erro-entrada').textContent = ERROS[error.code] ?? 'Não foi possível continuar. Confira a conexão e tente de novo.';
  else if (modo === 'esqueci') $('ok-entrada').textContent = 'Se houver uma conta com esse e-mail, o link para criar outra senha chega em instantes. Confira também o spam.';
  else if (modo === 'nova') {
    recuperando = false;
    $('form-entrada').reset();
    mudouSessao((await sb.auth.getSession()).data.session);
  } else if (!data.session) $('erro-entrada').textContent = 'Conta criada. Confirme pelo link enviado ao seu e-mail e depois entre.';
  else $('form-entrada').reset();
}

async function mudouSessao(sessao) {
  if (sessao && recuperando) {
    $('carregando').hidden = true;
    $('entrada').hidden = false;
    if (modo !== 'nova') modoEntrada('nova');
    return;
  }
  const novo = sessao?.user.id ?? null;
  if (novo && novo === usuario) return; // só renovou a sessão
  usuario = novo;
  vistos = new Set();
  salvos = new Set();
  $('escolha').close();
  $('entrada').hidden = Boolean(novo);
  $('maratona').hidden = true;
  $('carregando').hidden = !novo;
  if (!novo) {
    modoEntrada(linkVencido ? 'esqueci' : 'entrar');
    if (linkVencido) $('erro-entrada').textContent = 'Esse link venceu ou já foi usado. Peça outro.';
    return;
  }

  const [{ data, error }, conta] = await Promise.all([sb.from('vistos').select('filme_id'), sb.auth.getUser()]);
  if (usuario !== novo) return; // trocou de conta enquanto carregava
  if (error || conta.error) return falhaGeral('Não foi possível carregar suas marcações.');
  ocultas = new Set(conta.data.user.user_metadata.ocultas);
  salvos = new Set(data.map((l) => l.filme_id));
  vistos = new Set(salvos);
  $('carregando').hidden = true;
  $('maratona').hidden = false;
  navegar();
}

/* ---------- telas: #/ (ou #/oscar, com o festival já aberto) → #/oscar-2026 → #/oscar-2026/filme ---------- */

const rolagem = {}; // posição de cada tela, para o voltar cair no mesmo lugar
let rota = '';

const edicoesDe = (festival) => dados.edicoes.filter((e) => ABERTAS.includes(e.id) && e.id.startsWith(`${festival.id}-`)).map((e) => acompanhada(e, ocultas));
const anoDe = (e) => e.id.split('-')[1];
const festivalDe = (e) => FESTIVAIS.find((f) => e.id.startsWith(`${f.id}-`));

function navegar() {
  if (!usuario || $('maratona').hidden) return;
  rota = location.hash.slice(2);
  const [a, idFilme] = rota.split('/');
  const festival = FESTIVAIS.find((f) => f.id === a);
  const edicao = dados.edicoes.find((e) => e.id === a && ABERTAS.includes(e.id));
  const filme = edicao && filmesDaEdicao(edicao).includes(idFilme) && filmes.get(idFilme);

  const [titulo, acima, nos] = filme ? [filme.titulo, `#/${edicao.id}`, telaFilme(edicao, filme)]
    : edicao ? [edicao.nome, `#/${festivalDe(edicao).id}`, telaEdicao(acompanhada(edicao, ocultas), edicao)]
      : ['Maratona de filmes', '', telaInicio(festival)];
  document.title = titulo;
  $('voltar').href = acima || '#/';
  $('voltar').style.visibility = acima ? '' : 'hidden';
  $('tela').replaceChildren(...nos);
  atualizar();
  scrollTo(0, filme ? 0 : rolagem[rota] ?? 0);
  $('tela').querySelector('h1').focus({ preventScroll: true });
}

const cabeca = (titulo, apoio) => el('div', { className: 'cabeca' }, el('h1', { textContent: titulo, tabIndex: -1 }), el('p', { textContent: apoio }));
const barra = (alvo) => { const n = el('span', { className: 'barra' }, el('i')); n.dataset.barra = alvo; return n; };
const conta = (alvo, className = 'conta') => { const n = el('span', { className }); n.dataset.conta = alvo; return n; };

function poster(f) {
  const n = el('span', { className: 'poster' });
  if (f.poster) n.append(el('img', { src: f.poster, alt: '', loading: 'lazy', decoding: 'async' }));
  else n.append(el('b', { textContent: f.titulo }));
  return n;
}

// Só há foto quando o detalhe é o nome de uma pessoa: direção e atuação.
const retrato = (nome) => dados.fotos[nome] ? [el('img', { className: 'retrato', src: dados.fotos[nome], alt: '', loading: 'lazy', decoding: 'async' })] : [];

const comPoster = (e) => filmesDaEdicao(e).map((id) => filmes.get(id)).filter((f) => f.poster);

function fundo(f) {
  const n = el('div', { className: 'fundo' });
  if (f?.poster) n.style.backgroundImage = `url("${f.poster}")`;
  return n;
}

function telaInicio(aberto) {
  return [cabeca('Maratona de filmes', 'Escolha um festival'), el('div', { className: 'festivais' }, ...FESTIVAIS.map((f) => {
    const abertas = edicoesDe(f);
    const cartao = el('details', { className: 'festival', open: f === aberto },
      el('summary', {}, el('span', { className: 'capa' }, ...comPoster(abertas[0]).slice(0, 7).map(poster)),
        el('span', { className: 'letreiro' }, el('h2', { textContent: f.nome }), el('span', { textContent: f.sobre })), el('span', { className: 'seta' })),
      el('div', { className: 'anos' },
        ...abertas.map((e) => el('a', { className: 'ano', href: `#/${e.id}` }, el('b', { textContent: anoDe(e) }), conta(e.id, 'placar'), barra(e.id))),
        ...f.emBreve.map((ano) => el('div', { className: 'ano breve' }, el('b', { textContent: ano }), el('span', { textContent: 'Em breve' })))));
    cartao.setAttribute('name', 'festivais'); // abrir um fecha o outro
    return cartao;
  }))];
}

function telaEdicao(edicao, inteira) {
  // A sala tem sempre todos os filmes: nos que a pessoa não acompanha, a cadeira já está ocupada.
  const meus = new Set(filmesDaEdicao(edicao));
  const sala = el('div', { className: 'sala' }, ...filmesDaEdicao(inteira).map((id) => {
    const meu = meus.has(id);
    const cadeira = el('i', { title: filmes.get(id).titulo, className: meu ? '' : 'ocupada' });
    if (meu) cadeira.dataset.cadeira = id;
    return cadeira;
  }));
  const legenda = el('p', { className: 'legenda' }, ...[['visto', 'Visto'], ['', 'Falta ver'], ['ocupada', 'Fora das suas escolhas']]
    .filter(([tipo]) => tipo !== 'ocupada' || sala.querySelector('.ocupada'))
    .map(([tipo, nome]) => el('span', {}, el('i', { className: tipo }), nome)));
  legenda.setAttribute('aria-hidden', 'true');
  sala.setAttribute('aria-hidden', 'true');
  const placar = conta(edicao.id, 'placar');
  placar.setAttribute('aria-live', 'polite');
  const filtros = el('div', { className: 'filtros' }, ...[['todos', 'Todos'], ['faltam', 'Faltam'], ['vistos', 'Vistos']].map(([id, nome]) => {
    const b = el('button', { type: 'button', className: 'pilula', textContent: nome });
    b.setAttribute('aria-pressed', id === filtro);
    b.onclick = () => {
      filtro = id;
      for (const outro of filtros.children) outro.setAttribute('aria-pressed', outro === b);
      listas.replaceChildren(...categorias(edicao));
      atualizar();
    };
    return b;
  }));
  filtros.setAttribute('role', 'group');
  filtros.setAttribute('aria-label', 'Mostrar');
  const listas = el('div', {}, ...categorias(edicao));
  const { grupos } = festivalDe(edicao);
  const quantas = edicao.categorias.length === inteira.categorias.length ? `Todas as ${grupos}` : `${edicao.categorias.length} de ${inteira.categorias.length} ${grupos}`;
  const escolher = el('button', { type: 'button', id: 'escolher', className: 'pilula', textContent: quantas, onclick: () => abrirEscolha(inteira) });
  escolher.setAttribute('aria-label', `${quantas}. Escolher o que acompanhar`);
  return [fundo(comPoster(edicao)[0]), el('div', { className: 'cabeca' }, el('h1', { textContent: edicao.nome, tabIndex: -1 }), placar), escolher, el('div', { className: 'telao' }), sala, legenda, filtros, listas];
}

function categorias(edicao) {
  const passa = (id) => filtro === 'todos' || vistos.has(id) === (filtro === 'vistos');
  const secoes = edicao.categorias.flatMap((c) => {
    const itens = c.filmes.filter((i) => passa(i.filme));
    const alvo = `${edicao.id}/${c.id}`;
    return itens.length ? [el('section', { className: 'categoria' }, el('header', {}, el('h2', { textContent: c.nome }), conta(alvo)), barra(alvo),
      el('ul', {}, ...itens.map((i) => itemFilme(edicao, i))))] : [];
  });
  return secoes.length ? secoes : [el('p', { className: 'vazio', textContent: filtro === 'faltam' ? 'Você viu todos os filmes desta edição.' : 'Nenhum filme marcado nesta edição ainda.' })];
}

function abrirEscolha(edicao) {
  const { grupos } = festivalDe(edicao);
  const atuais = new Set(acompanhada(edicao, ocultas).categorias);
  const caixas = edicao.categorias.map((c) => el('input', { type: 'checkbox', value: `${edicao.id}/${c.id}`, checked: atuais.has(c) }));
  const erro = el('p', { className: 'erro' });
  erro.setAttribute('role', 'alert');
  const todas = el('button', { type: 'button', className: 'link' });
  const salvar = el('button', { className: 'principal', textContent: 'Salvar' });
  const conferir = () => {
    const n = caixas.filter((c) => c.checked).length;
    todas.textContent = n === caixas.length ? 'Desmarcar todas' : 'Marcar todas';
    salvar.disabled = !n;
  };
  todas.onclick = () => {
    const marcarTodas = caixas.some((c) => !c.checked);
    for (const c of caixas) c.checked = marcarTodas;
    conferir();
  };
  const form = el('form', { onchange: conferir },
    el('header', {}, el('h2', { textContent: `Quais ${grupos} acompanhar?` }), todas),
    el('div', { className: 'opcoes' }, ...edicao.categorias.map((c, i) => el('label', {}, caixas[i], el('span', { textContent: c.nome })))),
    erro, el('div', { className: 'acoes' }, salvar, el('button', { type: 'button', textContent: 'Cancelar', onclick: () => $('escolha').close() })));
  form.onsubmit = async (evento) => {
    evento.preventDefault();
    const dono = usuario;
    const novas = [...ocultas].filter((id) => !id.startsWith(`${edicao.id}/`)).concat(caixas.filter((c) => !c.checked).map((c) => c.value));
    salvar.disabled = true;
    erro.textContent = '';
    const { error } = await sb.auth.updateUser({ data: { ocultas: novas } });
    if (usuario !== dono) return;
    salvar.disabled = false;
    if (error) return void (erro.textContent = 'Não foi possível salvar sua escolha. Tente de novo.');
    ocultas = new Set(novas);
    $('escolha').close();
    navegar();
    $('escolher')?.focus({ preventScroll: true });
  };
  conferir();
  $('escolha').replaceChildren(form);
  $('escolha').showModal();
}

function itemFilme(edicao, indicado) {
  const f = filmes.get(indicado.filme);
  const check = el('button', { type: 'button', className: 'check', innerHTML: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m6 12.5 4 4 8-9"/></svg>', onclick: () => marcar(f.id, !vistos.has(f.id)) });
  check.dataset.filme = f.id;
  check.setAttribute('aria-label', `Visto: ${f.titulo}`);
  return el('li', {}, el('a', { href: `#/${edicao.id}/${f.id}` }, poster(f), ...retrato(indicado.detalhe), el('strong', { textContent: f.titulo }), el('small', { textContent: indicado.detalhe })), check);
}

function telaFilme(edicao, f) {
  const busca = `https://letterboxd.com/search/films/${encodeURIComponent(f.original ?? f.titulo)}/`;
  const link = el('a', { href: f.letterboxd ?? busca, target: '_blank', rel: 'noopener', textContent: f.letterboxd ? 'Letterboxd' : 'Buscar no Letterboxd' });
  link.setAttribute('aria-label', `${link.textContent} (abre em outra aba)`);
  const ver = el('button', { type: 'button', onclick: () => marcar(f.id, !vistos.has(f.id)) }, el('span', { className: 'sim', textContent: 'Visto' }), el('span', { className: 'nao', textContent: 'Marcar como visto' }));
  ver.dataset.filme = f.id;
  const em = edicao.categorias.flatMap((c) => c.filmes.filter((i) => i.filme === f.id).map((i) => [c.nome, i.detalhe]));
  return [fundo(f), el('article', { className: 'filme' }, poster(f), el('p', { className: 'apoio', textContent: edicao.nome }), el('h1', { textContent: f.titulo, tabIndex: -1 }),
    ...(f.original ? [el('p', { className: 'original', textContent: f.original })] : []),
    el('div', { className: 'acoes' }, ver, link),
    el('div', { className: 'progresso' }, el('span', { textContent: `Sua maratona do ${edicao.nome}` }), conta(edicao.id), barra(edicao.id)),
    el('h2', { textContent: edicao.id.startsWith('oscar') ? 'Indicações' : 'Seleção' }),
    el('dl', {}, ...em.map(([nome, detalhe]) => el('div', {}, ...retrato(detalhe), el('dt', { textContent: nome }), el('dd', { textContent: detalhe })))))];
}

// "oscar-2026" é uma edição; "oscar-2026/melhor-filme", uma categoria.
function filmesDe(alvo) {
  const [id, categoria] = alvo.split('/');
  const e = acompanhada(dados.edicoes.find((x) => x.id === id), ocultas);
  return categoria ? filmesDaCategoria(e.categorias.find((c) => c.id === categoria)) : filmesDaEdicao(e);
}

// Atualiza números e marcações sem redesenhar, para não perder o foco nem o lugar na página.
function atualizar() {
  for (const n of document.querySelectorAll('[data-conta]')) {
    const p = progresso(filmesDe(n.dataset.conta), vistos);
    n.textContent = n.className === 'conta' ? `${p.vistos} de ${p.total}` : `${p.vistos} de ${p.total} vistos${n.className === 'placar' ? ` (${p.pct}%)` : ''}`;
  }
  for (const n of document.querySelectorAll('[data-barra]')) n.firstChild.style.width = `${progresso(filmesDe(n.dataset.barra), vistos).pct}%`;
  for (const n of document.querySelectorAll('[data-cadeira]')) n.classList.toggle('visto', vistos.has(n.dataset.cadeira));
  for (const n of document.querySelectorAll('[data-filme]')) n.setAttribute('aria-pressed', vistos.has(n.dataset.filme));
}

const por = (conjunto, id, dentro) => conjunto[dentro ? 'add' : 'delete'](id);

function marcar(id, viu) {
  const dono = usuario;
  por(vistos, id, viu);
  atualizar();
  const vez = (fila.get(id) ?? Promise.resolve()).then(async () => {
    if (usuario !== dono) return;
    const { error } = viu
      ? await sb.from('vistos').upsert({ filme_id: id }, { onConflict: 'user_id,filme_id', ignoreDuplicates: true })
      : await sb.from('vistos').delete().eq('filme_id', id);
    if (usuario !== dono) return;
    if (!error) return por(salvos, id, viu);
    por(vistos, id, salvos.has(id));
    atualizar();
    avisar(`Não foi possível salvar “${filmes.get(id).titulo}”. Tente de novo.`);
  });
  fila.set(id, vez);
}

function avisar(texto) {
  $('aviso').textContent = texto;
  $('aviso').hidden = false;
  clearTimeout(avisar.t);
  avisar.t = setTimeout(() => { $('aviso').hidden = true; }, 6000);
}

function falhaGeral(texto) {
  $('carregando').hidden = false;
  $('carregando').textContent = `${texto} Recarregue a página para tentar de novo.`;
}

/* ---------- início ---------- */

try {
  const resposta = await fetch('dados.json');
  if (!resposta.ok) throw new Error(resposta.status);
  dados = await resposta.json();
  filmes = new Map(dados.filmes.map((f) => [f.id, f]));
  sb = window.supabase.createClient(SUPABASE_URL, SUPABASE_KEY);

  $('mural').append(...dados.filmes.filter((f) => f.poster).slice(0, 60).map(poster));
  $('form-entrada').onsubmit = enviar;
  $('trocar').onclick = () => modoEntrada(MODOS[modo].vaiPara);
  $('esqueci').onclick = () => { modoEntrada('esqueci'); $('email').focus(); };
  $('sair').onclick = () => sb.auth.signOut({ scope: 'local' });
  history.scrollRestoration = 'manual';
  addEventListener('scroll', () => { rolagem[rota] = scrollY; }, { passive: true });
  addEventListener('hashchange', navegar);
  // O setTimeout evita chamar o Supabase dentro do próprio aviso de sessão, o que trava a biblioteca.
  sb.auth.onAuthStateChange((_evento, sessao) => setTimeout(() => {
    if (!sessao) $('carregando').hidden = true;
    mudouSessao(sessao);
  }, 0));
} catch (erro) {
  console.error(erro);
  falhaGeral('Não foi possível abrir a maratona.');
}
