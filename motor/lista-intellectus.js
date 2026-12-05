/* A base do Intellectus inteira numa lista só, com o estado de cada aluno.
 *
 *   node motor/lista-intellectus.js ["01 de dezembro"]
 *
 * A planilha "Matrículas efetivadas Intellectus" separa em duas abas — quem
 * efetivou e quem não — e isso responde "quantos", não "o que falta em cada
 * um". Aqui são os 312 numa aba, uma linha por aluno, com uma coluna de status
 * que se filtra no Excel.
 *
 * O status sai de duas fontes, porque o Totvs sozinho não conta a história:
 *   · quem está lá, com a situação que tem (matriculado, pré, pendente,
 *     cancelado);
 *   · quem não está lá mas já pagou a 1ª cota — isso só o painel sabe, pelo
 *     cruzamento com a Layers, e é a fila que trava a unidade.
 *
 * "Matriculado?" é coluna à parte, e diz sim só para matrícula fechada. Pré-
 * matrícula é vaga reservada com contrato assinado: entra no total do painel,
 * mas não é matrícula, e misturar as duas numa coluna de sim/não é o tipo de
 * resumo que faz a unidade parar de cobrar quem falta. */

const fs = require('fs');
const path = require('path');
const { lerPlanilha } = require('./ler-xlsx.js');
const { pasta, colName } = require('./escrever-xlsx.js');
const { parecenca } = require('./cruzar.js');
const BX = require('./bases-externas.js');

const { RELATORIOS: B, LISTAS, PLANILHAS } = require('./pastas.js');
const pastaMaisRecente = () => {
  let melhor = null, quando = 0;
  for (const d of fs.readdirSync(B, { withFileTypes: true })) {
    if (!d.isDirectory()) continue;
    let st; try { st = fs.statSync(B + d.name + '/Ficha cadastral.XLSX'); } catch (e) { continue; }
    if (st.mtimeMs > quando) { quando = st.mtimeMs; melhor = d.name; }
  }
  if (!melhor) { console.error('Nenhuma pasta com Ficha cadastral em ' + B); process.exit(1); }
  return melhor;
};
const DIA = process.argv[2] || pastaMaisRecente();
const P_CAD = B + DIA + '/Ficha cadastral.XLSX';
const P_FIN = B + DIA + '/Ficha financeira.XLSX';
const P_INTEL = LISTAS + 'Base de alunos_Intellectus_2027.xlsx';
const P_PAINEL = path.join(__dirname, '..', 'dados', 'painel.json');
const SAIDA = PLANILHAS;

const norm = s => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '')
  .toUpperCase().replace(/[^A-Z ]/g, ' ').replace(/\s+/g, ' ').trim();

/* ---------------- fontes ---------------- */

const totvs = BX.lerTotvs(lerPlanilha(P_CAD));
const porRA = BX.lerFinanceiro(lerPlanilha(P_FIN));
const lista = fs.existsSync(P_INTEL)
  ? BX.lerIntellectus(lerPlanilha(P_INTEL))
  : (() => { // a planilha pode não estar na pasta: a lista guardada vale igual
      const p = path.join(__dirname, '..', 'dados', 'listas-unidades.json');
      const j = JSON.parse(fs.readFileSync(p, 'utf8'));
      console.log('(base do Intellectus lida da lista guardada, não da planilha)');
      return j.intellectus;
    })();
const alunos = BX.analisar(lista, totvs, porRA, /BANGU/i, parecenca);

// Quem pagou a 1ª cota e ainda não tem matrícula no Totvs só aparece no painel.
const painel = fs.existsSync(P_PAINEL) ? JSON.parse(fs.readFileSync(P_PAINEL, 'utf8')) : null;
const pagosSemTotvs = new Map();
// A data do pagamento vale para qualquer um: quem já está matriculado também
// pagou um dia, e a coluna vazia leria como "não pagou".
const pagoPorRA = new Map(), pagoPorNome = new Map();
if (painel) {
  const l = painel.cap.listas.find(x => x.id === 'falta_totvs');
  (l ? l.itens : []).filter(i => i.u === 'BG').forEach(i => pagosSemTotvs.set(norm(i.nome), i));
  painel.cap.listas.forEach(x => x.itens.filter(i => i.u === 'BG' && i.data).forEach(i => {
    if (i.ra && !pagoPorRA.has(i.ra)) pagoPorRA.set(i.ra, i);
    const n = norm(i.nome);
    if (!pagoPorNome.has(n)) pagoPorNome.set(n, i);
  }));
}
const achaPago = x => {
  const direto = pagosSemTotvs.get(x.n);
  if (direto) return direto;
  let melhor = null, sc = 0;
  for (const [n, i] of pagosSemTotvs) { const s = parecenca(x.n, n); if (s > sc) { sc = s; melhor = i; } }
  return melhor && sc >= 0.90 ? melhor : null;
};

