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

const { RELATORIOS: B, LISTAS, PLANILHAS } = require('./pastas.js');
const PASTA = process.env.PASTA || null;
// Sem PASTA nem DIA, vale a pasta mais recente que tenha Ficha cadastral — a
// mesma que o atualizar.cmd escolhe. Antes havia uma data fixa aqui, e o
// cruzamento do dia conferia a base contra um Totvs velho sem avisar.
const diaMaisRecente = () => {
  let melhor = null, quando = 0;
  for (const d of fs.readdirSync(B, { withFileTypes:true })) {
    if (!d.isDirectory()) continue;
    const f = B + d.name + '/Ficha cadastral.XLSX';
    let st; try { st = fs.statSync(f); } catch (e) { continue; }
    if (st.mtimeMs > quando) { quando = st.mtimeMs; melhor = d.name; }
  }
  if (!melhor) { console.error('Nenhuma pasta com Ficha cadastral em ' + B); process.exit(1); }
  return melhor;
};
const DIA = process.env.DIA ||
  (PASTA ? require('path').basename(PASTA) : diaMaisRecente());
const P_CAD = process.env.CADASTRO || ((PASTA || (B + DIA)) + '/Ficha cadastral.XLSX');
const P_FIN = process.env.FICHA || ((PASTA || (B + DIA)) + '/Ficha financeira.XLSX');
const P_INTEL = process.env.INTELLECTUS || (LISTAS + 'Base de alunos_Intellectus_2027.xlsx');
const P_BOLSA = process.env.BOLSISTAS || (LISTAS + 'BOLSISTAS SOCIAIS unidade Madureira 2027.xlsx');
const SAIDA = process.argv[2] || PLANILHAS;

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

/* ---------------- Totvs e as listas ---------------- */

// O cruzamento mora em bases-externas.js, compartilhado com a importação feita
// dentro da página: a regra não pode existir em duas cópias.
const BX = require('./bases-externas.js');
const EFETIVOU = BX.EFETIVOU;

const totvs = BX.lerTotvs(lerPlanilha(P_CAD));
const porRA = BX.lerFinanceiro(lerPlanilha(P_FIN));
const financeiro = ra => BX.financeiro(porRA, ra);
const analisar = (lista, filtroUni) => BX.analisar(lista, totvs, porRA, filtroUni, parecenca);
const existe = p => { try { return fs.existsSync(p); } catch (e) { return false; } };
const lerIntellectus = () => existe(P_INTEL) ? BX.lerIntellectus(lerPlanilha(P_INTEL)) : [];
const lerBolsistas = () => existe(P_BOLSA) ? BX.lerBolsistas(lerPlanilha(P_BOLSA)) : [];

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
  const porId = { intellectus: intel, bolsa_social: bols };
  const saida = {
    geradoEm: new Date().toISOString().slice(0, 10),
    fonte: DIA,
    grupos: BX.GRUPOS.map(g => ({ id:g.id, chip:g.chip, u:g.u, nome:g.nome, rot:g.rot, t:g.t, d:g.d,
      naLista: (porId[g.id] || []).length,
      alunos: BX.umPorRA((porId[g.id] || []).filter(o => o.efetivada)).map(BX.linhaDoPainel) }))
  };
  // Lista que não veio não zera o grupo: fica a última conferida, com a data
  // dela à vista no painel. Zerar seria apagar informação boa por descuido.
  const anterior = path.join(__dirname, '..', 'dados', 'bases-a-parte.json');
  if (fs.existsSync(anterior)) {
    const velho = JSON.parse(fs.readFileSync(anterior, 'utf8'));
    saida.grupos = saida.grupos.map(g => {
      if (g.naLista) return g;
      const v = (velho.grupos || []).find(x => x.id === g.id);
      if (!v || !v.alunos || !v.alunos.length) return g;
      console.log('   ' + g.nome + ': lista não veio, mantendo a de ' + (velho.geradoEm || '?'));
      return { ...g, alunos: v.alunos, naLista: v.naLista || v.alunos.length, geradoEm: velho.geradoEm };
    });
  }
  const destino = path.join(__dirname, '..', 'dados', 'bases-a-parte.json');
  fs.writeFileSync(destino, JSON.stringify(saida, null, 1));
  // Os nomes também, para a página guardar e cruzar sozinha todo dia: as duas
  // listas são fixas, não faz sentido anexá-las de novo a cada importação.
  const nomes = { geradoEm: saida.geradoEm,
    intellectus: existe(P_INTEL) ? BX.lerIntellectus(lerPlanilha(P_INTEL)) : null,
    bolsistas: existe(P_BOLSA) ? BX.lerBolsistas(lerPlanilha(P_BOLSA)) : null };
  const pNomes = path.join(__dirname, '..', 'dados', 'listas-unidades.json');
  if (nomes.intellectus || nomes.bolsistas) {
    if (fs.existsSync(pNomes)) {
      const v = JSON.parse(fs.readFileSync(pNomes, 'utf8'));
      if (!nomes.intellectus) nomes.intellectus = v.intellectus || [];
      if (!nomes.bolsistas) nomes.bolsistas = v.bolsistas || [];
    }
    fs.writeFileSync(pNomes, JSON.stringify(nomes));
    console.log('->', pNomes, ((nomes.intellectus||[]).length + (nomes.bolsistas||[]).length) + ' nomes guardados');
  }
  console.log('->', destino, saida.grupos.reduce((s2, g) => s2 + g.alunos.length, 0) + ' alunos');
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
