/* Listas de fora do Totvs: quem delas realmente virou matrícula.
 *
 *   node motor/efetivadas.js [pasta-de-saida]
 *
 * Duas listas chegam prontas das unidades e não têm RA:
 *
 *   · a base do Intellectus, que está sendo matriculada em Bangu;
 *   · os bolsistas sociais de Madureira.
 *
 * O cruzamento é por nome, que é o que existe. Nome igual conta como achado.
 * Nome parecido só conta quando a série também bate — foi assim que a Laura e
 * o Daniel "De Andrade Melo" apareceram como "ANDRADE DE MELO", e a Letícia
 * com o sobrenome digitado trocado. Abaixo disso vira sugestão para conferir,
 * nunca confirmação: numa base de 1.700 alunos, nome parecido sozinho erra.
 *
 * Por que separar: esses alunos entram no total da unidade e não são captação
 * de bolsão. Sem separar, Bangu parece ter vendido o que recebeu de outra
 * escola, e Madureira conta como matrícula quem não paga anuidade. */

const fs = require('fs');
const path = require('path');
const { lerPlanilha } = require('./ler-xlsx.js');
const { pasta, colName } = require('./escrever-xlsx.js');
const { parecenca } = require('./cruzar.js');

const B = 'C:/Users/ti/Desktop/Matrículas 2027/';
const DIA = process.env.DIA || '16 de novembro';
const P_CAD = process.env.CADASTRO || (B + DIA + '/Ficha cadastral.XLSX');
const P_FIN = process.env.FICHA || (B + DIA + '/Ficha financeira.XLSX');
const P_INTEL = process.env.INTELLECTUS || (B + 'Base de alunos_Intellectus_2027.xlsx');
const P_BOLSA = process.env.BOLSISTAS || (B + 'BOLSISTAS SOCIAIS unidade Madureira 2027.xlsx');
const SAIDA = process.argv[2] || B;

const norm = s => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '')
  .toUpperCase().replace(/[^A-Z ]/g, ' ').replace(/\s+/g, ' ').trim();
const num = v => { const x = parseFloat(String(v == null ? '' : v).replace(',', '.')); return isNaN(x) ? 0 : x; };
const DATA = /^\d{2}\/\d{2}\/\d{4}$/;
const serial = n => {
  const v = parseFloat(n);
  if (!isFinite(v)) return null;
  const d = new Date(Date.UTC(1899, 11, 30) + Math.floor(v) * 86400000);
  return String(d.getUTCDate()).padStart(2, '0') + '/' +
    String(d.getUTCMonth() + 1).padStart(2, '0') + '/' + d.getUTCFullYear();
};
// "3º Ano" vira 3A e "1ª Série" vira 1S, que é como o Totvs escreve.
const serieDe = s => {
  const v = String(s || ''); const n = (v.match(/(\d+)/) || [])[1];
  return n ? n + (/s[ée]rie/i.test(v) ? 'S' : 'A') : '';
};
const TESTE = /\bteste?s?\b/i;

/* ---------------- Totvs ---------------- */

const cad = lerPlanilha(P_CAD).abas['0'].linhas;
const totvs = [];
for (let i = 1; i < cad.length; i++) {
  const r = cad[i];
  if (String(r[3]) !== '2027') continue;
  const nome = String(r[13] || '').trim();
  if (!nome || TESTE.test(nome)) continue;
  totvs.push({ uni: String(r[1] || '').replace(/.*EDUCAC[AÃ]O\s*-?\s*/i, '').trim(),
    serie: String(r[5] || '').toUpperCase(), turma: r[6] || '', sit: r[9] || '',
    tipo: r[10] || '', dt: serial(r[11]), ra: r[12] || '', nome, n: norm(nome) });
}