/* ---------------- o status de cada aluno ---------------- */

const MAT = /^(Matriculado|Reserva de vaga - Matriculado)$/i;
const PRE = /^(Pré-Matriculado|Reserva de vaga - Pré-Mat)$/i;
const ORDEM = ['Matriculado', 'Pré-matriculado', 'Pagou a cota, falta lançar',
  'Matrícula pendente', 'Cancelado no Totvs', 'Conferir — nome parecido', 'Sem movimento'];

alunos.forEach(o => {
  // Só o pareamento confirmado dá situação ao aluno. "Conferir" é parecença de
  // 70% a 80% com OUTRA pessoa de Bangu — a base tem muita Ana Clara e muita
  // Maria Eduarda —, e tratar isso como se fosse a mesma pessoa traria o RA, a
  // anuidade e a situação de um terceiro para a linha dela.
  o.conf = /^Confirmado/.test(o.st);
  const c = o.conf ? o.cand : null, sit = c ? String(c.sit || '') : '';
  o.pago = achaPago(o);
  if (c && MAT.test(sit)) o.status = 'Matriculado';
  else if (c && PRE.test(sit)) o.status = 'Pré-matriculado';
  else if (c && /Pendente/i.test(sit)) o.status = 'Matrícula pendente';
  else if (c && /Cancel|Desist/i.test(sit)) o.status = 'Cancelado no Totvs';
  // Pagamento vale mais que parecença frouxa: o painel procurou esse aluno no
  // Totvs, não achou nem sugestão, e a cota está paga. A fila é real.
  else if (o.pago) o.status = 'Pagou a cota, falta lançar';
  else if (o.st === 'Conferir') o.status = 'Conferir — nome parecido';
  else o.status = 'Sem movimento';
  o.matriculado = o.status === 'Matriculado';
  // Pagamento para a coluna: pelo RA quando o aluno já está no Totvs, pelo nome
  // quando ainda não está.
  o.pgto = o.pago || (c && c.ra && pagoPorRA.get(c.ra)) || pagoPorNome.get(o.n) || null;
});
alunos.sort((a, b) => ORDEM.indexOf(a.status) - ORDEM.indexOf(b.status) ||
  a.nome.localeCompare(b.nome, 'pt'));

/* ---------------- planilha ---------------- */

const S = { hdr:1, txt:2, data:3, moeda:4, pct:5, num:6, acao:7, marca:8, titulo:9,
            legenda:10, verde:11, lar:12, larData:13, larMoeda:14, larNum:15 };
const t = (v, s) => ({ v: v == null ? '' : v, t:'s', s: s == null ? S.txt : s });
const n = (v, s) => ({ v: v || 0, t:'n', s: s == null ? S.num : s });
const m = (v, s) => ({ v: Math.round((v || 0) * 100) / 100, t:'m', s: s == null ? S.moeda : s });
const p = (v, s) => ({ v: Math.round((v || 0) * 10000) / 10000, t:'n', s: s == null ? S.pct : s });

const CAB = ['Unidade', 'Aluno (lista do Intellectus)', 'Matriculado?', 'STATUS',
  'Lista de origem', 'Turma 2027', 'Marcado pela unidade', 'Pagou a 1ª cota em', 'Há quantos dias',
  'Nome no Totvs', 'RA', 'Série', 'Turma', 'Situação no Totvs', 'Tipo de matrícula',
  'Data da matrícula', 'Contrato 2027', 'Mensalidades', 'Anuidade lançada', 'Bolsa lançada',
  'Bolsa %', 'Cota de entrada', 'Anuidade proposta', '1ª cota proposta', 'Mensalidade proposta',
  'Como foi achado'];
