// Exporta do Totvs (WebService) as duas bases que alimentam o painel, no mesmo
// formato do export manual do RM:
//
//   Ficha cadastral.XLSX   = consulta 2.00.12.2 "DADOS ALUNOS E RESPONSÁVEIS - TODAS AS FILIAIS"
//   Ficha financeira.XLSX  = consulta 2.00.16   "MATRICULA GERAL - FICHA FINANCEIRA" (coligada 8)
//
// E duas bases de apoio, que não travam a rotina se falharem (o painel segue sem elas):
//
//   Alunos 2026.XLSX               = 2.00.12.2 do ano anterior, só RA, unidade e situação.
//                                    Diz quem é aluno da casa: matriculado em 2026.
//   Contratos sem assinatura.XLSX  = 2.00.81 "Contratos sem assinatura", filial por filial.
//                                    Contrato de 2027 sem data de assinatura ou com assinado = N.
//
//   node motor/exportar-totvs.js [--ano 2027] [--pasta "C:\...\05 de dezembro"]
//
// Sem --pasta, grava em painel-matriculas\relatorios\<DD de mês de hoje>, criando a pasta.
// Credenciais: variáveis de usuário do Windows TOTVS_WS_PRD_BASE_URL / _USER / _PASSWORD
// (as mesmas do conector do Claude). Só leitura: nada é alterado no Totvs.
//
// As colunas saem na ordem do export do RM, porque o motor do painel lê pela posição.
// O WebService omite campos vazios; aqui eles voltam como célula vazia.

const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');
const { pasta } = require('./escrever-xlsx.js');

const COLS_CAD = ['NOME','NOMEFANTASIA','ESTADO','PERIODO LETIVO','CURSO','SÉRIE','TURMA','GRADE','TURNO',
  'SITUACAO MATRICULA','TIPO MATRICULA','DATA MATRICULA','RA','NOME ALUNO','DATA CRIACAO','DATA NASCIMENTO',
  'EMAIL','EMAIL INSTITUCIONAL','RG ALUNO','CPF ALUNO','NATURALIDADE ALUNO','ESTADO NATAL','CERTIDAO',
  'USUARIO ALUNO','TEL ALUNO','TEL 2 ALUNO','SEXO ALUNO','USUARIO ALTERAÇÃO ALUNO','DATA ALTERAÇÃO ALUNO',
  'CODFILIAL','RESPONSAVEL FINANCEIRO','EMAIL RESP FIN','TEL RESP FIN','TEL RESP FIN 2','CELULAR RESP FIN',
  'NASCIMENTO FINANCEIRO','RG RESP FIN','CPF RESP FIN','USUARIO RESP FIN','USUARIO ALTERAÇÃO CADASTRO FINANCEIRO',
  'DATA ALTERAÇÃO CADASTRO FINANCEIRO','NOME RESP. ACAD','EMAIL RESP ACAD','TEL 1 RESP. ACAD','TEL 2 RESP. ACAD',
  'TELEFONE 2 RESP. ACAD','USUARIO RESP ACAD','NATURALIDADE RESP ACA','DT NASCIMENTO ACADMICO',
  'USUARIO ALTERAÇÃO CADASTRO ACADEMICO','DATA ALTERAÇÃO CADASTRO ACADEMICO','NOME PAI','EMAIL PAI','TEL 1 PAI',
  'TEL 2 PAI','NATURALIDADE PAI','DT NASCIMENTO PAI','USUARIO PAI','NOME MAE','EMAIL MAE','TEL 1 MAE','TEL 2 MAE',
  'NATURALIDADE MAE','DT NASCIMENTO MAE','USUARIO MAE','NOME PAI1','EMAIL PAI 2','TEL 1 PAI 2','TEL 2 PAI 2',
  'NATURALIDADE PAI 2','DT NASCIMENTO PAI 2','USUARIO PAI 2','NOME MAE 2','EMAIL MAE 2','TEL 1 MAE 2','TEL 2 MAE 2',
  'NATURALIDADE MAE 2','DT NASCIMENTO MAE 2','USUARIO MAE 2','Column1','RUA','NUMERO','COMPLEMENTO','BAIRRO',
  'ESTADO1','CEP','Column2','RUA1','NUMERO1','COMPLEMENTO1','BAIRRO1','ESTADO2','CEP1','USUARIO CRIACAO',
  'INSTITUIÇÃO ORIGEM','TEM FOTO?','ULT ALTERACAO DE MATRICULA','CONVENIO','IDHUBSPOT'];

