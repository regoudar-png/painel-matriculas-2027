// Onde ficam os arquivos do painel. Tudo é relativo à pasta do projeto
// (painel-matriculas), então ela pode mudar de lugar sem editar nenhum script.
//
//   relatorios/  uma pasta por dia ("05 de dezembro") com os exports do Totvs e da Layers
//   listas/      listas que as unidades mandam (Intellectus, bolsistas sociais)
//   planilhas/   planilhas geradas pelo motor (efetivadas, justificativas, planos de ação...)
//
// Os caminhos terminam em "/" porque vários scripts fazem B + 'nome do arquivo'.
const path = require('path');
const fs = require('fs');
const RAIZ = path.join(__dirname, '..').replace(/\\/g, '/');
const PASTAS = {
  RELATORIOS: RAIZ + '/relatorios/',
  LISTAS: RAIZ + '/listas/',
  PLANILHAS: RAIZ + '/planilhas/',
};
for (const p of Object.values(PASTAS)) fs.mkdirSync(p, { recursive: true });
module.exports = Object.assign({ RAIZ }, PASTAS);
