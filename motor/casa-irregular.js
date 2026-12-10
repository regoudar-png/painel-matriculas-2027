/* Aluno da casa lançado como MATRÍCULA (captação) em vez de REMATRÍCULA.
 *
 * Aluno da casa = ativo em 2026 ou com RA de 2026 (MT26…). "Ativo em 2026" é
 * quem recebeu a linha de REMATRÍCULA que o Totvs gerou para todo aluno de
 * 2026 (usuário IMPORTADOR). Essa linha some quando a unidade a apaga para
 * abrir uma matrícula nova, então o export do dia não basta: a página guarda o
 * rol de quem um dia teve rematrícula (casa-ativos) e o rol só cresce.
 *
 * Só entra quem está Matriculado ou Pré-Matriculado na MATRÍCULA. O
 * Semi-Integral (CCT) fica de fora: é complemento da matrícula regular.
 *
 * Classes:
 *   rematriculado  tem REMATRÍCULA Matriculado/Pré hoje — a MATRÍCULA é duplicata
 *   migrado        a rematrícula foi apagada, cancelada ou ficou pendente e a
 *                  MATRÍCULA é que carrega o aluno: virou captação
 *   ra2026         RA de 2026 que nunca teve rematrícula — a confirmar
 *
 * Com a base de 2026 (a2026, desde 05/12/2026) aluno da casa é quem estava
 * matriculado em 2026 — a definição da coordenação. O rol de rematrículas e o
 * RA MT26 deixam de decidir: quem em 2026 só foi cancelado ou pendente é
 * ex-aluno e volta como captação. A classe ra2026 some.
 *
 * Desde 10/12/2026, quem fez a 3ª série em 2026 e entrou em curso (PV ou PM) é
 * captação e não aparece aqui, salvo se tiver também rematrícula efetivada. A
 * mesma regra está em cruzar.js (lerTotvs).
 *
 * Funciona no Node e no navegador: recebe as planilhas já lidas ({abas}). */

const CASA_UNI = [['NOVA IGUA', 'NI'], ['TAQUARA', 'TQ'], ['CAXIAS', 'CX'], ['BANGU', 'BG'],
  ['TIJUCA', 'TJ'], ['CAMPO GRANDE', 'CG'], ['MERITI', 'SJ'], ['RETIRO', 'RT'], ['RECREIO', 'AM'],
  ['MADUREIRA', 'MD'], ['ROCHA MIRANDA', 'RM']];
const casaSemAcento = s => String(s == null ? '' : s).normalize('NFD').replace(/[̀-ͯ]/g, '')
  .toUpperCase().replace(/[^A-Z0-9 ]/g, ' ').replace(/\s+/g, ' ').trim();
const casaUnidade = s => { const n = casaSemAcento(s);
  for (const [k, c] of CASA_UNI) if (n.indexOf(k) >= 0) return c; return '??'; };
const casaEfetiva = s => s === 'Matriculado' || s === 'Pré-Matriculado' ||
  s === 'Reserva de vaga - Matriculado' || s === 'Reserva de vaga - Pré-Mat';

// A maior aba e um leitor de coluna pelo nome do cabeçalho.
function casaAba(wb, exige) {
  if (!wb || !wb.abas) return null;
  for (const a of wb.abas.filter(a => a.linhas && a.linhas.length)
    .sort((a, b) => b.linhas.length - a.linhas.length)) {
    const cab = (a.linhas[0] || []).map(v => String(v == null ? '' : v).trim());
    if (exige.every(k => cab.indexOf(k) >= 0)) {
      const ix = {}; cab.forEach((k, i) => { if (!(k in ix)) ix[k] = i; });
      return { linhas: a.linhas.slice(1), c: (r, k) => (ix[k] == null ? null : r[ix[k]]) };
    }
  }
  return null;
}

