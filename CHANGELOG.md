# Changelog

Formato baseado em [Keep a Changelog](https://keepachangelog.com/pt-BR/1.1.0/); versões em [SemVer](https://semver.org/lang/pt-BR/).

## [0.5.0] - 2026-12-25

### Adicionado
- **Entrar com Google ou Apple** no app (Entrar e Criar conta) e no painel `/admin`. OpenID Connect sem dependências: Google com PKCE e nonce; Apple com `form_post` e `client_secret` JWT ES256 assinado com a chave .p8.
- A conta é achada pelo vínculo com o provedor ou pelo e-mail verificado (contas existentes ganham o vínculo); contas novas seguem as regras de cadastro (aberto, com código de turma ou fechado) e exigem o aceite do termo de uso.
- Depois do provedor, o servidor devolve um código de uso único (2 minutos) que o app troca pela sessão, o que também funciona no app instalado (PWA).
- Contas criadas com Google ou Apple não têm senha: podem criar uma em Minha conta e excluem a conta digitando EXCLUIR.
- Integrações e backup, no painel, mostra se Google e Apple estão configurados.

 - 2026-12-06

### Alterado
- **Prof. Fábio usa a voz Aaron (en-US)** sempre que o aparelho a tiver (Mac, iPhone e iPad), com o tom 0,8. Nos outros aparelhos, continua a voz masculina mais grave disponível.

 - 2026-12-06

### Alterado
- **Voz do Prof. Fábio mais grave.** No navegador, o tom padrão dele passa a 0,8 e o app prefere vozes masculinas graves (Christopher, Davis, Guy, Brian, Daniel, "Google UK English Male"…). Na voz ao vivo com Azure, Andrew deu lugar a `en-US-ChristopherNeural`; sem Azure continua `onyx`, a mais grave da OpenAI.
- Ajustes ganhou o controle **Tom da voz** por idioma ("Voltar à voz padrão do professor" também restaura o tom).
- `AZURE_VOICE_<IDIOMA>` e `OPENAI_VOICE_<IDIOMA>` trocam a voz de um professor na voz ao vivo sem mexer no código (ex.: `AZURE_VOICE_EN=en-US-DavisNeural`).

 - 2026-12-06

### Alterado
- **Voz do Prof. Fábio masculina:** na prática com o professor 3D, o app escolhe a voz do navegador pelo gênero do professor (Fábio e Marco: masculina; Lucía, Anna, Mei e Arasy: feminina), reconhecendo as vozes do Windows/Edge, Apple, Google e Android. Antes, o inglês usava a primeira voz "natural" ou do Google, quase sempre feminina.
- Se o aparelho não tiver voz do gênero do professor, a voz disponível fica um pouco mais grave (ou aguda) e Ajustes explica como instalar uma.
- Em Ajustes, cada voz mostra se é masculina ou feminina, e um link volta à voz padrão do professor.

 - 2026-12-06

### Adicionado
- **Tarefas da turma:** o professor (ou o administrador) passa etapas da rota como dever de casa, com prazo e orientação, em `/admin › Tarefas`. O aluno vê as tarefas na tela inicial, abre cada etapa com um toque e a etapa conta como entregue ao passar de 85%. O painel mostra quantos alunos concluíram e o andamento de cada um.
- **Revisões espaçadas:** sessão de revisão em sequência ("Próxima revisão"), cartão em Progresso com o que vence hoje, amanhã e nos próximos 7 dias, e missões da IA incluídas no ciclo.
- **Lembrete diário (Web Push):** em Minha conta, o aluno escolhe o horário e recebe uma notificação quando há revisões vencidas, tarefas pendentes ou a meta do dia está aberta. Sem dependências: VAPID assinado no servidor, aviso sem conteúdo e texto buscado pelo service worker.
- **LGPD:** termo de uso e política de privacidade (modelo editável em Configurações, com versão), aceite obrigatório no cadastro e novo aceite quando o termo muda; consentimento do visitante antes da voz ao vivo e da sala de vídeo; "Baixar meus dados" e "Excluir minha conta" em Minha conta (apaga progresso, mensagens e registros de uso).
- **Cópias de segurança diárias** em `DATA_DIR/backups` (mantém `BACKUP_KEEP`, padrão 14), criação e download no painel e restauração por `node server.js restore`.

### Alterado
- **Chat e sala de vídeo da turma só para membros:** quando o código é de uma turma cadastrada, só alunos dela, o professor da turma e administradores entram. Salas avulsas de visitantes continuam abertas.
- O histórico do chat sobrevive a reinícios (`DATA_DIR/chat.json`, 50 mensagens por canal, 30 dias).
- Revisões espaçadas só contam etapas já validadas (antes, qualquer tentativa abaixo da meta aparecia como revisão).
- O código da turma é sempre maiúsculo no app (antes, `ing-a1` e `ING-A1` abriam salas diferentes).
- O build gera `public/catalog.json` com os títulos das etapas para o painel.

### Corrigido
- Uma requisição de arquivo estático ficava pendurada quando o arquivo sumia ou o build não existia; agora responde 503 e registra o erro.

## [0.3.0] - 2026-12-01

### Adicionado
- **Backend com contas:** cadastro, login, sessão em cookie HttpOnly, papéis aluno, professor e administrador, turmas por código, troca de senha e aviso de senha temporária.
- **Progresso na conta:** sincronização entre aparelhos, com resolução de conflito pelo mais recente.
- **Painel `/admin`:** painel geral, usuários (criar com senha temporária, papel, turmas, ativar, excluir), turmas, acompanhamento por aluno (sons mais frágeis), conteúdo da escola com validação de fonemas, configurações (cadastro aberto/por código/fechado, uso sem conta, recursos, cotas diárias, aviso na tela inicial, professores ao vivo), integrações com testes, uso por pessoa e exportação CSV. Professores veem só as próprias turmas.
- **Modo Simples** (padrão) com as funções básicas e botões 3D animados; **modo Avançado** com todas as funções, num interruptor no topo.
- **Guia passo a passo** em cada tela, com destaque e seta; fecha ao tocar fora, com Esc ou no X. Botão **?** reabre.
- **Ajuda contextual** nos pontos-chave, que fecha ao tocar fora da descrição.
- **App instalável (PWA):** manifesto, ícones, service worker com cache por versão e aviso de nova versão; casca Capacitor para as lojas em `mobile/`.
- **Implantação em walkntalk.m3d.pro:** Docker + nginx como reverse proxy, ambientes de produção e teste, atualizador pull com testes do GitHub e rollback, HTTPS automático, workflow `promover`.

### Alterado
- Servidor sem dependências npm em produção (gerador de tokens da Agora embutido em `lib/vendor`).
- Build do front-end em Node (`npm run build`).
- IP do cliente só é lido do cabeçalho do nginx quando a conexão vem da própria máquina.

## [0.2.0] - 2026-11-30

### Adicionado
- Nome **Walk n' Talk**.
- IA (Claude): missões novas, explicação de erros, reforço sob medida, relatório da conversa e plano de aula.
- Agora: voz ao vivo com o professor 3D (Conversational AI Engine), sala de vídeo da turma e chat em tempo real.

## [0.1.0] - 2026-11-29

### Adicionado
- Curso pelo método PNHAL em 6 idiomas, com as fases Rota e voz, Onda e reforço e Estúdio ao vivo.
- Professores 3D em mosaico com sincronia labial; Prof. Fábio no inglês.
- Pontuação de pronúncia, reforço adaptativo abaixo de 78%, meta de 85% no laboratório acústico.
- Perfis padrão, TDAH e dislexia; acessibilidade (contraste, fonte, movimento reduzido).
