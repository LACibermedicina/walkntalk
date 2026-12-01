#!/usr/bin/env bash
# Walk n' Talk · atualizador automático (modelo pull)
# Instalado em /usr/local/sbin/walkntalk-atualizar pelo bootstrap-vps.sh e chamado a cada 2 min pelo timer
# systemd walkntalk-atualizar.timer. Nenhum segredo fica no GitHub: a VPS puxa o código público.
#
#   branch teste → /opt/walkntalk-teste → 127.0.0.1:3602 → https://walkntalk.m3d.pro/teste/
#   branch main  → /opt/walkntalk       → 127.0.0.1:3601 → https://walkntalk.m3d.pro/
#
# Publica um commit só quando o job "testes" do GitHub Actions passou (sem check-run após 15 min, publica).
# Se o build ou o /healthz falhar, volta para a imagem anterior e marca .falhou-<commit>.
#
# Uso manual (como root):
#   walkntalk-atualizar              ciclo normal
#   walkntalk-atualizar --status     versões publicadas e estado dos serviços
#   walkntalk-atualizar --reiniciar  recria os containers (depois de editar .env.segredos)
#   walkntalk-atualizar --refazer    tenta de novo commits marcados como falhos
set -uo pipefail

REPO="LACibermedicina/walkntalk"
SRC="/opt/walkntalk-src"
DOMINIO="walkntalk.m3d.pro"
IP_VPS="159.223.22.82"
LOG="/var/log/walkntalk-atualizar.log"
ESPERA_CI=900
AMBIENTES="teste producao"

branch_de() { [ "$1" = producao ] && echo main || echo teste; }
pasta_de() { [ "$1" = producao ] && echo /opt/walkntalk || echo /opt/walkntalk-teste; }
porta_de() { [ "$1" = producao ] && echo 3601 || echo 3602; }

log() { echo "$(date '+%F %T') $*" | tee -a "$LOG" >&2; }
compose() { local amb=$1; shift; (cd "$(pasta_de "$amb")" && docker compose -p "walkntalk-$amb" "$@"); }

case "${1:-}" in
  "") exec 9>/run/walkntalk-atualizar.lock; flock -n 9 || exit 0 ;;
  --status) ;;
  *) exec 9>/run/walkntalk-atualizar.lock; flock -w 900 9 || { echo "Outra atualização em andamento"; exit 1; } ;;
esac

case "${1:-}" in
  --status)
    for amb in $AMBIENTES; do
      d=$(pasta_de "$amb"); p=$(porta_de "$amb")
      echo "== $amb ($(branch_de "$amb")) · $d · porta $p"
      echo "   publicado: $(cat "$d/.versao" 2>/dev/null || echo nenhum)"
      echo "   no GitHub: $(git -C "$SRC" rev-parse --short "origin/$(branch_de "$amb")" 2>/dev/null || echo '?')"
      echo "   healthz:   $(curl -fsS -m 5 "http://127.0.0.1:$p/healthz" 2>/dev/null || echo 'sem resposta')"
      ls "$d"/.falhou-* 2>/dev/null | sed 's/^/   falhou:    /'
    done
    echo "== HTTPS: $([ -d "/etc/letsencrypt/live/$DOMINIO" ] && echo ativo || echo 'ainda não (aguardando DNS)')"
    echo "== log: $LOG"
    exit 0 ;;
  --reiniciar)
    for amb in $AMBIENTES; do [ -f "$(pasta_de "$amb")/.versao" ] && compose "$amb" up -d --force-recreate && log "$amb: reiniciado"; done
    exit 0 ;;
  --refazer)
    for amb in $AMBIENTES; do rm -f "$(pasta_de "$amb")"/.falhou-*; done; log "marcas de falha removidas" ;;
esac

# Estado do job "testes" no GitHub (API pública, sem token): ok | falhou | pendente | nenhum | erro
estado_ci() {
  curl -fsS -m 20 -H 'Accept: application/vnd.github+json' \
    "https://api.github.com/repos/$REPO/commits/$1/check-runs?check_name=testes" 2>/dev/null |
  python3 -c '
import sys, json
try: runs = json.load(sys.stdin)["check_runs"]
except Exception: print("erro"); sys.exit()
if not runs: print("nenhum")
elif any(r["status"] != "completed" for r in runs): print("pendente")
elif all(r["conclusion"] in ("success", "neutral", "skipped") for r in runs): print("ok")
else: print("falhou")' || echo erro
}

saudavel() { # porta commit
  local _
  for _ in $(seq 1 45); do
    curl -fsS -m 3 "http://127.0.0.1:$1/healthz" 2>/dev/null | grep -q "\"commit\":\"$2\"" && return 0
    sleep 2
  done
  return 1
}

