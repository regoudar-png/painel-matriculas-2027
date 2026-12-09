/* O cruzamento das listas que as unidades entregam contra o Totvs.
 *
 * Mora aqui, e não dentro do gerador de planilha, porque os dois caminhos de
 * atualização precisam dele: o atualizar.cmd, no Node, e a importação feita
 * dentro da própria página, no navegador. Enquanto isso só rodava à mão, a
 * lista do painel envelheceu oito dias e mostrou 37 onde já havia 63.
 *
 * A regra é sempre a mesma, e não olha o que a unidade marcou na planilha: a
 * base inteira é procurada no Totvs, todo dia. O controle da unidade serve
 * para comparar depois — nunca para decidir quem está matriculado. */

const norm = s => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '')
  .toUpperCase().replace(/[^A-Z ]/g, ' ').replace(/\s+/g, ' ').trim();
const num = v => { const x = parseFloat(String(v == null ? '' : v).replace(',', '.')); return isNaN(x) ? 0 : x; };
const DATA_BR = /^\d{2}\/\d{2}\/\d{4}$/;
const TESTE = /\bteste?s?\b/i;
// "3º Ano" vira 3A e "1ª Série" vira 1S, que é como o Totvs escreve.
const serieDe = s => {
  const v = String(s || ''); const n = (v.match(/(\d+)/) || [])[1];
  return n ? n + (/s[ée]rie/i.test(v) ? 'S' : 'A') : '';
};
const serialBR = n => {
  const v = parseFloat(n);
  if (!isFinite(v)) return null;
  const d = new Date(Date.UTC(1899, 11, 30) + Math.floor(v) * 86400000);
  return String(d.getUTCDate()).padStart(2, '0') + '/' +
    String(d.getUTCMonth() + 1).padStart(2, '0') + '/' + d.getUTCFullYear();
};
const EFETIVOU = new Set(['Matriculado', 'Reserva de vaga - Matriculado',
  'Pré-Matriculado', 'Reserva de vaga - Pré-Mat']);

/* ---------------- leitura ---------------- */

const primeiraAba = wb => {
  if (!wb || !wb.abas) return [];
  const a = Object.values(wb.abas)[0];
  return (a && a.linhas) || [];
};

// Alunos de 2027 no Totvs, com a unidade já em texto curto.
function lerTotvs(wbCad) {
  const cad = primeiraAba(wbCad), fora = [];
  for (let i = 1; i < cad.length; i++) {
    const r = cad[i];
    if (String(r[3]) !== '2027') continue;
    const nome = String(r[13] || '').trim();
    if (!nome || TESTE.test(nome)) continue;
    fora.push({ uni: String(r[1] || '').replace(/.*EDUCAC[AÃ]O\s*-?\s*/i, '').trim(),
      serie: String(r[5] || '').toUpperCase(), turma: r[6] || '', sit: r[9] || '',
      tipo: r[10] || '', dt: serialBR(r[11]), ra: r[12] || '', nome, n: norm(nome) });
  }
  return fora;
}

// Contrato, bolsa e cota de entrada de cada RA.
function lerFinanceiro(wbFin) {
  const fin = primeiraAba(wbFin), por = new Map();
  for (let i = 1; i < fin.length; i++) {
    const r = fin[i]; const ra = r[3]; if (!ra) continue;
    if (!por.has(ra)) por.set(ra, []);
    por.get(ra).push(r);
  }
  return por;
}

function financeiro(por, ra) {
  const ls = por.get(ra) || [];
  if (!ls.length) return { temContrato: false, nMens: 0, avista: false, cheia: 0, bolsa: 0, pct: 0,
    cota: 'sem lançamento' };
  const vivas = ls.filter(r => String(r[47] || '') !== 'Cancelado');
  const mens = vivas.filter(r => +r[28] >= 1 && +r[28] <= 12 && String(r[31]) === '2027' &&
    /Mensalidade/i.test(String(r[34])) && !/1ª Cota/i.test(String(r[34])));
  const cotas = vivas.filter(r => /1ª Cota|Reserva de vaga/i.test(String(r[34])));
  // Quitar o ano num lançamento só: contrato completo, sem mensalidade nem cota.
  const anual = vivas.filter(r => /(^|- )Anuidade$/i.test(String(r[34])) && num(r[42]) > 0);
  const avista = anual.length > 0;
  const cheia = avista ? anual.reduce((s, r) => s + num(r[42]), 0)
    : mens.reduce((s, r) => s + num(r[42]), 0) + cotas.reduce((s, r) => s + num(r[42]), 0);
  const bolsa = vivas.reduce((s, r) => s + num(r[43]), 0);
  const entrada = avista ? anual : cotas;
  const pg = entrada.find(r => num(r[44]) > 0 && DATA_BR.test(String(r[45] || '')));
  return { temContrato: true, nMens: mens.length, avista, cheia, bolsa,
    pct: cheia ? bolsa / cheia : 0,
    cota: pg ? (avista ? 'anuidade à vista paga em ' : 'paga em ') + pg[45]
      : avista ? 'anuidade à vista em aberto'
      : !cotas.length ? 'sem cota lançada'
      : cotas.every(r => String(r[47] || '') === 'SEM BOLETO') ? 'sem boleto'
      : 'em aberto' };
}