const COLS = [10, 38, 13, 26, 16, 12, 19, 17, 14, 34, 13, 8, 9, 20, 17, 15, 13, 12, 16, 14, 9, 20, 16, 14, 17, 26];

// Status que pedem ação ficam em destaque; o resto segue a tinta da linha.
const corDoStatus = o => o.status === 'Matriculado' ? S.verde
  : (o.status === 'Sem movimento' || o.status === 'Cancelado no Totvs') ? null : S.acao;

const cel = (o, st) => {
  // As colunas do Totvs e as do financeiro só se preenchem com o pareamento
  // confirmado. Num "Conferir", elas seriam de outra pessoa.
  const c = o.conf ? o.cand : null, f = o.conf ? o.fin : null;
  const cor = corDoStatus(o);
  return [
    t('Bangu', st.num),
    t(o.nome, st.txt),
    t(o.matriculado ? 'sim' : 'não', o.matriculado ? S.verde : st.num),
    t(o.status, cor || st.txt),
    t(o.origem, st.txt),
    t(o.turma, st.num),
    t(o.marcado ? 'sim' : 'não', st.num),
    t(o.pgto ? o.pgto.data || '' : '', st.num),
    o.pgto && o.pgto.dias != null ? n(o.pgto.dias, st.num) : t('', st.num),
    t(c ? c.nome : '', st.txt), t(c ? c.ra : '', st.txt),
    t(c ? c.serie : '', st.num), t(c ? c.turma : '', st.num),
    t(c ? c.sit : '', st.txt), t(c ? c.tipo : '', st.num), t(c ? c.dt || '' : '', st.num),
    t(f ? (f.temContrato ? 'sim' : 'não') : '', st.num),
    f && f.temContrato ? (f.avista ? t('à vista', st.num) : n(f.nMens, st.num)) : t('', st.num),
    f && f.cheia ? m(f.cheia - f.bolsa, st.moeda) : t('', st.num),
    f && f.bolsa ? m(f.bolsa, st.moeda) : t('', st.num),
    f && f.bolsa ? p(f.pct, st.pct) : t('', st.num),
    t(f ? f.cota : '', st.txt),
    o.anuidade ? m(o.anuidade, st.moeda) : t('', st.num),
    o.cotaProp ? m(o.cotaProp, st.moeda) : t('', st.num),
    o.mensProp ? m(o.mensProp, st.moeda) : t('', st.num),
    t(o.conf
      ? o.st + (o.sc && o.sc < 1 ? ' (' + Math.round(o.sc * 100) + '%)' : '')
      : o.st === 'Conferir'
        ? 'Parece ' + o.cand.nome + ' (' + Math.round(o.sc * 100) + '%, ' +
          (o.cand.serie || 's/ série') + ', ' + o.cand.sit + ') — conferir'
        : o.st, st.num)
  ];
};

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

/* ---- resumo ---- */
const L2 = [];
const tit = x => L2.push({ cells:[t(x, S.titulo)], h:22 });
const li = (r, v, s) => L2.push({ cells:[t(r), n(v, s)] });
tit('Base do Intellectus em Bangu — ' + DIA);
li('Nomes na lista', alunos.length);
L2.push({ cells:[] });
tit('Em que pé está cada um');
ORDEM.forEach(s => { const q = alunos.filter(o => o.status === s).length;
  if (q) li(s, q, s === 'Matriculado' ? S.verde : s === 'Sem movimento' ? S.num : S.acao); });
L2.push({ cells:[] });
tit('O que a unidade tem em mãos');
const andando = alunos.filter(o => /Matriculado|Pré-matriculado|Pagou|pendente/.test(o.status));
li('Já começaram (matrícula, pré, pendente ou cota paga)', andando.length);
li('Fechadas de verdade', alunos.filter(o => o.matriculado).length, S.verde);
li('Esperando ação da unidade', alunos.filter(o =>
  /Pré-matriculado|Pagou|pendente|Conferir/.test(o.status)).length, S.acao);
