/* A curva dia a dia, reconstruída das pastas de relatórios.
 *
 *   node motor/historico.js
 *
 * Cada pasta de "Matrículas 2027" é uma foto do Totvs num dia. Rodar o mesmo
 * cruzamento em todas devolve a série: quantas matrículas de captação e quantas
 * rematrículas existiam em cada data, por unidade — a unidade importa porque o
 * painel inteiro responde ao chip da unidade, e um gráfico que ignorasse o
 * filtro mentiria junto com ele.
 *
 * A data vem da Ficha cadastral, não do nome da pasta: há "06 fr nobembro" na
 * pasta, e o arquivo sabe quando foi gerado.
 *
 * Isto roda uma vez, para trás. O ponto de cada novo dia é acrescentado pela
 * própria página na importação — o histórico não depende de alguém rodar isto. */

const fs = require('fs');
const path = require('path');
const C = require('./cruzar.js');
const M = require('./montar-painel.js');

const B = process.env.BASE || require('./pastas.js').RELATORIOS;
const SAIDA = path.join(__dirname, '..', 'dados', 'historico.json');
const CODE = C.CODE, ORDER = C.ORDER;

const iso = ms => new Date(ms - new Date(ms).getTimezoneOffset() * 60000)
  .toISOString().slice(0, 10);

const pastas = [];
for (const d of fs.readdirSync(B, { withFileTypes: true })) {
  if (!d.isDirectory()) continue;
  const dir = path.join(B, d.name);
  const cad = path.join(dir, 'Ficha cadastral.XLSX');
  let st; try { st = fs.statSync(cad); } catch (e) { continue; }
  const arqs = fs.readdirSync(dir).sort();
  // Mais de um export da Layers no mesmo dia acontece, e o painel usa o último.
  // O nome carrega a hora, então ordem alfabética já resolve.
  const mkt = arqs.filter(f => /itens_da_venda/i.test(f)).pop();
  const fin = arqs.find(f => /^Ficha financeira\.XLSX$/i.test(f));
  pastas.push({ nome: d.name, dir, cad, d: iso(st.mtimeMs), ms: st.mtimeMs,
    mkt: mkt ? path.join(dir, mkt) : null, fin: fin ? path.join(dir, fin) : null });
}
// Mesma data em duas pastas: vale a foto mais recente do dia.
pastas.sort((a, b) => a.ms - b.ms);
const porDia = new Map();
pastas.forEach(p => porDia.set(p.d, p));
const fila = [...porDia.values()].sort((a, b) => a.d.localeCompare(b.d));

// Quem estava matriculado em 2026 não muda de um dia para outro: a base de 2026
// mais recente vale para a curva inteira. Assim o passado segue a mesma regra
// de aluno da casa do painel de hoje (05/12/2026), sem degrau na curva.
const a2026 = pastas.map(p => path.join(p.dir, 'Alunos 2026.XLSX')).filter(f => fs.existsSync(f)).pop() || null;

// O que já está calculado fica: refazer dois meses de cruzamento toda vez só
// para acrescentar o dia de hoje é desperdício, e o passado não muda.
// "node motor/historico.js --tudo" recalcula do zero.
const tudo = process.argv.includes('--tudo');
let antigos = [];
if(!tudo && fs.existsSync(SAIDA)){
  try{ const j = JSON.parse(fs.readFileSync(SAIDA, 'utf8'));
    if(j && Array.isArray(j.dias)) antigos = j.dias; }catch(e){}
}
// Ponto calculado com a regra antiga de aluno da casa é refeito. Mudou a regra,
// muda REGRA: 2026.1 = 3ª série de 2026 em curso (PV/PM) é captação (10/12/2026).
const REGRA = 2026.1;
if (a2026) antigos = antigos.filter(x => x.regra === REGRA);
const jaTem = new Set(antigos.map(x => x.d));
const faltam = fila.filter(p => !jaTem.has(p.d));

console.log(fila.length + ' dias com Ficha cadastral, de ' + fila[0].d + ' a ' + fila[fila.length - 1].d);
console.log(antigos.length + ' já calculados · ' + faltam.length + ' a calcular\n');

// Os números saem da mesma função que monta o painel, não de uma contagem
// paralela: contar por fora dava 1.183 onde o cartão diz 1.182, e uma curva
// que discorda do cartão ao lado não serve para nada.
const porUni = (placar, campo) => { const o = {}; ORDER.forEach(c => o[c] = 0);
  placar.forEach(p => { if (o[p.code] != null) o[p.code] = p[campo] || 0; }); return o; };
const soma = o => Object.values(o).reduce((a, b) => a + b, 0);

const dias = antigos.slice();
for (const p of faltam) {
  const t0 = Date.now();
  let r;
  try { r = C.cruzar(p.cad, null, p.mkt, p.fin, null, { alunos2026: a2026 }); }
  catch (e) { console.log(p.d + '  FALHOU: ' + e.message); continue; }
  const pnl = M.montar(r, null, {});
  const rp = (pnl.rem && pnl.rem.placar) || [];
  const ponto = {
    d: p.d, regra: a2026 ? REGRA : 1,
    cap:    porUni(pnl.cap.placar, 'mat'),
    capPre: porUni(pnl.cap.placar, 'pre'),
    rem:    porUni(rp, 'renovados'),
    remPre: porUni(rp, 'pre')
  };
  // Sem a ficha financeira quem pagou pelo Portal não entra no universo da
  // captação: o ponto fica alguns alunos abaixo. Marcado, para não parecer queda.
  if (!p.fin) ponto.semFin = true;
  if (!p.mkt) ponto.semMkt = true;
  dias.push(ponto);
  console.log(p.d + '  captação ' + String(soma(ponto.cap)).padStart(5) +
    ' (+' + soma(ponto.capPre) + ' pré)  renovação ' + String(soma(ponto.rem)).padStart(5) +
    ' (+' + soma(ponto.remPre) + ' pré)' +
    (p.fin ? '' : '  [sem financeiro]') + (p.mkt ? '' : '  [sem Layers]') +
    '   ' + ((Date.now() - t0) / 1000).toFixed(0) + 's  · ' + p.nome);
}

dias.sort((a, b) => a.d.localeCompare(b.d));
fs.writeFileSync(SAIDA, JSON.stringify({ geradoEm: iso(Date.now()), dias }));
console.log('\n-> ' + SAIDA + '  ' + dias.length + ' dias, ' +
  (fs.statSync(SAIDA).size / 1024).toFixed(0) + ' KB');
