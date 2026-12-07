# Painel de Matrículas — motor e artefatos

Código que faz a conferência das matrículas (captação + renovação) cruzando três bases.
Salvo aqui em 26/08/2026, tirado da pasta temporária da sessão onde foi escrito.

## Rotina diária

1. Às 10h o Agendador de Tarefas roda `exportar-totvs.cmd` ("Painel Matriculas - Exportar Totvs"):
   a Ficha cadastral (consulta 2.00.12.2) e a Ficha financeira (2.00.16, coligada 8) saem do
   WebService do Totvs para `relatorios\<DD de mês>`. Registro em `logs\exportacao.log`.
   Junto saem duas bases de apoio (se falharem, o painel roda sem elas):
   `Alunos 2026.XLSX` (2.00.12.2 de 2026: aluno da casa = matriculado em 2026) e
   `Contratos sem assinatura.XLSX` (2.00.81, filial por filial). Para refazer só uma:
   `node motor\exportar-totvs.js --so contratos`.
   Desde 05/12/2026 a Tijuca está fora do painel (`FORA_DO_PAINEL` em `motor/cruzar.js`).
2. Exportar o `itens_da_venda` da Layers (Dashboard de Pagamentos > Vendas > Itens > "..." >
   Fazer download de resultados) para a mesma pasta do dia.
3. Rodar `atualizar.cmd` e publicar o painel no claude.ai.

## Pastas

Desde 05/12/2026 tudo do painel fica nesta pasta (antes os relatórios ficavam em
`Desktop\Matrículas 2027`). Os caminhos estão num só lugar: `motor/pastas.js`.

- `relatorios/` — uma pasta por dia ("05 de dezembro") com os exports do Totvs e da Layers
- `listas/` — listas que as unidades mandam (base do Intellectus, bolsistas sociais de Madureira)
- `planilhas/` — planilhas geradas pelo motor (efetivadas, justificativas, planos de ação...)
- `documentos/` — passo a passo do processo e versões antigas do painel em HTML
- `arquivo/` — bases avulsas antigas (agosto/setembro), guardadas só para consulta
- `logs/` — registro da exportação agendada

Nenhuma dessas pastas vai para o GitHub (`.gitignore`): todas têm dado de aluno.

- `motor/` — o código que faz o trabalho
  - `exportar-totvs.js` — exporta as duas bases do Totvs pelo WebService, no formato do RM
  - `pastas.js` — onde ficam relatórios, listas e planilhas
  - `pasta-do-dia.js` — acha a pasta de relatórios mais recente (a da Ficha cadastral mais nova)
  - `ler-xlsx.js` — leitor de .xlsx sem dependências (descompacta e lê o XML)
  - `escrever-xlsx.js` — escritor de .xlsx sem dependências (gera as planilhas de plano de ação)
  - `cruzar.js` — cruzamento das três bases, pareamento por nome e categorização
  - `gerar-planos.js` — gera uma planilha de plano de ação por unidade
- `painel/` — o painel web
  - `painel.tpl.html` — template; o marcador `__DATA__` é trocado pelo JSON
  - `painel-atual.html` — versão publicada em 26/08/2026, autônoma
- `dados/`
  - `snapshot-2026-08-24.json` — dados derivados do cruzamento daquela data

## As três fontes

1. **Marketplace (Layers)** — pedidos da 1ª cota. O usuário chama de Marketplace, não de gateway.
2. **Planilha das secretarias** (`TM BOLSÃO 1.xlsx`) — uma aba por unidade, coluna FLUXO.
3. **Relatório do Totvs** (`Base de matrículas.XLSX`) — captação e renovação.

## Limpeza obrigatória do Totvs

Sem isso qualquer contagem sai errada:

- Excluir linhas com `TIPO MATRICULA = REMATRÍCULA` **e** `SITUACAO = Pendente` para a
  conferência de **captação** — são alunos de 2026 apenas liberados, sem movimentação.
  Para a visão de **renovação**, essas linhas são justamente o universo elegível.
- Deduplicar por RA mantendo a situação mais avançada.
- Excluir cadastros de teste (nome contém "TESTE") — eram 91 em 24/08/2026, todos cancelados.

## Siglas das unidades

BG Bangu · CG Campo Grande · CX Duque de Caxias · MD Madureira · NI Nova Iguaçu ·
RM Rocha Miranda · RT Retiro dos Artistas · SJ São João de Meriti · TQ Taquara ·
TJ Tijuca · AM Américas

Duas pegadinhas: **Américas aparece no Totvs como "Colégio e Curso Matriz Educação - Recreio"**
e não tem aba na planilha das secretarias. São João de Meriti não vende pelo Marketplace.

## Situações do Totvs

Contam como matrícula efetivada: `Matriculado`, `Pré-Matriculado`,
`Reserva de vaga - Matriculado`, `Reserva de vaga - Pré-Mat`.

Semântica que sustenta os planos de ação:
- `Pré-Matriculado` e `Reserva de vaga - Pré-Mat` = contrato assinado
  (pagou → baixar a cota; não pagou → cobrar)
- `Pendente` e `Reserva de vaga - Pendente` = contrato ainda não assinado

## Turmas — pendência aberta

Um aluno aparece em várias linhas quando ainda está alocado em turmas candidatas da mesma
série: 3.033 dos 3.034 casos de linha repetida variam só a TURMA. A turma se resolve quando a
matrícula avança — 142 de 143 matrículas efetivadas têm turma única, contra 38% das
rematrículas pendentes.

Regra de contagem: o aluno conta **uma vez**, como elegível na série; a turma só é atribuída
quando ela for única.

O **nome** da turma (3ª série militar, vestibular, etc.) deveria vir na coluna `GRADE`, mas no
export de 24/08/2026 ela estava preenchida em apenas 2 de 10.227 linhas. É preciso um novo
export do Totvs com esse campo populado.

## Pendências do motor

- `cruzar.js` ainda depende de pastas fixas (`x1`, `x2`, `x4`) com os .xlsx já descompactados.
  Precisa aceitar caminhos de arquivo como argumento.
- A visão de renovação ainda não existe: hoje as rematrículas são descartadas.