/* A base do Intellectus: duas abas de alunos e uma de concluídos, que é
   derivada e fica de fora. As caixas marcadas vêm junto só para o relatório. */
function lerIntellectus(wb) {
  if (!wb || !wb.abas) return [];
  const fora = [];
  for (const k in wb.abas) {
    const a = wb.abas[k];
    if (!a || !a.linhas || /conclu/i.test(a.nome || '')) continue;
    let cab = -1;
    a.linhas.forEach((l, i) => { if (l && String(l[0] || '').trim() === 'Nome do aluno') cab = i; });
    if (cab < 0) continue;
    for (let i = cab + 1; i < a.linhas.length; i++) {
      const l = a.linhas[i]; if (!l) continue;
      const nome = String(l[0] || '').trim(); if (!nome) continue;
      const tic = v => String(v || '').includes('☑');
      fora.push({ nome, n: norm(nome), origem: a.nome, turma: String(l[1] || ''),
        serie: serieDe(l[1]), atendido: tic(l[2]), marcado: tic(l[3]), lancado: tic(l[4]),
        anuIntel: num(l[5]), desconto: num(l[6]), anuidade: num(l[7]),
        cotaProp: num(l[8]), mensProp: num(l[9]) });
    }
  }
  // A planilha da unidade repete aluno — às vezes na mesma aba, às vezes nas
  // duas (lista de 08/12: seis nomes em dobro). Repetido viraria duas linhas
  // casando com o mesmo RA e contaria duas vezes. Fica uma linha por nome: a
  // marcada pela unidade, completada com o que só a outra trazia.
  const unicos = new Map();
  for (const x of fora) {
    const y = unicos.get(x.n);
    if (!y) { unicos.set(x.n, x); continue; }
    const [a, b] = (x.marcado && !y.marcado) ? [x, y] : [y, x];
    for (const k of ['turma', 'serie', 'anuIntel', 'desconto', 'anuidade', 'cotaProp', 'mensProp'])
      if (!a[k] && b[k]) a[k] = b[k];
    a.atendido = a.atendido || b.atendido; a.marcado = a.marcado || b.marcado;
    a.lancado = a.lancado || b.lancado;
    unicos.set(x.n, a);
  }
  return [...unicos.values()];
}

// Dois nomes da lista podem casar com a mesma pessoa no Totvs: conta uma vez.
const umPorRA = xs => { const vistos = new Set();
  return xs.filter(o => { const ra = o.cand && o.cand.ra; if (!ra) return true;
    if (vistos.has(ra)) return false; vistos.add(ra); return true; }); };

/* Os bolsistas sociais: uma coluna de nomes embaixo do título. */
function lerBolsistas(wb) {
  const linhas = primeiraAba(wb), fora = [];
  let comecou = false;
  for (const l of linhas) {
    const v = String((l || [])[0] || '').trim();
    if (!v) continue;
    if (/BOLSAS? SOCIAL/i.test(v)) { comecou = true; continue; }
    if (comecou) fora.push({ nome: v, n: norm(v), serie: '' });
  }
  return fora;
}

/* ---------------- pareamento ---------------- */

// Nome igual confirma. Nome parecido só com a série batendo junto; sem série
// na lista, o corte sobe para 0,90. Abaixo disso é sugestão, nunca afirmação.
function parear(x, pool, parecenca) {
  const ex = pool.filter(a => a.n === x.n);
  if (ex.length) {
    const viva = ex.find(a => EFETIVOU.has(a.sit)) || ex[0];
    return { st: 'Confirmado', cand: viva, sc: 1 };
  }
  let melhor = null, sc = 0;
  for (const a of pool) { const s = parecenca(x.n, a.n); if (s > sc) { sc = s; melhor = a; } }
  if (!melhor) return { st: 'Não encontrado', cand: null, sc: 0 };
  if (sc >= 0.80 && x.serie && melhor.serie === x.serie)
    return { st: 'Confirmado pelo nome parecido', cand: melhor, sc };
  if (sc >= 0.90 && !x.serie) return { st: 'Confirmado pelo nome parecido', cand: melhor, sc };
  if (sc >= 0.70) return { st: 'Conferir', cand: melhor, sc };
  return { st: 'Não encontrado', cand: null, sc };
}

