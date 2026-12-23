// node test/progresso.test.mjs
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { acompanhada, progresso, filmesDaCategoria, filmesDaEdicao } from '../public/progresso.js';

const ed = { categorias: [{ filmes: [{ filme: 'a' }, { filme: 'a' }, { filme: 'b' }] }, { filmes: [{ filme: 'a' }, { filme: 'c' }] }] };
assert.deepEqual(progresso(filmesDaCategoria(ed.categorias[0]), new Set(['a'])), { vistos: 1, total: 2, pct: 50 });
assert.deepEqual(progresso(filmesDaEdicao(ed), new Set(['a', 'fora'])), { vistos: 1, total: 3, pct: 33 });
assert.deepEqual(progresso([], new Set()), { vistos: 0, total: 0, pct: 0 });
const dupla = { id: 'x', categorias: [{ id: 'c1', filmes: [{ filme: 'a' }, { filme: 'b' }] }, { id: 'c2', filmes: [{ filme: 'a' }, { filme: 'c' }] }] };
assert.deepEqual(filmesDaEdicao(acompanhada(dupla, new Set(['x/c1']))), ['a', 'c']);
assert.deepEqual(filmesDaEdicao(acompanhada(dupla, new Set(['y/c1']))), ['a', 'b', 'c'], 'outra edição não interfere');
assert.equal(acompanhada(dupla, new Set(['x/c1', 'x/c2'])), dupla, 'nunca fica sem categorias');
const duzentos = Array.from({ length: 200 }, (_, i) => String(i));
assert.equal(progresso(duzentos, new Set(duzentos.slice(1))).pct, 99);

// A lista publicada é coerente?
const dados = JSON.parse(readFileSync(new URL('../public/dados.json', import.meta.url), 'utf8'));
const ids = dados.filmes.map((f) => f.id);
assert.equal(new Set(ids).size, ids.length, 'id de filme repetido');
const usados = new Set(dados.edicoes.flatMap(filmesDaEdicao));
assert.deepEqual([...usados].filter((id) => !ids.includes(id)), [], 'indicado sem filme');
assert.deepEqual(ids.filter((id) => !usados.has(id)), [], 'filme fora de todas as edições');
for (const f of dados.filmes) {
  assert.ok(f.titulo && f.id.length <= 120, f.id);
  if (f.poster) assert.ok(existsSync(new URL(`../public/${f.poster}`, import.meta.url)), `sem arquivo: ${f.poster}`);
  if (f.letterboxd) assert.match(f.letterboxd, /^https:\/\/letterboxd\.com\/(film|tmdb|imdb)\/[^/]+\/$/);
}
for (const foto of Object.values(dados.fotos)) assert.ok(existsSync(new URL(`../public/${foto}`, import.meta.url)), foto);
for (const e of dados.edicoes) {
  assert.equal(new Set(e.categorias.map((c) => c.id)).size, e.categorias.length, e.id);
  if (e.id.startsWith('oscar')) for (const c of e.categorias) assert.equal(c.filmes.length, c.id === 'melhor-filme' ? 10 : 5, `${e.id} ${c.nome}`);
}
console.log('ok:', dados.edicoes.map((e) => `${e.nome} ${filmesDaEdicao(e).length} filmes`).join(', '));
