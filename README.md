# Walk n' Talk

Curso de idiomas pelo método **PNHAL** (Protocolo Neuro-Híbrido de Aquisição Linguística): inglês, espanhol, italiano, alemão, chinês (mandarim) e guarani. Cada idioma tem um professor 3D em mosaico. No inglês, o Prof. Fábio.

- **Produção:** https://walkntalk.m3d.pro/ (branch `main`)
- **Teste:** https://walkntalk.m3d.pro/teste/ (branch `teste`)
- **Administração:** `/admin` em cada ambiente
- **Versão atual:** veja `package.json` e o [CHANGELOG](CHANGELOG.md). A versão aparece em Ajustes e no painel.

## O que tem

| Parte | Onde | O que faz |
|---|---|---|
| App (PWA) | `/` | As 3 fases do método (Rota e voz, Onda e reforço, Estúdio ao vivo), professores 3D, modo **Simples** (padrão: só o essencial, botões 3D grandes) e modo **Avançado** (todas as funções), guia passo a passo com seta em cada tela, ajuda contextual que fecha ao tocar fora, instalação no celular e aviso de nova versão |
| Contas | app › botão de conta | Cadastro com aceite do termo de uso, login, código de turma, troca de senha, lembrete diário, baixar os próprios dados e excluir a conta. O progresso sincroniza entre aparelhos |
| Tarefas e revisões | app › Hoje e Progresso | Tarefas passadas pelo professor (etapas da rota com prazo) e revisões espaçadas das etapas já validadas, em sequência |
| Painel | `/admin` | Administrador: painel, usuários, turmas, acompanhamento, tarefas, conteúdo da escola, configurações (cadastro, visitantes, recursos, cotas, aviso, professores ao vivo, termo de uso), integrações, uso e cópias de segurança, exportação CSV. Professor: acompanhamento e tarefas das próprias turmas |
| Servidor | `server.js` | Node 22 sem dependências npm em produção. Dados em JSON com gravação atômica. Guarda as chaves e fala com a IA (Claude) e com a Agora |

### Recursos que dependem de chaves

| Recurso | Precisa de |
|---|---|
| Missões novas da IA, explicação dos erros, reforço sob medida, relatório da conversa, plano de aula | `ANTHROPIC_API_KEY` |
| Voz ao vivo com o professor 3D (Conversational AI Engine) | Agora: `AGORA_APP_ID` + `AGORA_APP_CERTIFICATE`, com o Conversational AI Engine ativado no projeto |
| Sala de vídeo da turma | Agora (as mesmas chaves) |
| Vozes nativas por idioma | `AZURE_SPEECH_KEY` (opcional; sem ela, presets da Agora) |
| Chat da turma, contas, tarefas, revisões, painel, guia, PWA, backup | nada |
| Lembrete diário por notificação | nada (as chaves VAPID são geradas sozinhas); no iPhone, o app precisa estar instalado na Tela de Início |

Sem chaves, o app funciona e os recursos que dependem delas ficam ocultos. O painel mostra o estado em **Integrações e uso** e tem botões de teste.

## Instalação na VPS (uma vez)

1. **DNS** (Hostinger, zona `m3d.pro`): crie um registro **A** com nome `walkntalk` apontando para `159.223.22.82`. Não crie como "subdomínio/site" da Hostinger, só o registro A.
2. **Na VPS**, como root:

   ```bash
   curl -fsSL https://raw.githubusercontent.com/LACibermedicina/walkntalk/main/deploy/bootstrap-vps.sh | sudo bash
   ```

   O script não mexe no firewall nem nos outros sites. Ele:
   - confere Docker, nginx, certbot e as portas **3601** (produção) e **3602** (teste);
   - clona o repositório em `/opt/walkntalk-src`;
   - cria `/opt/walkntalk` e `/opt/walkntalk-teste` (cada um com `.env`, `.env.gerado` e `.env.segredos`);
   - cria o site nginx `walkntalk.m3d.pro` como reverse proxy (`/` → 3601, `/teste/` → 3602);
   - instala o atualizador `walkntalk-atualizar` (timer systemd a cada 2 min) e publica os dois ambientes;
   - ativa o HTTPS com certbot sozinho quando o DNS apontar para a VPS.

