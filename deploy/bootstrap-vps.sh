#!/usr/bin/env bash
# Walk n' Talk · instalação única na VPS (Ubuntu 22.04, 159.223.22.82)
#
#   curl -fsSL https://raw.githubusercontent.com/LACibermedicina/walkntalk/main/deploy/bootstrap-vps.sh | sudo bash
#
# O que faz (pode rodar de novo sem estragar nada):
#   1. confere Docker, git, nginx, certbot e python3 (instala os que faltarem, exceto o Docker)
#   2. confere as portas 3601 (produção) e 3602 (teste): acima de 1000 e livres
#   3. clona o repositório em /opt/walkntalk-src
#   4. cria /opt/walkntalk e /opt/walkntalk-teste com .env, .env.gerado (senha do admin) e .env.segredos (chaves)
#   5. cria o site nginx walkntalk.m3d.pro (reverse proxy) sem tocar nos outros sites nem no firewall
#   6. instala /usr/local/sbin/walkntalk-atualizar + timer systemd (a cada 2 min) e faz a primeira publicação
#   7. ativa o HTTPS com certbot assim que o DNS de walkntalk.m3d.pro apontar para a VPS
#
# Opcional: ADMIN_EMAIL=voce@exemplo.com antes do "bash" define o e-mail do primeiro administrador.
set -euo pipefail

REPO="LACibermedicina/walkntalk"
SRC="/opt/walkntalk-src"
DOMINIO="walkntalk.m3d.pro"
ADMIN_EMAIL="${ADMIN_EMAIL:-admin@walkntalk.m3d.pro}"

ok() { printf '\033[32m✔\033[0m %s\n' "$*"; }
aviso() { printf '\033[33m!\033[0m %s\n' "$*"; }
erro() { printf '\033[31m✘ %s\033[0m\n' "$*" >&2; exit 1; }

[ "$(id -u)" = 0 ] || erro "Rode como root: ... | sudo bash"

# ---------------------------------------------------------------- 1. pré-requisitos
command -v docker >/dev/null || erro "Docker não encontrado. Os outros apps desta VPS usam Docker; instale-o e rode de novo."
docker compose version >/dev/null 2>&1 || erro "O plugin 'docker compose' não está disponível."
faltam=""
for p in git nginx curl python3 certbot flock; do command -v "$p" >/dev/null || faltam="$faltam $p"; done
if [ -n "$faltam" ]; then
  aviso "Instalando:$faltam"
  pacotes=$(echo "$faltam" | sed 's/certbot/certbot python3-certbot-nginx/; s/flock/util-linux/')
  DEBIAN_FRONTEND=noninteractive apt-get update -qq
  # shellcheck disable=SC2086
  DEBIAN_FRONTEND=noninteractive apt-get install -y -qq $pacotes >/dev/null
fi
dpkg -s python3-certbot-nginx >/dev/null 2>&1 || DEBIAN_FRONTEND=noninteractive apt-get install -y -qq python3-certbot-nginx >/dev/null || aviso "python3-certbot-nginx não instalado; o HTTPS automático pode falhar"
ok "Pré-requisitos conferidos"

# ---------------------------------------------------------------- 2. portas
porta_ok() { # porta ambiente
  local p=$1 amb=$2
  [ "$p" -ge 1000 ] || erro "Porta $p abaixo de 1000 (regra da VPS)"
  if ss -ltnH "sport = :$p" | grep -q .; then
    docker ps --format '{{.Names}} {{.Ports}}' | grep -q "^walkntalk-$amb-.*:$p->" && return 0
    erro "A porta $p já está em uso por outro serviço. Escolha outra e ajuste deploy/ e o nginx."
  fi
}
porta_ok 3601 producao
porta_ok 3602 teste
ok "Portas 3601 (produção) e 3602 (teste) disponíveis"

# ---------------------------------------------------------------- 3. código
if [ -d "$SRC/.git" ]; then
  git -C "$SRC" fetch -q --prune origin '+refs/heads/*:refs/remotes/origin/*'
else
  git clone -q "https://github.com/$REPO.git" "$SRC"
fi
git -C "$SRC" rev-parse -q --verify origin/main >/dev/null || erro "Branch main não encontrada em $REPO"
git -C "$SRC" rev-parse -q --verify origin/teste >/dev/null || aviso "Branch teste ainda não existe; /teste/ fica fora do ar até ela ser criada"
ok "Repositório em $SRC"

