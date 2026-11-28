#!/usr/bin/env bash
# Sobe tudo para testar no Mac: Supabase local (Docker), API e app web.
# Só precisa de OPENROUTER_API_KEY no ambiente (sem chave o app sobe, mas o chat não responde).
# Uso: OPENROUTER_API_KEY=... ./scripts/teste-local.sh
set -euo pipefail
cd "$(dirname "$0")/.."

command -v node >/dev/null || { echo "Falta o Node 22. Instale com: brew install node@22 (ou https://nodejs.org)." >&2; exit 1; }
command -v pnpm >/dev/null || { echo "Falta o pnpm. Instale com: corepack enable   (se der erro: npm install -g pnpm). Depois rode este script de novo." >&2; exit 1; }
command -v docker >/dev/null || { echo "Instale e abra o Docker Desktop antes (https://www.docker.com/products/docker-desktop)." >&2; exit 1; }
docker info >/dev/null 2>&1 || { echo "O Docker está instalado, mas fechado. Abra o Docker Desktop e tente de novo." >&2; exit 1; }

SB="npx --yes supabase"
[ -f supabase/config.toml ] || $SB init --force --with-intellij-settings=false --with-vscode-settings=false >/dev/null
$SB start >/dev/null
json=$($SB status -o json)
get() { node -e 'const j=JSON.parse(process.argv[1]);for(const k of process.argv.slice(2)){if(j[k]){console.log(j[k]);process.exit(0)}}process.exit(1)' "$json" "$@"; }

export EXPO_PUBLIC_SUPABASE_URL=$(get API_URL)
export EXPO_PUBLIC_SUPABASE_ANON_KEY=$(get ANON_KEY PUBLISHABLE_KEY)
export DATABASE_URL=$(get DB_URL)
export CHILD_TOKEN_SECRET="${CHILD_TOKEN_SECRET:-$(openssl rand -hex 32)}"
if [ -z "${OPENROUTER_API_KEY:-}" ]; then
  echo "Aviso: sem OPENROUTER_API_KEY. Usando chave de mentira: o chat vai mostrar erro, o resto funciona." >&2
  export OPENROUTER_API_KEY=sem-chave
fi
if [ "$OPENROUTER_API_KEY" != "sem-chave" ]; then
  modelo="${TATA_MODEL:-z-ai/glm-5.3-flash}"
  resp=$(curl -s -m 40 -w '\n%{http_code}' https://openrouter.ai/api/v1/chat/completions \
    -H "Authorization: Bearer $OPENROUTER_API_KEY" -H 'Content-Type: application/json' \
    -d "{\"model\":\"$modelo\",\"max_tokens\":5,\"messages\":[{\"role\":\"user\",\"content\":\"oi\"}]}" || true)
  code=$(printf '%s' "$resp" | tail -n1)
  if [ "$code" = "200" ]; then echo "OpenRouter ok (modelo $modelo)."
  else echo "ATENÇÃO: OpenRouter respondeu $code para o modelo $modelo: $(printf '%s' "$resp" | sed '$d' | cut -c1-300)" >&2; fi
fi
echo "Supabase local pronto. Abra http://localhost:8081 (para parar o banco depois: npx supabase stop)"
exec ./scripts/dev.sh