const COLS_FIN = ['CODCOLIGADA','CODFILIAL','FILIAL','RA','ALUNO','TEL 1 ALUNO','TEL 2 ALUNO','NOME RESP FIN',
  'CPF RESP FIN','TELEFONE RESP FIN','CELULAR RESP FIN','TEL COMERCIAL RESP FIN','PER_LETIVO',
  'USUARIO RESP. MATRICULA','CODCURSO','CURSO','SERIE','DESCRICAO','TURNO','TIPO MATRICULA','DATA MATRICULA',
  'STATUS_PERIODO_LETIVO','DATAALTERACAO','TURMA','CODCONTRATO','DESCRICAO1','SITUACAO_CONTRATO',
  'QTD_PARC_CONTRATO','PARCELA','COTA','MES_COMP','ANO_COMP','VALOR_PARCELA','VENC_PARCELA','SERVICO',
  'REF_FINANCEIRO','TEMPLATE ACORDO','REF_ACORDO','TIPO_ACORDO','STATUS_LANCAMENTO_FINANCEIRO','DATA_EMISSAO',
  'VENC_FINANCEIRO','VALOR_ORIGINAL','BOLSA/DEDUÇÕES','VALOR_BAIXADO','DATA_BAIXA','STATUS_REMESSA_BOLETO',
  'STATUS_BOLETO','BOLSAS_CADASTRADAS'];

const MESES = ['janeiro','fevereiro','março','abril','maio','junho','julho','agosto','setembro','outubro',
  'novembro','dezembro'];

/* ---------------- configuração ---------------- */
function lerVariavel(nome) {
  if (process.env[nome]) return process.env[nome].trim();
  try {   // tarefa agendada pode nascer sem as variáveis de usuário: lê do registro
    const out = execFileSync('reg', ['query', 'HKCU\\Environment', '/v', nome],
      { encoding: 'utf8', windowsHide: true, stdio: ['ignore', 'pipe', 'ignore'] });
    const m = out.match(/REG_(?:EXPAND_)?SZ\s{2,}(.*)$/m);
    return m ? m[1].trim() : '';
  } catch { return ''; }
}

const argv = process.argv.slice(2);
const flag = (k, padrao) => { const i = argv.indexOf('--' + k); return i >= 0 ? argv[i + 1] : padrao; };
const ANO = flag('ano', '2027');
const hoje = new Date();
const nomeDia = String(hoje.getDate()).padStart(2, '0') + ' de ' + MESES[hoje.getMonth()];
const DESTINO = flag('pasta', path.join(require('./pastas.js').RELATORIOS, nomeDia));

const BASE = lerVariavel('TOTVS_WS_PRD_BASE_URL') || 'https://raizeducacao160286.rm.cloudtotvs.com.br:8051';
const USUARIO = lerVariavel('TOTVS_WS_PRD_USER');
const SENHA = lerVariavel('TOTVS_WS_PRD_PASSWORD');