# ---------------------------------------------------------------- 4. ambientes
criar_ambiente() { # ambiente pasta porta prefixo cookie
  local amb=$1 dir=$2 porta=$3 base=$4 cookie=$5
  mkdir -p "$dir"; chmod 750 "$dir"
  if [ ! -f "$dir/.env" ]; then
    cat > "$dir/.env" <<EOF
# Walk n' Talk · $amb (gerado por bootstrap-vps.sh). Chaves de API vão em .env.segredos.
AMBIENTE=$amb
PORT=$porta
PUBLIC_BASE=$base
PUBLIC_URL=https://$DOMINIO$base
COOKIE_NAME=$cookie
ALLOWED_ORIGINS=https://$DOMINIO
MAX_SESSION_MIN=15
AI_MODEL=claude-sonnet-4-5
VOICE_MODEL=claude-haiku-4-5
AZURE_SPEECH_REGION=brazilsouth
EOF
  fi
  if [ ! -f "$dir/.env.gerado" ]; then
    local senha; senha=$(python3 -c 'import secrets; print(secrets.token_urlsafe(14))')
    printf '# Primeiro administrador do Walk n'"'"' Talk (%s). Troque a senha em /admin > Minha conta.\nADMIN_EMAIL=%s\nADMIN_PASSWORD=%s\n' "$amb" "$ADMIN_EMAIL" "$senha" > "$dir/.env.gerado"
  fi
  if [ ! -f "$dir/.env.segredos" ]; then
    cat > "$dir/.env.segredos" <<'EOF'
# Walk n' Talk · chaves de API (nunca vão para o GitHub).
# Depois de preencher: sudo walkntalk-atualizar --reiniciar
# IA (Claude): console.anthropic.com
ANTHROPIC_API_KEY=
# Agora (console.agora.io): projeto em "APP ID + Token" com Conversational AI Engine ativado
AGORA_APP_ID=
AGORA_APP_CERTIFICATE=
AGORA_CUSTOMER_ID=
AGORA_CUSTOMER_SECRET=
# Vozes nativas (opcional): Azure Speech
AZURE_SPEECH_KEY=
EOF
  fi
  chmod 600 "$dir"/.env "$dir"/.env.gerado "$dir"/.env.segredos
}
criar_ambiente producao /opt/walkntalk 3601 / wnt_sid
criar_ambiente teste /opt/walkntalk-teste 3602 /teste/ wnt_sid_teste
ok "Ambientes /opt/walkntalk e /opt/walkntalk-teste"

# ---------------------------------------------------------------- 5. nginx
SITE="/etc/nginx/sites-available/$DOMINIO"
if [ -d "/etc/letsencrypt/live/$DOMINIO" ] && [ -f "$SITE" ]; then
  ok "Site nginx já existe com HTTPS; mantido como está"
else
  [ -f "$SITE" ] && cp "$SITE" "$SITE.bak.$(date +%Y%m%d%H%M%S)"
  git -C "$SRC" show origin/main:deploy/nginx-walkntalk.m3d.pro.conf > "$SITE"
  ln -sf "$SITE" "/etc/nginx/sites-enabled/$DOMINIO"
  nginx -t -q || { rm -f "/etc/nginx/sites-enabled/$DOMINIO"; erro "nginx -t falhou; site desativado, nada mais foi alterado"; }
  systemctl reload nginx
  ok "Site nginx $DOMINIO (reverse proxy para 3601 e /teste/ para 3602)"
fi

# ---------------------------------------------------------------- 6. atualizador
git -C "$SRC" show origin/main:deploy/walkntalk-atualizar.sh > /usr/local/sbin/walkntalk-atualizar
chmod 755 /usr/local/sbin/walkntalk-atualizar
cat > /etc/systemd/system/walkntalk-atualizar.service <<'EOF'
[Unit]
Description=Walk n' Talk: publica commits aprovados do GitHub
After=network-online.target docker.service
Wants=network-online.target

[Service]
Type=oneshot
ExecStart=/usr/local/sbin/walkntalk-atualizar
TimeoutStartSec=20min
EOF
cat > /etc/systemd/system/walkntalk-atualizar.timer <<'EOF'
[Unit]
Description=Walk n' Talk: confere o GitHub a cada 2 minutos

[Timer]
OnBootSec=2min
OnUnitActiveSec=2min
RandomizedDelaySec=20s

[Install]
WantedBy=timers.target
EOF
systemctl daemon-reload
systemctl enable --now walkntalk-atualizar.timer >/dev/null
ok "Atualizador instalado (timer walkntalk-atualizar, a cada 2 min)"

# ---------------------------------------------------------------- 7. primeira publicação
echo "Publicando pela primeira vez (o build de cada imagem leva alguns minutos)…"
touch /var/log/walkntalk-atualizar.log
tail -n0 -f /var/log/walkntalk-atualizar.log & TAIL=$!
systemctl start walkntalk-atualizar.service || true
kill "$TAIL" 2>/dev/null || true
/usr/local/sbin/walkntalk-atualizar --status || true

IP_DNS=$(getent ahostsv4 "$DOMINIO" | awk 'NR==1{print $1}' || true)
echo
if [ -z "$IP_DNS" ]; then
  aviso "O DNS de $DOMINIO ainda não existe. Na Hostinger (DNS de m3d.pro), crie um registro A: nome 'walkntalk' → 159.223.22.82."
  aviso "O HTTPS é ativado sozinho poucos minutos depois que o DNS propagar."
elif [ "$IP_DNS" != "159.223.22.82" ]; then
  aviso "$DOMINIO aponta para $IP_DNS, não para esta VPS. Confira o registro A na Hostinger (não use 'subdomínio/site', só o registro A)."
fi
cat <<EOF

Walk n' Talk instalado.
  Produção:  http://$DOMINIO/        (https assim que o certificado sair)
  Teste:     http://$DOMINIO/teste/
  Admin:     /admin  ·  e-mail $ADMIN_EMAIL
  Senhas:    sudo cat /opt/walkntalk/.env.gerado   e   sudo cat /opt/walkntalk-teste/.env.gerado
  Chaves:    sudo nano /opt/walkntalk/.env.segredos   (depois: sudo walkntalk-atualizar --reiniciar)
  Estado:    sudo walkntalk-atualizar --status   ·   log: /var/log/walkntalk-atualizar.log
EOF
