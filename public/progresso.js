// Conta filmes únicos: um filme indicado várias vezes vale um só.
export function progresso(ids, vistos) {
  const unicos = new Set(ids);
  const feitos = [...unicos].filter((id) => vistos.has(id)).length;
  // Arredonda para baixo: 100% só quando não falta nada.
  const pct = unicos.size ? Math.floor((feitos / unicos.size) * 100) : 0;
  return { vistos: feitos, total: unicos.size, pct };
}

export const filmesDaCategoria = (categoria) => categoria.filmes.map((i) => i.filme);
// A edição só com as categorias acompanhadas. Se nenhuma sobrar, vale a edição inteira.
export function acompanhada(edicao, ocultas) {
  const categorias = edicao.categorias.filter((c) => !ocultas.has(`${edicao.id}/${c.id}`));
  return categorias.length ? { ...edicao, categorias } : edicao;
}
export const filmesDaEdicao = (edicao) => [...new Set(edicao.categorias.flatMap(filmesDaCategoria))];