// O rol não guarda RA: a página é pública. Guarda uma impressão digital de
// cada RA (FNV-1a de 32 bits, 7 caracteres), que só serve para comparar: a
// página calcula a do RA de hoje e procura no rol. Colisão entre 5 mil alunos
// em 4 bilhões de valores não acontece na prática.
function casaHash(ra) {
  const s = 'matriz-casa|' + String(ra).trim().toUpperCase();
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0; }
  return h.toString(36).padStart(7, '0');
}
const casaChave = k => /^MT\d/.test(k) ? casaHash(k) : k;   // rol antigo, com RA
function casaDesempacotar(rol) {
  const s = new Set();
  if (rol && rol.h) String(rol.h).split(' ').forEach(x => x && s.add(x));
  if (rol && rol.ras) for (const p in rol.ras) String(rol.ras[p]).split(' ').forEach(n => n && s.add(casaHash(p + n)));
  return s;
}
const casaEmpacotar = set => [...set].sort().join(' ');
const casaSerial = v => { const n = +v; if (!n || n < 30000) return null;
  const d = new Date(Date.UTC(1899, 11, 30) + Math.floor(n) * 864e5);
  return d.toISOString().slice(0, 10); };
const casaBr = iso => iso ? iso.slice(8, 10) + '/' + iso.slice(5, 7) + '/' + iso.slice(0, 4) : '';

/**
 * cad, fin, mkt: planilhas lidas (fin e mkt opcionais).
 * rol: { geradoEm, ras:{prefixo:"…"}, vistas:{RA:"texto"} } guardado na página.
 * hoje: 'AAAA-MM-DD' do export.
 * Devolve { casa, rol } — casa vai para o painel, rol volta para o molde.
 */