3. **Primeiro acesso:** `sudo cat /opt/walkntalk/.env.gerado` mostra o e-mail e a senha do primeiro administrador. Entre em `/admin`; o painel pede para trocar a senha em **Minha conta**.
4. **Chaves:** `sudo nano /opt/walkntalk/.env.segredos` (e `/opt/walkntalk-teste/.env.segredos`), depois `sudo walkntalk-atualizar --reiniciar`.

## Como as atualizações chegam ao servidor

Modelo **pull**: a VPS consulta o GitHub; nenhum segredo de SSH fica no GitHub.

1. Envie o código para a branch `teste`. O GitHub Actions roda o job `testes`.
2. Com os testes aprovados, a VPS publica em `/teste/` em até 2 minutos. Se o build ou o `/healthz` falhar, a versão anterior volta sozinha.
3. Conferiu? **Actions › promover › Run workflow**, digite `PROMOVER`. A `main` avança até a `teste` e a produção atualiza.

Comandos na VPS:

```bash
sudo walkntalk-atualizar --status     # versões publicadas, saúde e HTTPS
sudo walkntalk-atualizar --reiniciar  # recria os containers (depois de mudar chaves)
sudo walkntalk-atualizar --refazer    # tenta de novo um commit marcado como falho
tail -f /var/log/walkntalk-atualizar.log
docker logs -f walkntalk-producao-app-1
```

**Entrar com Google ou Apple (opcional):** os botões aparecem no app e no painel quando as chaves estão em `.env.segredos` (veja `.env.example`). Depois de editar, rode `sudo walkntalk-atualizar --reiniciar`.

- **Google** (gratuito): em console.cloud.google.com › APIs e serviços › Credenciais, crie um **ID do cliente OAuth** do tipo **Aplicativo da Web**. Em "URIs de redirecionamento autorizados", inclua `https://walkntalk.m3d.pro/api/auth/oauth/google/callback` e `https://walkntalk.m3d.pro/teste/api/auth/oauth/google/callback`. Na tela de consentimento, publique o app (senão só os usuários de teste entram). Copie o ID e a chave secreta para `GOOGLE_CLIENT_ID` e `GOOGLE_CLIENT_SECRET`.
- **Apple** (exige o Apple Developer Program, US$ 99/ano): em developer.apple.com › Certificates, IDs & Profiles, (1) crie ou use um **App ID** com "Sign in with Apple" ativado; (2) crie um **Services ID** (ex.: `pro.m3d.walkntalk.web`), ative "Sign in with Apple", associe ao App ID e cadastre o domínio `walkntalk.m3d.pro` e as Return URLs `https://walkntalk.m3d.pro/api/auth/oauth/apple/callback` e `https://walkntalk.m3d.pro/teste/api/auth/oauth/apple/callback`; (3) em Keys, crie uma chave com "Sign in with Apple" e baixe o arquivo `.p8` (só pode ser baixado uma vez). Preencha `APPLE_CLIENT_ID` (o Services ID), `APPLE_TEAM_ID`, `APPLE_KEY_ID` e `APPLE_PRIVATE_KEY`. A Apple só aceita HTTPS, então o DNS e o certificado precisam estar no ar.
- Quem já tem conta com o mesmo e-mail entra na conta existente. Quem não tem cria a conta pela aba **Criar conta**, marcando o aceite do termo (e o código da turma, quando o cadastro pede).

**Dados e backup:** volumes Docker `walkntalk-producao_dados` e `walkntalk-teste_dados` (contas, turmas, tarefas, progresso, chat, configurações).

- O servidor grava uma cópia por dia em `/data/backups/wnt-AAAA-MM-DD.json.gz` e mantém as últimas 14 (`BACKUP_KEEP`). No painel, **Integrações e backup** cria uma cópia na hora e baixa qualquer uma. Guarde cópias fora da VPS de tempos em tempos.
- Restaurar (produção; no teste, troque `walkntalk` por `walkntalk-teste` e `producao` por `teste`):

  ```bash
  cd /opt/walkntalk
  docker compose -p walkntalk-producao stop app
  docker compose -p walkntalk-producao run --rm app node server.js restore /data/backups/wnt-AAAA-MM-DD.json.gz
  docker compose -p walkntalk-producao up -d
  ```

  O `db.json` anterior fica salvo como `db.json.antes-da-restauracao-<data>`. Para restaurar uma cópia baixada, copie-a antes para o volume (`docker cp arquivo.json.gz walkntalk-producao-app-1:/data/backups/`).
