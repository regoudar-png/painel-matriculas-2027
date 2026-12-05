// Imprime o nome da pasta de relatórios mais recente: a que tem a Ficha cadastral
// mais nova (mesma regra de efetivadas.js e historico.js). Usado pelo atualizar.cmd.
// A data da pasta não serve: muda quando alguém mexe nela ou a move de lugar.
const fs = require('fs');
const path = require('path');
const { RELATORIOS } = require('./pastas.js');

let melhor = null, quando = 0;
for (const d of fs.readdirSync(RELATORIOS, { withFileTypes: true })) {
  if (!d.isDirectory()) continue;
  let st; try { st = fs.statSync(path.join(RELATORIOS, d.name, 'Ficha cadastral.XLSX')); } catch (e) { continue; }
  if (st.mtimeMs > quando) { quando = st.mtimeMs; melhor = d.name; }
}
if (!melhor) process.exit(1);
console.log(melhor);