/* ---------------- WebService ---------------- */
const esc = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const desescapar = s => s
  .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'")
  .replace(/&#x([0-9A-Fa-f]+);/g, (m, h) => String.fromCodePoint(parseInt(h, 16)))
  .replace(/&#(\d+);/g, (m, d) => String.fromCodePoint(+d))
  .replace(/&amp;/g, '&');
const nomeCampo = n => n.replace(/_x([0-9A-Fa-f]{4})_/g, (m, h) => String.fromCharCode(parseInt(h, 16)));

async function consultar(codSentenca, parametros, contexto = 'CODCOLIGADA=8;CODSISTEMA=S') {
  const op = 'RealizarConsultaSQLContexto';
  const corpo = '<?xml version="1.0" encoding="utf-8"?>' +
    '<soapenv:Envelope xmlns:soapenv="http://schemas.xmlsoap.org/soap/envelope/" xmlns:tot="http://www.totvs.com/">' +
    '<soapenv:Body><tot:' + op + '>' +
    '<tot:codSentenca>' + esc(codSentenca) + '</tot:codSentenca><tot:codColigada>0</tot:codColigada>' +
    '<tot:codSistema>S</tot:codSistema><tot:parameters>' + esc(parametros) + '</tot:parameters>' +
    '<tot:contexto>' + esc(contexto) + '</tot:contexto>' +
    '</tot:' + op + '></soapenv:Body></soapenv:Envelope>';
  const resp = await fetch(BASE.replace(/\/+$/, '') + '/wsConsultaSQL/IwsConsultaSQL', {
    method: 'POST',
    headers: { 'Content-Type': 'text/xml; charset=utf-8', SOAPAction: 'http://www.totvs.com/IwsConsultaSQL/' + op,
      Authorization: 'Basic ' + Buffer.from(USUARIO + ':' + SENHA).toString('base64') },
    body: corpo, signal: AbortSignal.timeout(15 * 60 * 1000) });
  const xml = await resp.text();
  const falha = xml.match(/<faultstring[^>]*>([\s\S]*?)<\/faultstring>/);
  if (falha) throw new Error('Totvs recusou a consulta ' + codSentenca + ': ' + desescapar(falha[1]).slice(0, 300));
  if (!resp.ok) throw new Error('Totvs respondeu HTTP ' + resp.status + ' na consulta ' + codSentenca);
  const ini = xml.indexOf('<' + op + 'Result>'), fim = xml.lastIndexOf('</' + op + 'Result>');
  if (ini < 0 || fim < 0) throw new Error('Resposta sem resultado na consulta ' + codSentenca);
  const dados = desescapar(xml.slice(ini + op.length + 8, fim));
  return dados.split('<Resultado>').slice(1).map(bloco => {
    const reg = {};
    for (const m of bloco.matchAll(/<([^\/>\s]+)>([\s\S]*?)<\/\1>/g)) reg[nomeCampo(m[1])] = desescapar(m[2]);
    return reg;
  });
}

/* ---------------- planilha no formato do RM ---------------- */
// O RM grava datas como data (dd/mm/aaaa, com a hora no valor), números como número
// e o resto como texto. Números com zero à esquerda ficam texto para não perder o zero.
const RE_DATA = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2}):(\d{2})(?:\.(\d+))?/;
function celula(v) {
  if (v == null || v === '') return { v: null };
  // Data que a consulta já devolve como texto "dd/mm/aaaa" (vencimento, baixa da ficha
  // financeira) fica texto, como no RM: o motor reconhece a baixa por esse formato.
  // Convertê-la em data do Excel (07/12/2026) fez toda 1ª cota parecer não paga.
  const d = RE_DATA.exec(v);
  if (d) {
    const ms = Date.UTC(+d[1], +d[2] - 1, +d[3], +d[4], +d[5], +d[6], d[7] ? +(d[7] + '00').slice(0, 3) : 0);
    let serial = (ms - Date.UTC(1899, 11, 30)) / 86400000;
    // Como o RM: data anterior a 1900 (cadastro errado) vira 0, e antes de 01/03/1900
    // desconta o 29/02/1900 que o Excel considera existir.
    if (serial < 1) serial = 0; else if (serial < 61) serial -= 1;
    return { v: serial, t: 'n', s: 3 };
  }
  if (/^-?\d+(\.\d+)?$/.test(v) && !/^-?0\d/.test(v) && v.replace(/\D/g, '').length <= 15) return { v: +v, t: 'n' };
  return { v, t: 's' };
}

function gravar(arquivo, colunas, registros) {
  const linhas = [{ cells: colunas.map(c => ({ v: c, t: 's' })) }];
  for (const r of registros) linhas.push({ cells: colunas.map(c => celula(r[c])) });
  const tmp = arquivo + '.tmp';
  fs.writeFileSync(tmp, pasta([{ nome: 'Sheet', linhas }]));
  fs.renameSync(tmp, arquivo);   // só substitui quando o arquivo novo está completo
}

/* ---------------- execução ---------------- */
const ANO_ANTERIOR = String(+ANO - 1);
// Filiais da coligada 8. A 2.00.81 só responde dentro do contexto de uma filial.
const FILIAIS = [1, 2, 3, 4, 5, 6, 8, 9, 10, 11, 14];
const COLS_2026 = ['RA', 'NOME ALUNO', 'UNIDADE ' + ANO_ANTERIOR, 'SERIE ' + ANO_ANTERIOR,
  'SITUACAO ' + ANO_ANTERIOR, 'TIPO ' + ANO_ANTERIOR];
const COLS_ASSIN = ['FILIAL', 'RA', 'ALUNO', 'NUMCONTRATO', 'DATA MATRICULA', 'SITUACAO', 'ANO LETIVO'];

