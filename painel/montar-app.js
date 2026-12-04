/* Monta o painel publicável: layout + motor no navegador + tela de importação.
 *
 *   node painel/montar-app.js [dados/painel.json]
 *
 * Gera dois arquivos:
 *   painel-app.html      fragmento, é o que vai para o Artifact na 1ª publicação
 *   painel-app.doc.html  documento completo, só para conferir no navegador
 *
 * A página carrega dentro de si o próprio molde (em base64, no script #fonte).
 * Quando alguém importa relatórios novos, ela reescreve esse molde com os dados
 * novos e publica — e a versão publicada continua sabendo se republicar. */

const fs = require('fs');
const path = require('path');

const AQUI = __dirname;
const RAIZ = path.join(AQUI, '..');
const ler = p => fs.readFileSync(p, 'utf8');

const dados = process.argv[2] || path.join(RAIZ, 'dados', 'painel.json');
const json = ler(dados).replace(/<\//g, '<\\u002f');

// Quem veio de lista de fora (Intellectus, bolsa social). Vai no molde, não nos
// dados: a importação diária troca os dados e não pode apagar essa marcação.
const pBases = path.join(RAIZ, 'dados', 'bases-a-parte.json');
const bases = fs.existsSync(pBases) ? ler(pBases).replace(/<\//g, '<\\u002f') : 'null';

// Os nomes das duas listas moram na página. Elas são fixas — o que muda de um
// dia para o outro é o Totvs — então a importação traz só os relatórios e o
// cruzamento é refeito aqui dentro, sem ninguém precisar anexar nada.
const pListas = path.join(RAIZ, 'dados', 'listas-unidades.json');
const listas = fs.existsSync(pListas) ? ler(pListas).replace(/<\//g, '<\\u002f') : 'null';

// O rol de quem estava ativo em 2026 (motor/casa-rol.js). Mora no molde pelo
// mesmo motivo das listas: cada importação só o faz crescer.
const pRol = path.join(RAIZ, 'dados', 'casa-ativos.json');
const casaRol = fs.existsSync(pRol) ? ler(pRol).replace(/<\//g, '<\\u002f') : 'null';

// A curva dia a dia. Também mora no molde: cada publicação acrescenta o ponto
// do dia, e quem reconstrói o passado é o motor/historico.js, uma vez.
const pSerie = path.join(RAIZ, 'dados', 'historico.json');
// A série cresce por dois caminhos: aqui, das pastas de relatórios, e na própria
// página a cada publicação. Um dia importado pela página e sem pasta aqui só
// existe lá — remontar sem ler a página de volta o apagaria.
const serieLocal = fs.existsSync(pSerie) ? JSON.parse(ler(pSerie)) : null;
const serieAnterior = (() => {
  const p = path.join(RAIZ, 'painel-app.doc.html');
  if(!fs.existsSync(p)) return null;
  const s = fs.readFileSync(p, 'utf8');
  const abre = '<script id="serie-dias" type="application/json">';
  const i = s.indexOf(abre);
  if(i < 0) return null;
  try { return JSON.parse(s.slice(i + abre.length, s.indexOf('</script>', i))); } catch(e) { return null; }
})();
const serieJunta = (() => {
  if(!serieLocal && !serieAnterior) return null;
  const por = new Map();
  ((serieAnterior && serieAnterior.dias) || []).forEach(d => por.set(d.d, d));
  // O recalculado das pastas vale mais que o guardado: ele vem do cruzamento
  // completo, com os relatórios que a pasta tem hoje.
  ((serieLocal && serieLocal.dias) || []).forEach(d => por.set(d.d, d));
  return { geradoEm: (serieLocal || serieAnterior).geradoEm,
    dias: [...por.values()].sort((a, b) => a.d.localeCompare(b.d)) };
})();
const serie = serieJunta ? JSON.stringify(serieJunta).replace(/<\//g, '<\\u002f') : 'null';
const soDaPagina = serieJunta && serieLocal
  ? serieJunta.dias.length - serieLocal.dias.length : 0;

// Reempacota o motor sempre. Já aconteceu de eu mexer no cruzar.js e publicar
// a página com o motor antigo dentro: os dados vinham do motor novo e a
// importação da própria página, do velho.
require('child_process').execFileSync(process.execPath,
  [path.join(RAIZ, 'motor', 'empacotar-web.js')], { stdio: 'inherit' });

const layout = ler(path.join(AQUI, 'layout-artifact.tpl.html'));
const motor = ler(path.join(AQUI, 'motor-web.js'));
const importador = ler(path.join(AQUI, 'importar.html'));

/* ---- fragmento: layout + motor + importador + molde ---- */
// O importador precisa de D (do script do layout) e de MotorPainel: entra por
// último. O molde fica num script text/plain, que o navegador não interpreta.
const fragmento = layout.trimEnd() + '\n\n' +
  '<script>\n' + motor + '</script>\n\n' +
  importador.trimEnd() + '\n\n' +
  '<script id="fonte" type="text/plain">__TPL__</script>\n';

/* ---- documento completo, o formato que artifact.publish() exige ---- */
const documento =
`<!doctype html>
<html lang="pt-BR">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>Painel de Matrículas 2027</title>
<style>:root{color-scheme:light dark}body{margin:0;font:14px system-ui,-apple-system,"Segoe UI",sans-serif}
img{max-width:100%}[hidden]{display:none!important}</style>
</head>
<body>
${fragmento}</body>
</html>
`;

// Substituição literal: o replacement vai por função para que $& e $' dentro
// do JSON não sejam interpretados como referência de captura.
const põe = (s, marca, valor) => s.replace(marca, () => valor);
const b64 = s => Buffer.from(s, 'utf8').toString('base64');

// As bases entram antes do base64: o molde guardado já as carrega.
const fragComBases = põe(põe(põe(põe(fragmento, '__BASES__', bases), '__LISTAS__', listas), '__SERIE__', serie), '__CASAROL__', casaRol);
const docComBases = põe(põe(põe(põe(documento, '__BASES__', bases), '__LISTAS__', listas), '__SERIE__', serie), '__CASAROL__', casaRol);
const moldeB64 = b64(docComBases);
const saidaFrag = põe(põe(fragComBases, '__DATA__', json), '__TPL__', moldeB64);
const saidaDoc = põe(põe(docComBases, '__DATA__', json), '__TPL__', moldeB64);

const a = path.join(RAIZ, 'painel-app.html');
const b = path.join(RAIZ, 'painel-app.doc.html');
fs.writeFileSync(a, saidaFrag);
fs.writeFileSync(b, saidaDoc);

const kb = s => Math.round(s.length / 1024) + ' KB';
console.log('dados   ', path.basename(dados), kb(json));
console.log('bases   ', bases === 'null' ? '(nenhuma)' : kb(bases));
console.log('listas  ', listas === 'null' ? '(nenhuma)' : kb(listas));
console.log('curva   ', serie === 'null' ? '(nenhuma)'
  : serieJunta.dias.length + ' dias, ' + kb(serie) +
    (soDaPagina > 0 ? ' (' + soDaPagina + ' vindos da página publicada)' : ''));
console.log('motor   ', kb(motor));
console.log('molde   ', kb(documento), '-> base64', kb(moldeB64));
console.log('->', a, kb(saidaFrag));
console.log('->', b, kb(saidaDoc));
if (saidaDoc.length > 15.5 * 1024 * 1024) console.log('ATENÇÃO: perto do limite de 16 MB do Artifact');