- Cópia do volume inteiro: `docker run --rm -v walkntalk-producao_dados:/d -v /root:/b alpine tar czf /b/walkntalk-dados.tgz -C /d .`

## Desenvolvimento

```bash
npm ci
npm run vendor && npm run build   # gera public/ (index.html único, admin.html, sw.js, manifest)
cp .env.example .env              # PORT=3601, DATA_DIR=data, chaves opcionais
npm start                         # http://127.0.0.1:3601
npm test
```

- Front-end: `web/src` (o build junta tudo num único `public/index.html` com three.js e imagens embutidos, e gera `public/catalog.json` com os títulos das etapas para o painel). Painel: `web/admin/admin.html`. PWA: `web/pwa`.
- Servidor: `server.js` (rotas), `lib/store.js` (dados), `lib/auth.js` (contas), `lib/study.js` (revisões, tarefas, texto do lembrete), `lib/push.js` (Web Push/VAPID), `lib/backup.js` (cópias), `lib/terms.js` (modelo do termo de uso).
- Conteúdo base (frases, fonemas, pares mínimos, dicas para lusófonos): `web/src/data.js`. Etapas extras da escola: painel › Conteúdo.
- Personas da voz ao vivo: `personas.js`. Validação de etapas: `lib/catalog.js`.
- Criar um administrador pela linha de comando: `node server.js create-admin email senha`.
- Restaurar uma cópia: `node server.js restore arquivo.json.gz` (com o servidor parado).

## Versionamento

- [SemVer](https://semver.org/lang/pt-BR/) em `package.json`; cada versão entra no [CHANGELOG](CHANGELOG.md).
- A versão aparece em Ajustes, no painel e em `/healthz` (com o commit publicado).
- O service worker usa a versão no nome do cache. Quando sai uma versão nova, o app mostra **"Nova versão disponível · Atualizar"**.
- Celular: veja [docs/MOBILE.md](docs/MOBILE.md) (instalação como app e casca nativa para as lojas).

## Segurança

- Chaves só no servidor (`.env.segredos`, permissão 600). O navegador recebe tokens temporários da Agora.
- Senhas com scrypt; sessão em cookie HttpOnly, SameSite=Lax e Secure sob HTTPS; cookies separados por ambiente.
- O prompt do professor de voz é montado no servidor.
- Limites: login 12 tentativas/10 min por IP; cadastro 8/h por IP; IA 40 pedidos/10 min; cotas diárias de IA e voz configuráveis no painel (professor ×3, administrador sem limite).
- Chat e sala de vídeo de uma turma cadastrada: só membros, o professor da turma e administradores. Salas com códigos que não são turmas continuam abertas (uso de visitantes).
- Lembretes: o servidor só envia avisos a serviços de push conhecidos (Google, Mozilla, Microsoft, Apple; troque com `PUSH_HOSTS`) e o aviso vai sem conteúdo; o texto é buscado com a sessão do aluno.
- LGPD: o cadastro exige o aceite do termo de uso e da política de privacidade. O texto padrão (`lib/terms.js`) é um **modelo**: revise com o jurídico da escola, inclua o contato do encarregado de dados e edite em **Configurações › Termo de uso**. Cada edição gera uma versão nova, e as contas aceitam de novo antes de usar a voz ao vivo e a sala de vídeo. Visitantes consentem no próprio aparelho. O aluno baixa os próprios dados e exclui a conta em **Minha conta**.

## Limitações conhecidas

- **Guarani:** não há voz nem reconhecimento de guarani na Agora, no Azure ou nos navegadores. O agente fala com voz de espanhol do Paraguai e entende por aproximação. Revise as frases em guarani com um falante nativo.
- **Versão dentro do Claude:** ali a página não usa WebRTC; voz ao vivo, sala de vídeo e contas só existem na versão hospedada.
- **Modelos de IA:** troque `AI_MODEL` e `VOICE_MODEL` em `/opt/walkntalk/.env` pelos mais recentes da sua conta.