function casaIrregular(cad, fin, mkt, rol, hoje, a2026) {
  const T = casaAba(cad, ['RA', 'TIPO MATRICULA', 'SITUACAO MATRICULA', 'NOME ALUNO']);
  if (!T) return { casa: null, rol: rol || null };
  const linhas = T.linhas.filter(r => T.c(r, 'RA') && !/\bTESTE\b/i.test(String(T.c(r, 'NOME ALUNO') || '')));

  // Data do export: a maior DATA MATRICULA (o nome do arquivo mente).
  if (!hoje) { let mx = 0; linhas.forEach(r => { const v = +T.c(r, 'DATA MATRICULA'); if (v > mx) mx = v; });
    hoje = casaSerial(mx) || new Date().toISOString().slice(0, 10); }

  const porRA = new Map();
  linhas.forEach(r => { const ra = String(T.c(r, 'RA')).trim();
    (porRA.get(ra) || porRA.set(ra, []).get(ra)).push(r); });

  // O rol cresce com as rematrículas de hoje. Quem estava no rol e não tem
  // rematrícula hoje sumiu depois da última importação: fica registrado que
  // ainda existia naquela data. Só esses ganham registro — guardar a data de
  // todos seriam 7 mil entradas.
  const ativos = casaDesempacotar(rol);
  const vistas = {};
  for (const k in ((rol && rol.vistas) || {})) vistas[casaChave(k)] = rol.vistas[k];
  const temRem = new Set();
  for (const [ra, rs] of porRA)
    if (rs.some(r => T.c(r, 'TIPO MATRICULA') === 'REMATRÍCULA')) temRem.add(casaHash(ra));
  if (rol && rol.geradoEm && rol.geradoEm < hoje)
    for (const h of ativos) if (!temRem.has(h) && !vistas[h]) vistas[h] = casaBr(rol.geradoEm);
  temRem.forEach(h => { ativos.add(h); delete vistas[h]; });

  // Base de 2026: RA → unidade de 2026, só de quem estava matriculado.
  const A = casaAba(a2026, ['RA', 'SITUACAO 2026']);
  const mat2026 = A ? new Map() : null;
  const terceira2026 = new Set();
  if (A) for (const r of A.linhas) {
    const st = String(A.c(r, 'SITUACAO 2026') || '');
    if (!/^(Matriculado|Pré-Matriculado|Reserva de vaga - (Matriculado|Pré-Mat))$/.test(st)) continue;
    if (String(A.c(r, 'SERIE 2026') || '').trim() === '3S') terceira2026.add(String(A.c(r, 'RA') || '').trim().toUpperCase());
    mat2026.set(String(A.c(r, 'RA') || '').trim().toUpperCase(), casaUnidade(A.c(r, 'UNIDADE 2026')));
  }

  // Financeiro: contratos de MATRÍCULA do aluno — 1ª cota paga e bolsas.
  const F = casaAba(fin, ['RA', 'TIPO MATRICULA', 'CODCONTRATO', 'SERVICO', 'VALOR_BAIXADO']);
  const finRA = new Map();
  if (F) for (const r of F.linhas) {
    const ra = F.c(r, 'RA'); if (!ra || F.c(r, 'TIPO MATRICULA') !== 'MATRÍCULA') continue;
    if (/CANCEL/i.test(String(F.c(r, 'SITUACAO_CONTRATO') || ''))) continue;
    if (String(F.c(r, 'CODCURSO') || '') === 'CCT') continue;
    const o = finRA.get(ra) || finRA.set(ra, { pago: 0, refs: new Set(), bolsas: new Set(), contratos: new Set() }).get(ra);
    o.contratos.add(F.c(r, 'CODCONTRATO'));
    const b = F.c(r, 'BOLSAS_CADASTRADAS');
    if (b) String(b).replace(/[\[\]]/g, '').split(/,(?=\s*\d)/).forEach(x => x.trim() && o.bolsas.add(x.trim()));
    const ref = F.c(r, 'REF_FINANCEIRO');
    if (/1ª Cota|Reserva/i.test(String(F.c(r, 'SERVICO') || '')) && F.c(r, 'VALOR_ORIGINAL') && !o.refs.has(ref)) {
      o.refs.add(ref); o.pago += +F.c(r, 'VALOR_BAIXADO') || 0;
    }
  }

  // Marketplace: o aluno tem pedido do bolsão? (nome do aluno no Formulário 1)
  const M = casaAba(mkt, ['Formulário 1', 'Status da Venda']);
  const mktNome = new Map();
  if (M) for (const r of M.linhas) { const n = casaSemAcento(M.c(r, 'Formulário 1')); if (!n) continue;
    const st = String(M.c(r, 'Status da Venda') || '');
    const ant = mktNome.get(n); if (!ant || st === 'Pago') mktNome.set(n, st); }

  const itens = [];
  for (const [ra, rs] of porRA) {
    // RA de 2027 não estudou em 2026 — salvo quando a base de 2026 diz que sim.
    if (ra >= 'MT27' && !(mat2026 && mat2026.has(ra.toUpperCase()))) continue;
    const formado = terceira2026.has(ra.toUpperCase()) &&
      !rs.some(r => T.c(r, 'TIPO MATRICULA') === 'REMATRÍCULA' && casaEfetiva(T.c(r, 'SITUACAO MATRICULA')));
    const mats = rs.filter(r => T.c(r, 'TIPO MATRICULA') === 'MATRÍCULA' && casaEfetiva(T.c(r, 'SITUACAO MATRICULA'))
      && String(T.c(r, 'CURSO') || '').trim() !== 'CCT' && !/semi-?integral/i.test(String(T.c(r, 'GRADE') || ''))
      && !(formado && /^(PV|PM)$/.test(String(T.c(r, 'CURSO') || '').trim())));
    if (!mats.length) continue;
    const hr = casaHash(ra), ra26 = ra.slice(0, 4) === 'MT26';
    const rem = rs.filter(r => T.c(r, 'TIPO MATRICULA') === 'REMATRÍCULA');
    const remSt = [...new Set(rem.map(r => T.c(r, 'SITUACAO MATRICULA')))];
    const uni26 = mat2026 ? mat2026.get(ra.toUpperCase()) : null;
    // Rematrícula efetivada torna a matrícula duplicata, seja quem for o aluno.
    const ativo = mat2026 ? (!!uni26 || remSt.some(casaEfetiva)) : ativos.has(hr);
    if (!ativo && (mat2026 || !ra26)) continue;   // ex-aluno que voltou: é captação de verdade
    const u = casaUnidade(T.c(mats[0], 'NOMEFANTASIA') || T.c(mats[0], 'NOME'));
    // O Américas fica de fora desta conferência, a pedido da usuária (04/12/2026):
    // lá o aluno da casa lançado como matrícula conta na captação.
    // A Tijuca saiu do painel em 05/12/2026.
    if (u === 'AM' || u === 'TJ') continue;
    const m = mats.find(r => T.c(r, 'SITUACAO MATRICULA') === 'Matriculado') || mats[0];
    let classe, motivo;
    if (remSt.some(casaEfetiva)) {
      classe = 'rematriculado';
      motivo = 'Rematrícula ' + remSt.filter(casaEfetiva).join('/') + ' no Totvs. A MATRÍCULA é duplicata e deve ser cancelada';
    } else if (rem.length) {
      classe = 'migrado';
      motivo = 'Rematrícula ficou ' + remSt.join('/') + '. A MATRÍCULA nova é que carrega o aluno';
    } else if (mat2026) {
      classe = 'migrado';
      motivo = 'Matriculado em 2026' + (uni26 && uni26 !== u ? ' (' + uni26 + ')' : '') +
        ', sem linha de rematrícula' + (vistas[hr] ? ' (vista até ' + vistas[hr] + ')' : '') + '. Aberta uma MATRÍCULA nova';
    } else if (ativo) {
      classe = 'migrado';
      motivo = 'Rematrícula apagada do Totvs' + (vistas[hr] ? ': vista até ' + vistas[hr] : '') + '. Aberta uma MATRÍCULA nova';
    } else {
      classe = 'ra2026';
      motivo = 'RA de 2026 sem linha de rematrícula em nenhum export desde 29/08. Confirmar se estudou em 2026';
    }
    const f = finRA.get(ra);
    const nome = String(T.c(m, 'NOME ALUNO')).trim();
    itens.push({
      u, ra, nome, uni2026: uni26 || null,
      curso: T.c(m, 'CURSO'), serie: T.c(m, 'SÉRIE'), grade: T.c(m, 'GRADE') || null,
      sit: T.c(m, 'SITUACAO MATRICULA'), quem: T.c(m, 'USUARIO CRIACAO') || null,
      dtMat: casaSerial(T.c(m, 'DATA MATRICULA')),
      rem: remSt.length ? remSt.join('/') : (ativo ? 'apagada' : 'nunca teve'),
      classe, motivo,
      cotaPaga: f ? Math.round(f.pago * 100) / 100 : null,
      bolsas: f ? [...f.bolsas].slice(0, 3) : [],
      mkt: mktNome.has(casaSemAcento(nome)) ? mktNome.get(casaSemAcento(nome)) || 'sim' : null
    });
  }
  const ordemClasse = { rematriculado: 0, migrado: 1, ra2026: 2 };
  itens.sort((a, b) => a.u.localeCompare(b.u) || ordemClasse[a.classe] - ordemClasse[b.classe] ||
    a.nome.localeCompare(b.nome, 'pt'));
  const porUni = {};
  itens.forEach(i => { const p = porUni[i.u] = porUni[i.u] || { n: 0, rematriculado: 0, migrado: 0, ra2026: 0 };
    p.n++; p[i.classe]++; });

  return {
    casa: { geradoEm: hoje, nAtivos: mat2026 ? mat2026.size : ativos.size, com2026: !!mat2026, itens, porUni },
    rol: { geradoEm: (rol && rol.geradoEm > hoje) ? rol.geradoEm : hoje, v: 2, h: casaEmpacotar(ativos), vistas }
  };
}

if (typeof module !== 'undefined' && module.exports)
  module.exports = { casaIrregular, casaEmpacotar, casaDesempacotar, casaHash };