publicar() {
  local amb=$1 branch dir porta sha atual idade estado tmp
  branch=$(branch_de "$amb"); dir=$(pasta_de "$amb"); porta=$(porta_de "$amb")
  [ -f "$dir/.env" ] || { log "$amb: $dir/.env não existe (rode o bootstrap-vps.sh)"; return; }
  sha=$(git -C "$SRC" rev-parse "origin/$branch" 2>/dev/null) || return
  atual=$(cat "$dir/.versao" 2>/dev/null || true)
  [ "$sha" = "$atual" ] && return
  [ -e "$dir/.falhou-$sha" ] && return

  estado=$(estado_ci "$sha")
  case "$estado" in
    ok) ;;
    falhou) touch "$dir/.falhou-$sha"; log "$amb: ${sha:0:7} reprovado nos testes do GitHub, não publicado"; return ;;
    pendente|erro) return ;;
    nenhum)
      idade=$(( $(date +%s) - $(git -C "$SRC" log -1 --format=%ct "$sha") ))
      [ "$idade" -lt "$ESPERA_CI" ] && return
      log "$amb: ${sha:0:7} sem resultado de testes após 15 min, publicando assim mesmo" ;;
  esac

  log "$amb: publicando ${sha:0:7} (branch $branch)"
  tmp=$(mktemp -d /tmp/walkntalk-build.XXXXXX)
  git -C "$SRC" archive "$sha" | tar -x -C "$tmp"
  if ! docker build -q --build-arg "WNT_COMMIT=$sha" -t "walkntalk:$amb-novo" "$tmp" >>"$LOG" 2>&1; then
    rm -rf "$tmp"; touch "$dir/.falhou-$sha"; log "$amb: build da imagem falhou, nada mudou"; return
  fi
  cp "$tmp/deploy/docker-compose.yml" "$dir/docker-compose.yml"
  [ "$amb" = producao ] && install -m 755 "$tmp/deploy/walkntalk-atualizar.sh" /usr/local/sbin/walkntalk-atualizar.novo
  rm -rf "$tmp"

  docker image inspect "walkntalk:$amb" >/dev/null 2>&1 && docker tag "walkntalk:$amb" "walkntalk:$amb-anterior"
  docker tag "walkntalk:$amb-novo" "walkntalk:$amb"
  compose "$amb" up -d --remove-orphans >>"$LOG" 2>&1

  if saudavel "$porta" "$sha"; then
    echo "$sha" > "$dir/.versao"
    docker rmi "walkntalk:$amb-novo" >/dev/null 2>&1 || true
    docker image prune -f >/dev/null 2>&1 || true
    [ -f /usr/local/sbin/walkntalk-atualizar.novo ] && mv -f /usr/local/sbin/walkntalk-atualizar.novo /usr/local/sbin/walkntalk-atualizar
    log "$amb: ${sha:0:7} no ar em http://127.0.0.1:$porta"
  else
    touch "$dir/.falhou-$sha"
    rm -f /usr/local/sbin/walkntalk-atualizar.novo
    if docker image inspect "walkntalk:$amb-anterior" >/dev/null 2>&1; then
      docker tag "walkntalk:$amb-anterior" "walkntalk:$amb"
      compose "$amb" up -d >>"$LOG" 2>&1
      if saudavel "$porta" "$atual"; then log "$amb: ${sha:0:7} não respondeu ao /healthz; versão anterior (${atual:0:7}) restaurada"
      else log "$amb: ${sha:0:7} não respondeu ao /healthz e a versão anterior também não (veja: docker logs walkntalk-$amb-app-1)"; fi
    else
      log "$amb: ${sha:0:7} não respondeu ao /healthz e não há versão anterior (veja: docker logs walkntalk-$amb-app-1)"
    fi
  fi
}

certificado() {
  [ -d "/etc/letsencrypt/live/$DOMINIO" ] && return
  local marca="$SRC/.certbot-tentativa" ip
  [ -f "$marca" ] && [ $(( $(date +%s) - $(stat -c %Y "$marca") )) -lt 1800 ] && return
  ip=$(getent ahostsv4 "$DOMINIO" | awk 'NR==1{print $1}')
  [ -n "$ip" ] || return
  if [ "$ip" != "$IP_VPS" ] && ! hostname -I | tr ' ' '\n' | grep -qx "$ip"; then return; fi
  touch "$marca"
  if certbot --nginx -d "$DOMINIO" --non-interactive --agree-tos --register-unsafely-without-email --redirect --keep-until-expiring >>"$LOG" 2>&1; then
    log "HTTPS ativo em https://$DOMINIO"
  else
    log "certbot falhou (nova tentativa em 30 min); confira o registro A de $DOMINIO"
  fi
}

git -C "$SRC" fetch -q --prune origin '+refs/heads/*:refs/remotes/origin/*' || { log "falha no git fetch"; exit 1; }
for amb in $AMBIENTES; do publicar "$amb"; done
certificado
exit 0
