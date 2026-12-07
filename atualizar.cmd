@echo off
setlocal enabledelayedexpansion
chcp 65001 >nul
rem  Atualiza o painel do dia e guarda o codigo no GitHub.
rem
rem    atualizar.cmd "22 de setembro"
rem
rem  Sem argumento, usa a pasta mais recente de "relatorios".
rem  Os tres relatorios sao reconhecidos pelo conteudo, nao pelo nome:
rem  cadastro (99 colunas), ficha financeira (49 colunas, CODCOLIGADA em A1)
rem  e o itens_da_venda da Layers. O relatorio de bolsas, se estiver na pasta,
rem  e reconhecido e ignorado.

cd /d "%~dp0"
set "BASE=%~dp0relatorios"

if "%~1"=="" (
  rem  A mais recente e a que tem a Ficha cadastral mais nova (nao a data da pasta).
  for /f "delims=" %%d in ('node motor\pasta-do-dia.js') do (
    set "PASTA=%BASE%\%%d"
    goto :achou
  )
  echo Nao encontrei nenhuma pasta em "%BASE%".
  exit /b 1
) else (
  set "PASTA=%BASE%\%~1"
)
:achou

if not exist "%PASTA%" (
  echo Pasta nao encontrada: %PASTA%
  exit /b 1
)

echo.
echo === Relatorios de: %PASTA%
echo.

rem  Passa todos os .xlsx da pasta; o motor escolhe o que serve.
set "ARQS="
for %%f in ("%PASTA%\*.xlsx" "%PASTA%\*.XLSX") do set "ARQS=!ARQS! "%%f""

echo === Conferindo as listas das unidades no Totvs
rem  A base inteira do Intellectus e os bolsistas sociais sao procurados no
rem  Totvs todo dia. O que a unidade marcou na planilha nao decide nada aqui:
rem  so o Totvs diz quem esta matriculado. Lista que nao veio mantem a ultima.
rem  Roda antes do painel: os bolsistas achados entram na conta da 1a cota no mesmo dia.
node motor\efetivadas.js
if errorlevel 1 echo    nao consegui refazer as listas; o painel segue com a ultima

node motor\montar-painel.js !ARQS!
if errorlevel 1 (
  echo.
  echo Falhou ao montar o painel. Nada foi publicado.
  exit /b 1
)

echo === Curva do dia a dia
rem  So os dias que faltam: o passado ja esta calculado em dados\historico.json.
node motor\historico.js
if errorlevel 1 echo    nao consegui atualizar a curva; o painel segue com a anterior

echo.
node painel\montar-app.js dados\painel.json
if errorlevel 1 (
  echo.
  echo Falhou ao montar a pagina. Nada foi publicado.
  exit /b 1
)

echo.
echo === Guardando o codigo no GitHub
git add -A
git diff --cached --quiet && (
  echo    codigo sem alteracao desde o ultimo envio
) || (
  for /f "tokens=1-3 delims=/ " %%a in ("%date%") do set "HOJE=%%a/%%b/%%c"
  git commit -q -m "Painel de !HOJE!" -m "Relatorios de %~1"
  git push -q origin main && echo    enviado || echo    nao consegui enviar; o commit ficou local
)

echo.
echo === Pronto
echo    painel-app.html montado. Falta publicar no link:
echo    abra o painel no claude.ai, clique em Importar relatorios,
echo    solte os tres arquivos da pasta e publique.
echo.
pause
