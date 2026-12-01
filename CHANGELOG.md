# Changelog

Formato baseado em [Keep a Changelog](https://keepachangelog.com/pt-BR/1.1.0/); versões em [SemVer](https://semver.org/lang/pt-BR/).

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