const fin = lerPlanilha(P_FIN).abas['0'].linhas;
const finPorRA = new Map();
for (let i = 1; i < fin.length; i++) {
  const r = fin[i]; const ra = r[3]; if (!ra) continue;
  if (!finPorRA.has(ra)) finPorRA.set(ra, []);
  finPorRA.get(ra).push(r);
}
// O retrato financeiro de um aluno: plano do ano, bolsa e a cota de entrada.
function financeiro(ra) {
  const ls = finPorRA.get(ra) || [];
  if (!ls.length) return { temContrato: false, nMens: 0, cheia: 0, bolsa: 0, pct: 0, cota: 'sem lançamento' };
  const vivas = ls.filter(r => String(r[47] || '') !== 'Cancelado');
  const mens = vivas.filter(r => +r[28] >= 1 && +r[28] <= 12 && String(r[31]) === '2027' &&
    /Mensalidade/i.test(String(r[34])) && !/1ª Cota/i.test(String(r[34])));
  const cotas = vivas.filter(r => /1ª Cota|Reserva de vaga/i.test(String(r[34])));
  // A família pode quitar o ano num lançamento só, no serviço "Anuidade": é
  // contrato completo, sem mensalidade e sem cota de entrada.
  const anual = vivas.filter(r => /(^|- )Anuidade$/i.test(String(r[34])) && num(r[42]) > 0);
  const avista = anual.length > 0;
  const cheia = avista ? anual.reduce((s, r) => s + num(r[42]), 0)
    : mens.reduce((s, r) => s + num(r[42]), 0) + cotas.reduce((s, r) => s + num(r[42]), 0);
  const bolsa = vivas.reduce((s, r) => s + num(r[43]), 0);
  const entrada = avista ? anual : cotas;
  const pg = entrada.find(r => num(r[44]) > 0 && DATA.test(String(r[45] || '')));
  return { temContrato: true, nMens: mens.length, avista, cheia, bolsa,
    pct: cheia ? bolsa / cheia : 0,
    cota: pg ? (avista ? 'anuidade à vista paga em ' : 'paga em ') + pg[45]
      : avista ? 'anuidade à vista em aberto'
      : !cotas.length ? 'sem cota lançada'
      : cotas.every(r => String(r[47] || '') === 'SEM BOLETO') ? 'sem boleto'
      : 'em aberto' };
}

const EFETIVOU = new Set(['Matriculado', 'Reserva de vaga - Matriculado',
  'Pré-Matriculado', 'Reserva de vaga - Pré-Mat']);

/* ---------------- o pareamento ---------------- */

// Nome igual confirma. Nome parecido só com a série junto; sem série na lista,
// só a partir de 0,90. O resto é sugestão para a unidade conferir.
function parear(x, pool) {
  const ex = pool.filter(a => a.n === x.n);
  // O aluno pode ter duas linhas de matrícula (trocou de turma, ou ficou uma
  // pendente para trás). Vale a que está de pé.
  if (ex.length) {
    const viva = ex.find(a => EFETIVOU.has(a.sit)) || ex[0];
    return { st: 'Confirmado', cand: viva, sc: 1, outros: ex.filter(a => a !== viva) };
  }
  let melhor = null, sc = 0;
  for (const a of pool) { const s = parecenca(x.n, a.n); if (s > sc) { sc = s; melhor = a; } }
  if (!melhor) return { st: 'Não encontrado', cand: null, sc: 0, outros: [] };
  const mesmaSerie = x.serie && melhor.serie === x.serie;
  if (sc >= 0.80 && mesmaSerie) return { st: 'Confirmado pelo nome parecido', cand: melhor, sc, outros: [] };
  if (sc >= 0.90 && !x.serie) return { st: 'Confirmado pelo nome parecido', cand: melhor, sc, outros: [] };
  if (sc >= 0.70) return { st: 'Conferir', cand: melhor, sc, outros: [] };
  return { st: 'Não encontrado', cand: null, sc, outros: [] };
}


function analisar(lista, filtroUni) {
  const pool = totvs.filter(a => filtroUni.test(a.uni));
  return lista.map(x => {
    const p = parear(x, pool);
    const c = p.cand;
    const f = c && c.ra ? financeiro(c.ra) : null;
    const achado = /Confirmado/.test(p.st);
    return { ...x, st: p.st, sc: p.sc, cand: c, fin: f,
      efetivada: achado && EFETIVOU.has(c.sit) };
  });
}

/* ---------------- as duas listas ---------------- */

