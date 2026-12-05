@echo off
chcp 65001 >nul
rem  Exporta do Totvs a Ficha cadastral e a Ficha financeira para a pasta do dia
rem  em relatorios (ex.: "05 de dezembro"). Roda todo dia às 10h pelo
rem  Agendador de Tarefas ("Painel Matriculas - Exportar Totvs").
rem
rem  O registro de cada execução fica em logs\exportacao.log.
rem  Depois, com o arquivo da Layers na pasta, rode atualizar.cmd como sempre.

cd /d "%~dp0"
if not exist logs mkdir logs
echo.>> logs\exportacao.log
echo ===== %date% %time% >> logs\exportacao.log
node motor\exportar-totvs.js >> logs\exportacao.log 2>&1
if errorlevel 1 (
  echo Falhou. Veja logs\exportacao.log
  exit /b 1
)
echo Pronto. Arquivos em relatorios, na pasta do dia.