li('Sem nenhum movimento', alunos.filter(o => o.status === 'Sem movimento').length);
L2.push({ cells:[] });
tit('Por lista de origem');
['Matriculados 27', 'Não Renovados'].forEach(o => {
  const xs = alunos.filter(a => a.origem === o);
  if (xs.length) li(o + ' — na lista', xs.length);
  if (xs.length) li(o + ' — matriculados', xs.filter(a => a.matriculado).length, S.verde);
});
L2.push({ cells:[] });
tit('Marcação da unidade na planilha');
li('Marcados como lançados', alunos.filter(o => o.marcado).length);
li('Marcados e sem matrícula no Totvs', alunos.filter(o => o.marcado && !o.matriculado).length, S.acao);
li('Matriculados que a unidade não marcou', alunos.filter(o => !o.marcado && o.matriculado).length);
L2.push({ cells:[] });
tit('Dinheiro');
const comAnuidade = alunos.filter(o => o.matriculado && o.fin && o.fin.cheia);
L2.push({ cells:[t('Anuidade lançada das matriculadas, líquida de bolsa'),
  m(comAnuidade.reduce((s, o) => s + (o.fin.cheia - o.fin.bolsa), 0))] });
const esperando = alunos.filter(o => /Pré-matriculado|Pagou|pendente/.test(o.status) && o.anuidade);
L2.push({ cells:[t('Anuidade proposta de quem está na fila (' + esperando.length + ' alunos)'),
  m(esperando.reduce((s, o) => s + o.anuidade, 0))] });

/* ---- como ler ---- */
const L3 = [];
[['Como ler', S.titulo],
 ['Uma linha por aluno da base do Intellectus, na ordem do status. Filtre pela coluna STATUS.', S.legenda],
 ['MATRICULADO é matrícula fechada no Totvs. Só esses têm "sim" na coluna Matriculado?.', S.legenda],
 ['PRÉ-MATRICULADO é contrato assinado e vaga reservada, com a matrícula ainda não fechada. O painel soma esses no total da unidade; esta planilha os mantém separados, porque é a unidade que precisa fechá-los.', S.legenda],
 ['PAGOU A COTA, FALTA LANÇAR é aluno que pagou a 1ª cota no Marketplace e não existe no Totvs para 2027. É a fila que trava a matrícula, e as colunas de pagamento dizem desde quando.', S.legenda],
 ['MATRÍCULA PENDENTE é registro aberto no Totvs e não concluído.', S.legenda],
 ['CONFERIR — NOME PARECIDO é parecido demais para ignorar e pouco para afirmar: a unidade olha e decide.', S.legenda],
 ['SEM MOVIMENTO é quem não aparece no Totvs de Bangu e não tem pagamento localizado.', S.legenda],
 ['Como o cruzamento é feito', S.titulo],
 ['A lista do Intellectus não tem RA: o encontro com o Totvs é por nome, dentro de Bangu. Nome igual confirma; nome parecido só confirma com a mesma série — foi assim que "Laura De Andrade Melo" apareceu no Totvs como "LAURA ANDRADE DE MELO".', S.legenda],
 ['A coluna "Marcado pela unidade" é a caixa da planilha do Intellectus. Ela não decide nada aqui: quem diz se o aluno está matriculado é o Totvs.', S.legenda],
 ['As três últimas colunas de valores são a proposta da planilha do Intellectus. As do meio são o que está lançado no Totvs. Divergência entre as duas é o que a unidade precisa acertar.', S.legenda],
 ['Fontes: ficha cadastral e ficha financeira de ' + DIA + ' de 2026' +
   (painel ? ', e o pagamento da 1ª cota do painel de ' + painel.geradoEm + '.' : '.'), S.legenda]
].forEach(([x, s]) => L3.push({ cells:[t(x, s)], h: s === S.titulo ? 22 : undefined }));

const buf = pasta([
  aba('Alunos do Intellectus', alunos, COLS, CAB, cel),
  { nome:'Resumo', cols:[52, 14], linhas:L2 },
  { nome:'Como ler', cols:[130], linhas:L3 }
]);
const destino = path.join(SAIDA, 'Alunos do Intellectus - situação.xlsx');
fs.writeFileSync(destino, buf);

console.log('Totvs de ' + DIA + '\n');
console.log('-> ' + destino + '  ' + Math.round(buf.length / 1024) + ' KB');
console.log('   ' + alunos.length + ' alunos numa aba só\n');
ORDEM.forEach(s => { const q = alunos.filter(o => o.status === s).length;
  if (q) console.log('   ' + String(q).padStart(4) + '  ' + s); });