function lerIntellectus() {
  const w = lerPlanilha(P_INTEL);
  const fora = [];
  for (const k in w.abas) {
    const a = w.abas[k];
    if (/conclu/i.test(a.nome)) continue;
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
  return fora;
}

function lerBolsistas() {
  const linhas = lerPlanilha(P_BOLSA).abas['0'].linhas;
  const fora = []; let comecou = false;
  for (const l of linhas) {
    const v = String((l || [])[0] || '').trim();
    if (!v) continue;
    if (/BOLSAS? SOCIAL/i.test(v)) { comecou = true; continue; }
    if (comecou) fora.push({ nome: v, n: norm(v), serie: '' });
  }
  return fora;
}

/* ---------------- planilha ---------------- */

const S = { hdr:1, txt:2, data:3, moeda:4, pct:5, num:6, acao:7, marca:8, titulo:9,
            legenda:10, verde:11, lar:12, larData:13, larMoeda:14, larNum:15 };
const t = (v, s) => ({ v: v == null ? '' : v, t:'s', s: s == null ? S.txt : s });
const n = (v, s) => ({ v: v || 0, t:'n', s: s == null ? S.num : s });
const m = (v, s) => ({ v: Math.round((v || 0) * 100) / 100, t:'m', s: s == null ? S.moeda : s });
const p = (v, s) => ({ v: Math.round((v || 0) * 10000) / 10000, t:'n', s: s == null ? S.pct : s });

function aba(nome, linhas, cols, cab, celulas) {
  const L = [{ cells: cab.map(x => t(x, S.hdr)), h:34 }];
  linhas.forEach((o, i) => {
    const z = i % 2 === 1;
    const st = { txt: z ? S.lar : S.txt, num: z ? S.larNum : S.num,
                 moeda: z ? S.larMoeda : S.moeda, pct: z ? S.larNum : S.pct };
    L.push({ cells: celulas(o, st) });
  });
  return { nome, cols, linhas: L, congelar:1,
    filtro: 'A1:' + colName(cols.length - 1) + L.length };
}

const brl = v => 'R$ ' + (Math.round(v * 100) / 100).toLocaleString('pt-BR', { minimumFractionDigits: 2 });

/* ---------------- Intellectus ---------------- */

function fazerIntellectus() {
  const todos = analisar(lerIntellectus(), /BANGU/i);
  const efet = todos.filter(o => o.efetivada);
  const naoEfet = todos.filter(o => !o.efetivada);

  const CAB = ['Nome na lista do Intellectus','Turma 2027','Lista de origem',
    'Marcado como matriculado','SITUAÇÃO','Nome no Totvs','RA','Série','Turma',
    'Situação no Totvs','Tipo de matrícula','Data da matrícula','Contrato 2027',
    'Mensalidades','Anuidade de tabela','Bolsa lançada','Bolsa %','Cota de entrada',
    'Anuidade proposta','1ª cota proposta','Mensalidade proposta'];
  const COLS = [36,12,16,18,26,34,13,8,9,20,17,14,13,12,15,14,9,20,15,14,16];
  const cel = (o, st) => {
    const c = o.cand, f = o.fin;
    return [
      t(o.nome, st.txt), t(o.turma, st.num), t(o.origem, st.txt),
      t(o.marcado ? 'sim' : 'não', st.num),
      t(o.st, /^Confirmado/.test(o.st) ? st.num : S.acao),
      t(c ? c.nome : '', st.txt), t(c ? c.ra : '', st.txt),
      t(c ? c.serie : '', st.num), t(c ? c.turma : '', st.num),
      t(c ? c.sit : '', st.txt), t(c ? c.tipo : '', st.num), t(c ? c.dt || '' : '', st.num),
      t(f ? (f.temContrato ? 'sim' : 'não') : '', st.num),
      f && f.temContrato ? (f.avista ? t('à vista', st.num) : n(f.nMens, st.num)) : t('', st.num),
      f && f.cheia ? m(f.cheia, st.moeda) : t('', st.num),
      f && f.bolsa ? m(f.bolsa, st.moeda) : t('', st.num),
      f && f.bolsa ? p(f.pct, st.pct) : t('', st.num),
      t(f ? f.cota : '', st.txt),
      o.anuidade ? m(o.anuidade, st.moeda) : t('', st.num),
      o.cotaProp ? m(o.cotaProp, st.moeda) : t('', st.num),
      o.mensProp ? m(o.mensProp, st.moeda) : t('', st.num)
    ];
  };

  /* resumo */
  const L2 = [];
  const tit = x => L2.push({ cells:[t(x, S.titulo)], h:22 });
  const li = (a, b) => L2.push({ cells:[t(a), t(String(b), S.num)] });
  tit('Base do Intellectus em Bangu');
  li('Nomes na lista', todos.length);
  li('Matrículas efetivadas no Totvs', efet.length);
  li('  pelo nome igual', efet.filter(o => o.st === 'Confirmado').length);
  li('  pelo nome parecido com a mesma série', efet.filter(o => o.st !== 'Confirmado').length);
  li('Ainda não efetivadas', naoEfet.length);
  li('  achadas no Totvs mas sem matrícula fechada', naoEfet.filter(o => o.cand && /^Confirmado/.test(o.st)).length);
  li('  com nome parecido para conferir', naoEfet.filter(o => o.st === 'Conferir').length);
  li('  sem nenhum par em Bangu', naoEfet.filter(o => o.st === 'Não encontrado').length);
  L2.push({ cells:[] });
  tit('Contra o que a lista do Intellectus marcava');
  li('Marcados como matriculados na lista', todos.filter(o => o.marcado).length);
  li('  e efetivados no Totvs', todos.filter(o => o.marcado && o.efetivada).length);
  li('  marcados e sem matrícula no Totvs', todos.filter(o => o.marcado && !o.efetivada).length);
  li('Efetivados no Totvs sem a marca na lista', todos.filter(o => !o.marcado && o.efetivada).length);
  L2.push({ cells:[] });
  tit('Dinheiro das efetivadas');
  const pagos = efet.filter(o => o.fin && /paga/.test(o.fin.cota));
  li('Com a cota de entrada paga', pagos.length);
  li('Com a cota em aberto', efet.length - pagos.length);
  L2.push({ cells:[t('Anuidade proposta somada'), m(efet.reduce((s, o) => s + o.anuidade, 0))] });
  L2.push({ cells:[t('Anuidade lançada no Totvs, líquida de bolsa'),
    m(efet.reduce((s, o) => s + (o.fin ? o.fin.cheia - o.fin.bolsa : 0), 0))] });

  const L3 = [];
  [['Como ler', S.titulo],
   ['A lista do Intellectus não tem RA, então o cruzamento com o Totvs é por nome, dentro de Bangu.', S.legenda],
   ['CONFIRMADO é nome igual. CONFIRMADO PELO NOME PARECIDO é grafia diferente com a mesma série — foi assim que "Laura De Andrade Melo" apareceu no Totvs como "LAURA ANDRADE DE MELO".', S.legenda],
   ['CONFERIR é parecido demais para ignorar e pouco para afirmar: a unidade olha e decide. Não conta como efetivada.', S.legenda],
   ['NÃO ENCONTRADO é nome que não existe em Bangu no período letivo de 2027.', S.legenda],
   ['Efetivada é quem está Matriculado ou Pré-Matriculado no Totvs. Quem aparece como Pendente ou Cancelado fica na aba das não efetivadas, com a situação à vista.', S.legenda],
   ['Para que serve', S.titulo],
   ['Esses alunos entram no total de Bangu e não são captação de bolsão: vieram de outra escola. Separados, dá para ler o número da unidade sem confundir o que foi vendido com o que foi recebido.', S.legenda],
   ['As três últimas colunas são a proposta da planilha do Intellectus. As do meio são o que está lançado no Totvs. Divergência entre as duas é o que a unidade precisa acertar.', S.legenda],
   ['Ficha cadastral e ficha financeira de ' + DIA + ' de 2026.', S.legenda]
  ].forEach(([x, s]) => L3.push({ cells:[t(x, s)], h: s === S.titulo ? 22 : undefined }));

  const buf = pasta([
    aba('Efetivadas', efet, COLS, CAB, cel),
    aba('Não efetivadas', naoEfet, COLS, CAB, cel),
    { nome:'Resumo', cols:[46,14], linhas:L2 },
    { nome:'Como ler', cols:[130], linhas:L3 }
  ]);
  const destino = path.join(SAIDA, 'Matrículas efetivadas Intellectus.xlsx');
  fs.writeFileSync(destino, buf);
  console.log('->', destino, Math.round(buf.length / 1024) + ' KB');
  console.log('  ' + todos.length + ' nomes · ' + efet.length + ' efetivadas · ' + naoEfet.length + ' não');
  console.log('  marcados na lista: ' + todos.filter(o => o.marcado).length +
    ' · marcados sem matrícula: ' + todos.filter(o => o.marcado && !o.efetivada).length +
    ' · efetivados sem a marca: ' + todos.filter(o => !o.marcado && o.efetivada).length);
  console.log('  cota paga: ' + efet.filter(o => o.fin && /paga/.test(o.fin.cota)).length + ' de ' + efet.length);
  return todos;
}

/* ---------------- bolsistas sociais ---------------- */

function fazerBolsistas() {
  const todos = analisar(lerBolsistas(), /MADUREIRA/i);
  const efet = todos.filter(o => o.efetivada);
  const naoEfet = todos.filter(o => !o.efetivada);

  const CAB = ['Nome na lista de bolsistas','SITUAÇÃO','Nome no Totvs','RA','Série','Turma',
    'Situação no Totvs','Tipo de matrícula','Data da matrícula','Contrato 2027','Mensalidades',
    'Anuidade de tabela','Bolsa lançada','Bolsa %','Cota de entrada'];
  const COLS = [38,28,34,13,8,9,20,17,14,13,12,15,14,9,20];
  const cel = (o, st) => {
    const c = o.cand, f = o.fin;
    return [
      t(o.nome, st.txt),
      t(o.st, /^Confirmado/.test(o.st) ? st.num : S.acao),
      t(c ? c.nome : '', st.txt), t(c ? c.ra : '', st.txt),
      t(c ? c.serie : '', st.num), t(c ? c.turma : '', st.num),
      t(c ? c.sit : '', st.txt), t(c ? c.tipo : '', st.num), t(c ? c.dt || '' : '', st.num),
      t(f ? (f.temContrato ? 'sim' : 'não') : '', st.num),
      f && f.temContrato ? (f.avista ? t('à vista', st.num) : n(f.nMens, st.num)) : t('', st.num),
      f && f.cheia ? m(f.cheia, st.moeda) : t('', st.num),
      f && f.bolsa ? m(f.bolsa, st.moeda) : t('', st.num),
      f && f.bolsa ? p(f.pct, st.pct) : t('', st.num),
      t(f ? f.cota : '', st.txt)
    ];
  };

  const L2 = [];
  const tit = x => L2.push({ cells:[t(x, S.titulo)], h:22 });
  const li = (a, b) => L2.push({ cells:[t(a), t(String(b), S.num)] });
  tit('Bolsistas sociais de Madureira');
  li('Nomes na lista', todos.length);
  li('Matrículas efetivadas no Totvs', efet.length);
  li('Ainda não efetivadas', naoEfet.length);
  L2.push({ cells:[] });
  tit('A bolsa está lançada?');
  const comBolsa = efet.filter(o => o.fin && o.fin.bolsa > 0);
  const cheios = efet.filter(o => o.fin && o.fin.temContrato && o.fin.bolsa <= 0);
  li('Com bolsa lançada no contrato', comBolsa.length);
  li('Contrato ativo a preço de tabela cheia', cheios.length);
  li('Sem contrato de 2027', efet.filter(o => o.fin && !o.fin.temContrato).length);
  if (comBolsa.length) {
    const pcts = comBolsa.map(o => o.fin.pct).sort((a, b) => a - b);
    L2.push({ cells:[t('Menor bolsa lançada'), t((pcts[0] * 100).toFixed(1).replace('.', ',') + '%', S.num)] });
    L2.push({ cells:[t('Maior bolsa lançada'), t((pcts[pcts.length - 1] * 100).toFixed(1).replace('.', ',') + '%', S.num)] });
  }

  const L3 = [];
  [['Como ler', S.titulo],
   ['A lista de bolsistas não tem RA: o cruzamento com o Totvs é por nome, dentro de Madureira.', S.legenda],
   ['CONFIRMADO é nome igual. CONFIRMADO PELO NOME PARECIDO é grafia diferente com 90% ou mais de semelhança — a lista não traz série para confirmar, então o corte é mais alto que o do Intellectus.', S.legenda],
   ['CONFERIR é parecido demais para ignorar e pouco para afirmar. NÃO ENCONTRADO é nome que não existe em Madureira no período letivo de 2027.', S.legenda],
   ['O que olhar', S.titulo],
   ['Bolsa social é anuidade zerada ou quase. Contrato ativo a preço de tabela cheia nesta lista quer dizer bolsa não lançada: a família recebe boleto integral de uma bolsa que foi concedida.', S.legenda],
   ['Esses alunos contam como matrícula na unidade e não trazem receita. Separados, o ticket médio de Madureira deixa de ser puxado para baixo por quem nunca ia pagar.', S.legenda],
   ['Ficha cadastral e ficha financeira de ' + DIA + ' de 2026.', S.legenda]
  ].forEach(([x, s]) => L3.push({ cells:[t(x, s)], h: s === S.titulo ? 22 : undefined }));

  const buf = pasta([
    aba('Efetivadas', efet, COLS, CAB, cel),
    aba('Não efetivadas', naoEfet, COLS, CAB, cel),
    { nome:'Resumo', cols:[46,14], linhas:L2 },
    { nome:'Como ler', cols:[130], linhas:L3 }
  ]);
  const destino = path.join(SAIDA, 'Matrículas efetivadas Bolsistas Sociais Madureira.xlsx');
  fs.writeFileSync(destino, buf);
  console.log('->', destino, Math.round(buf.length / 1024) + ' KB');
  console.log('  ' + todos.length + ' nomes · ' + efet.length + ' efetivadas · ' + naoEfet.length + ' não');
  const comB = efet.filter(o => o.fin && o.fin.bolsa > 0);
  console.log('  com bolsa lançada: ' + comB.length + ' · a preço de tabela cheia: ' +
    efet.filter(o => o.fin && o.fin.temContrato && o.fin.bolsa <= 0).length);
  return todos;
}

/* O painel precisa saber quem são, e por RA. O arquivo fica em dados/, fora do
   repositório, e é injetado na página na montagem — assim a lista sobrevive à
   importação diária, que refaz os dados mas não o molde. */
function gravarParaOPainel(intel, bols) {
  const linha = o => ({ ra: o.cand.ra, nome: o.cand.nome, serie: o.cand.serie,
    turma: o.cand.turma, sit: o.cand.sit, dt: o.cand.dt || null,
    cota: o.fin ? o.fin.cota : null,
    anual: o.fin && o.fin.cheia ? Math.round((o.fin.cheia - o.fin.bolsa) * 100) / 100 : null,
    pct: o.fin && o.fin.pct ? Math.round(o.fin.pct * 10000) / 10000 : null });
  const saida = {
    geradoEm: new Date().toISOString().slice(0, 10),
    fonte: DIA,
    grupos: [
      { id: 'intellectus', chip: 'INTELLECTUS', u: 'BG', nome: 'Intellectus',
        rot: 'Matrículas concluídas Intellectus (Bangu)',
        t: 'Base do Intellectus matriculada em Bangu',
        d: 'Alunos vindos do Intellectus, matriculados em Bangu. Contam nas matrículas da ' +
           'unidade como qualquer outra; estão reunidos aqui para se poder ver quantas vieram por esse caminho.',
        alunos: intel.filter(o => o.efetivada).map(linha) },
      { id: 'bolsa_social', chip: 'BOLSA SOCIAL', u: 'MD', nome: 'Bolsa social',
        rot: 'Bolsista social (Madureira)',
        t: 'Bolsistas sociais de Madureira',
        d: 'Bolsistas sociais de Madureira, com anuidade zerada ou quase. Contam nas matrículas ' +
           'da unidade; a lista serve para saber quantas são e quanto entra de receita por elas.',
        alunos: bols.filter(o => o.efetivada).map(linha) }
    ]
  };
  const destino = path.join(__dirname, '..', 'dados', 'bases-a-parte.json');
  fs.writeFileSync(destino, JSON.stringify(saida, null, 1));
  console.log('->', destino, saida.grupos.reduce((s, g) => s + g.alunos.length, 0) + ' alunos');
}

if (require.main === module) {
  console.log('Totvs de ' + DIA + ': ' + totvs.length + ' matrículas de 2027\n');
  const i = fazerIntellectus();
  console.log('');
  const b = fazerBolsistas();
  console.log('');
  gravarParaOPainel(i, b);
  console.log('\nPeso nas unidades:');
  const bangu = totvs.filter(a => /BANGU/i.test(a.uni) && EFETIVOU.has(a.sit)).length;
  const mad = totvs.filter(a => /MADUREIRA/i.test(a.uni) && EFETIVOU.has(a.sit)).length;
  const ie = i.filter(o => o.efetivada).length, be = b.filter(o => o.efetivada).length;
  console.log('  Bangu: ' + ie + ' de ' + bangu + ' matrículas vêm do Intellectus (' +
    (ie / bangu * 100).toFixed(1).replace('.', ',') + '%)');
  console.log('  Madureira: ' + be + ' de ' + mad + ' são bolsistas sociais (' +
    (be / mad * 100).toFixed(1).replace('.', ',') + '%)');
}

module.exports = { analisar, totvs };