const BASES = [
  { arquivo: 'Ficha cadastral.XLSX', sentenca: '2.00.12.2', colunas: COLS_CAD,
    parametros: () => '$CODUSUARIO=' + USUARIO + ';ANOLETIVO=' + ANO },
  { arquivo: 'Ficha financeira.XLSX', sentenca: '2.00.16', colunas: COLS_FIN,
    parametros: () => '$CODCOLIGADA=8;ANOLETIVO=' + ANO },
  // Cabeçalho próprio (não "SITUACAO MATRICULA") para o painel não confundir com a ficha de 2027.
  { arquivo: 'Alunos ' + ANO_ANTERIOR + '.XLSX', colunas: COLS_2026, opcional: true,
    buscar: async () => (await consultar('2.00.12.2', '$CODUSUARIO=' + USUARIO + ';ANOLETIVO=' + ANO_ANTERIOR))
      .map(r => ({ 'RA': r['RA'], 'NOME ALUNO': r['NOME ALUNO'], ['UNIDADE ' + ANO_ANTERIOR]: r['NOMEFANTASIA'],
        ['SERIE ' + ANO_ANTERIOR]: r['SÉRIE'], ['SITUACAO ' + ANO_ANTERIOR]: r['SITUACAO MATRICULA'],
        ['TIPO ' + ANO_ANTERIOR]: r['TIPO MATRICULA'] })) },
  { arquivo: 'Contratos sem assinatura.XLSX', colunas: COLS_ASSIN, opcional: true, minimo: 1,
    buscar: async () => {
      const todos = [];
      for (const f of FILIAIS) {
        const regs = await consultar('2.00.81', 'PLN_Sheet1$B1=' + ANO + ';$codcoligada=8;$codfilial=' + f,
          'CODCOLIGADA=8;CODFILIAL=' + f + ';CODSISTEMA=S');
        // A coluna "TipoMatricula" da consulta traz, na verdade, a situação da matrícula.
        for (const r of regs) todos.push({ 'FILIAL': r.Filial, 'RA': r.RA, 'ALUNO': r.Aluno,
          'NUMCONTRATO': r.NumContrato, 'DATA MATRICULA': r.DtMatricula, 'SITUACAO': r.TipoMatricula,
          'ANO LETIVO': r.AnoLetivo });
      }
      return todos;
    } },
];

(async () => {
  if (!USUARIO || !SENHA) throw new Error('Faltam as variáveis TOTVS_WS_PRD_USER / TOTVS_WS_PRD_PASSWORD.');
  if (!/raizeducacao160286/.test(BASE)) throw new Error('Endereço do Totvs não é o de produção (160286): ' + BASE);
  fs.mkdirSync(DESTINO, { recursive: true });
  console.log(new Date().toLocaleString('pt-BR'), '| ano letivo', ANO, '| pasta', DESTINO);
  let falhas = 0;
  // --so "Alunos" exporta só as bases cujo arquivo contém o texto (para testes e reposição).
  const so = flag('so', '');
  for (const b of BASES.filter(x => !so || x.arquivo.toLowerCase().includes(so.toLowerCase()))) {
    const t0 = Date.now();
    let regs;
    try {
      regs = b.buscar ? await b.buscar() : await consultar(b.sentenca, b.parametros());
      if (regs.length < (b.minimo || 100)) throw new Error(b.arquivo + ': só ' + regs.length + ' linhas; algo está errado, nada foi gravado.');
    } catch (e) {
      if (!b.opcional) throw e;
      // Base de apoio: registra e segue. O painel usa a da véspera, se houver.
      console.log('   aviso:', b.arquivo, 'não saiu:', e.message); falhas++; continue;
    }
    const desconhecidas = new Set();
    regs.forEach(r => Object.keys(r).forEach(k => { if (!b.colunas.includes(k)) desconhecidas.add(k); }));
    if (desconhecidas.size) console.log('   aviso: colunas novas no Totvs, fora do arquivo:', [...desconhecidas].join(', '));
    gravar(path.join(DESTINO, b.arquivo), b.colunas, regs);
    console.log('  ', b.arquivo, '|', regs.length, 'linhas |', Math.round((Date.now() - t0) / 1000), 's');
  }
  if (falhas) console.log('   ' + falhas + ' base(s) de apoio ficaram de fora hoje.');
})().catch(e => { console.error('ERRO:', e.message); process.exit(1); });
