/* Rol dos alunos ativos em 2026, reconstruído de todos os exports do Totvs.
 *
 *   node motor/casa-rol.js ["C:/Users/ti/Desktop/Matrículas 2027"]
 *
 * Ativo em 2026 = teve a linha de REMATRÍCULA 2027 que o Totvs gerou para todo
 * aluno de 2026. A unidade apaga essa linha quando abre uma MATRÍCULA nova, por
 * isso o export do dia não basta: percorre todas as pastas e junta quem um dia
 * teve. Para quem não tem mais rematrícula no último export, guarda a última
 * data em que ela aparecia e com que situação.
 *
 * Escreve dados/casa-ativos.json, que o montar-app.js põe no molde da página.
 * Depois disso a própria página mantém o rol a cada importação. */

const fs = require('fs');
const path = require('path');
const { lerPlanilha } = require('./ler-xlsx.js');
const { casaEmpacotar, casaHash } = require('./casa-irregular.js');

const BASE = process.argv[2] || 'C:/Users/ti/Desktop/Matrículas 2027';
const MES = { janeiro: 1, fevereiro: 2, 'março': 3, marco: 3, abril: 4, maio: 5, junho: 6, julho: 7,
  agosto: 8, setembro: 9, outubro: 10, novembro: 11, nobembro: 11, dezembro: 12 };
const dataDaPasta = d => { const m = d.match(/^(\d{1,2})\s+\S+\s+(\S+)/);
  return m && MES[m[2].toLowerCase()] ? '2026-' + String(MES[m[2].toLowerCase()]).padStart(2, '0') + '-' + m[1].padStart(2, '0') : null; };
const br = iso => iso.slice(8, 10) + '/' + iso.slice(5, 7) + '/' + iso.slice(0, 4);

const retratos = [];
for (const d of fs.readdirSync(BASE)) {
  const p = path.join(BASE, d), dia = dataDaPasta(d);
  if (!dia || !fs.statSync(p).isDirectory()) continue;
  for (const f of fs.readdirSync(p)) {
    if (!/\.xlsx$/i.test(f) || f.startsWith('~$') || /itens_da_venda|alunos-pedidos|TM BOL/i.test(f)) continue;
    let wb; try { wb = lerPlanilha(path.join(p, f)); } catch (e) { continue; }
    for (const a of wb.abas) {
      const L = a.linhas; if (!L || !L.length) continue;
      const h = L[0].map(v => String(v == null ? '' : v).trim());
      const iRA = h.indexOf('RA'), iT = h.indexOf('TIPO MATRICULA'), iS = h.indexOf('SITUACAO MATRICULA'), iP = h.indexOf('PERIODO LETIVO');
      if (iRA < 0 || iT < 0 || iS < 0 || iP < 0) continue;   // só a ficha cadastral do Totvs
      const rem = new Map();
      for (const r of L.slice(1)) if (r[iT] === 'REMATRÍCULA' && r[iRA] && String(r[iP]) === '2027')
        (rem.get(r[iRA]) || rem.set(r[iRA], new Set()).get(r[iRA])).add(r[iS]);
      retratos.push({ dia, rem });
      console.error(dia, f, rem.size, 'com rematrícula');
    }
  }
}
retratos.sort((a, b) => a.dia.localeCompare(b.dia));
const ultimo = retratos[retratos.length - 1];
const ativos = new Set(), visto = new Map();
for (const r of retratos) for (const [ra, st] of r.rem) { ativos.add(ra); visto.set(ra, { dia: r.dia, st: [...st] }); }
const vistas = {};
for (const ra of ativos) if (!ultimo.rem.has(ra)) { const v = visto.get(ra); vistas[casaHash(ra)] = br(v.dia) + ' (' + v.st.join('/') + ')'; }

const saida = { geradoEm: ultimo.dia, desde: retratos[0].dia, retratos: retratos.length,
  v: 2, h: casaEmpacotar(new Set([...ativos].map(casaHash))), vistas };
const destino = path.join(__dirname, '..', 'dados', 'casa-ativos.json');
fs.writeFileSync(destino, JSON.stringify(saida));
console.log(ativos.size, 'alunos ativos em 2026 ·', Object.keys(vistas).length, 'com a rematrícula apagada ·',
  retratos.length, 'exports de', retratos[0].dia, 'a', ultimo.dia, '·', Math.round(JSON.stringify(saida).length / 1024), 'KB');
