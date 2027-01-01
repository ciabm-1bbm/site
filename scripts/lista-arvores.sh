#!/usr/bin/env bash
# Usado por .github/workflows/lista-arvores.yml
set -u
FIM_S=$(date -d "$FIM" +%s); LIMITE=$(( $(date +%s) + ${DURACAO:-19800} ))
if [ -z "${PLANILHA_CSV:-}" ]; then echo "::warning::Falta o Secret PLANILHA_CSV. A lista fica na última cópia."; exit 0; fi
RAIZ=$PWD; S=$(mktemp -d); cd "$S"
git init -q -b ao-vivo-arvores; git config user.name lista-arvores; git config user.email actions@github.com
mkdir dados
# última cópia publicada: serve para saber se a planilha mudou
git -C "$RAIZ" fetch -q --depth 1 origin ao-vivo-arvores && git -C "$RAIZ" show FETCH_HEAD:dados/arvores_planilha.json > dados/arvores_planilha.json
while [ "$(date +%s)" -lt "$FIM_S" ] && [ "$(date +%s)" -lt "$LIMITE" ]; do
  if curl -fsSL -m 60 "$PLANILHA_CSV" -o "$S.csv" && node "$RAIZ/scripts/planilha-arvores.mjs" "$S.csv" "$S.json" dados/arvores_planilha.json \
     && [ "$(node -p "JSON.parse(require('fs').readFileSync('$S.json')).linhas.length")" -ge 10 ]; then
    cp "$S.json" dados/arvores_planilha.json; git add dados
    git commit -q --amend -m "Lista do CIOSP: $(TZ=America/Sao_Paulo date '+%d/%m %H:%M')" 2>/dev/null || git commit -q -m "Lista do CIOSP: $(TZ=America/Sao_Paulo date '+%d/%m %H:%M')"
    git -C "$RAIZ" fetch -q "$S" ao-vivo-arvores && git -C "$RAIZ" push -q -f origin FETCH_HEAD:refs/heads/ao-vivo-arvores || echo "::warning::Não consegui gravar"
    if [ "$(node -p "Object.keys(JSON.parse(require('fs').readFileSync('$S.json')).situacoes).join()")" = "Atendida" ]; then echo "Todas atendidas na planilha."; break; fi
  else echo "::warning::Planilha não lida. Fica a última cópia."; fi
  sleep "${INTERVALO:-600}"
done