function analisar(lista, totvs, porRA, filtroUni, parecenca) {
  const pool = totvs.filter(a => filtroUni.test(a.uni));
  return lista.map(x => {
    const p = parear(x, pool, parecenca);
    const c = p.cand;
    const f = c && c.ra ? financeiro(porRA, c.ra) : null;
    return { ...x, st: p.st, sc: p.sc, cand: c, fin: f,
      efetivada: /Confirmado/.test(p.st) && EFETIVOU.has(c.sit) };
  });
}

/* ---------------- o bloco que o painel consome ---------------- */

const GRUPOS = [
  { id:'intellectus', chave:'intellectus', chip:'INTELLECTUS', u:'BG', nome:'Intellectus',
    rot:'Matrículas concluídas Intellectus (Bangu)',
    t:'Base do Intellectus matriculada em Bangu',
    d:'Alunos vindos do Intellectus, matriculados em Bangu. Contam nas matrículas da unidade ' +
      'como qualquer outra; estão reunidos aqui para se poder ver quantas vieram por esse caminho.',
    uni:/BANGU/i, ler:lerIntellectus },
  { id:'bolsa_social', chave:'bolsistas', chip:'BOLSA SOCIAL', u:'MD', nome:'Bolsa social',
    rot:'Bolsista social (Madureira)',
    t:'Bolsistas sociais de Madureira',
    d:'Bolsistas sociais de Madureira, com anuidade zerada ou quase. Contam nas matrículas da ' +
      'unidade; a lista serve para saber quantas são e quanto entra de receita por elas.',
    uni:/MADUREIRA/i, ler:lerBolsistas }
];

const linhaDoPainel = o => ({ ra: o.cand.ra, nome: o.cand.nome, serie: o.cand.serie,
  turma: o.cand.turma, sit: o.cand.sit, dt: o.cand.dt || null,
  cota: o.fin ? o.fin.cota : null,
  anual: o.fin && o.fin.cheia ? Math.round((o.fin.cheia - o.fin.bolsa) * 100) / 100 : null,
  pct: o.fin && o.fin.pct ? Math.round(o.fin.pct * 10000) / 10000 : null });

// Os nomes das duas listas, do jeito que vão ficar guardados na página.
function lerListas(wbIntel, wbBolsa) {
  return { intellectus: wbIntel ? lerIntellectus(wbIntel) : [],
    bolsistas: wbBolsa ? lerBolsistas(wbBolsa) : [] };
}

/**
 * Cruza as listas das unidades com o Totvs do dia.
 *
 * fontes: { cad, fin, intellectus, bolsistas } — planilhas já lidas.
 * Sem a lista de um grupo, o grupo sai vazio e quem chama decide se mantém o
 * que já tinha: melhor um número de ontem, à vista, do que nenhum.
 */
function montarBases(fontes, parecenca, fonteNome) {
  const totvs = lerTotvs(fontes.cad);
  const porRA = lerFinanceiro(fontes.fin);
  const guardadas = fontes.listas || {};
  const grupos = GRUPOS.map(g => {
    // A planilha veio nesta importação? Vale ela. Senão, a lista guardada na
    // página: os nomes são fixos, só o Totvs muda de um dia para o outro.
    const wb = fontes[g.chave];
    const lista = wb ? g.ler(wb) : (guardadas[g.chave] || []);
    const todos = lista.length ? analisar(lista, totvs, porRA, g.uni, parecenca) : [];
    return { id:g.id, chip:g.chip, u:g.u, nome:g.nome, rot:g.rot, t:g.t, d:g.d,
      naLista: lista.length,
      alunos: umPorRA(todos.filter(o => o.efetivada)).map(linhaDoPainel), todos };
  });
  return { geradoEm: new Date().toISOString().slice(0, 10), fonte: fonteNome || null,
    grupos: grupos.map(g => { const { todos, ...resto } = g; return resto; }),
    detalhe: grupos };
}

if (typeof module !== 'undefined' && module.exports)
  module.exports = { montarBases, analisar, lerTotvs, lerFinanceiro, financeiro,
    lerIntellectus, lerBolsistas, EFETIVOU, norm, serieDe, GRUPOS, linhaDoPainel, lerListas, umPorRA };
