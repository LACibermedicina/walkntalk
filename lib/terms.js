/* Walk n' Talk · texto padrão do termo de uso e da política de privacidade (LGPD).
   É um modelo: a escola revisa e edita em /admin › Configurações › Termo de uso.
   Cada edição salva gera uma nova versão, e as contas aceitam de novo no app. */
'use strict';
const DEFAULT_TERMS = `TERMO DE USO E POLÍTICA DE PRIVACIDADE · WALK N' TALK

1. O que é o serviço
O Walk n' Talk é um curso de idiomas com prática de pronúncia, professores 3D, inteligência artificial e aulas ao vivo, oferecido pela escola responsável por este endereço (a "Escola"), controladora dos dados pessoais.

2. Dados que tratamos
• Conta: nome, e-mail, senha (guardada só como resumo criptográfico), papel (aluno, professor ou administrador) e turmas.
• Progresso: notas de pronúncia, sons treinados, etapas concluídas, tempo de prática e preferências do app.
• Uso: quantidade diária de pedidos à IA e de minutos de voz, para aplicar as cotas.
• Chat da turma: mensagens enviadas, guardadas por até 30 dias.
• Endereço IP: usado só para limitar abusos (excesso de tentativas).
Não usamos seus dados para publicidade e não os vendemos.

3. Áudio, voz e vídeo
• Gravações de pronúncia são analisadas no seu aparelho. O reconhecimento de fala do navegador (por exemplo, Chrome) pode enviar o áudio ao fornecedor do navegador.
• Na voz ao vivo com o professor 3D, o áudio passa pela Agora (transmissão), por provedores de reconhecimento e síntese de voz (Agora, Microsoft Azure ou OpenAI, conforme a configuração da Escola) e pela Anthropic (Claude), que gera as respostas.
• Na sala de vídeo da turma, imagem, voz e tela compartilhada passam pela Agora e chegam aos participantes da sala.
• Os textos enviados aos recursos de IA (missões, explicações, relatórios) são processados pela Anthropic.
Esses fornecedores podem tratar dados fora do Brasil, com as garantias previstas na LGPD (art. 33).

4. Para que usamos e com qual base legal
• Prestar o curso e sincronizar seu progresso (execução de contrato, art. 7º, V).
• Permitir que o professor da sua turma acompanhe sua evolução (execução de contrato e legítimo interesse pedagógico).
• Segurança e prevenção de abuso (legítimo interesse, art. 7º, IX).
• Voz ao vivo e sala de vídeo com fornecedores externos (consentimento, art. 7º, I, que você pode retirar deixando de usar esses recursos).

5. Quem vê seus dados
A Escola (administradores), o professor das turmas de que você participa e os fornecedores citados no item 3, apenas para prestar o serviço.

6. Por quanto tempo
Enquanto a conta existir. Ao excluir a conta, apagamos o perfil, o progresso, as sessões, as mensagens do chat e os registros de uso ligados a você. Cópias de segurança são substituídas em até 14 dias.

7. Seus direitos (LGPD, art. 18)
Você pode, no próprio app (Conta › Meus dados): baixar uma cópia dos seus dados, corrigir seu nome e excluir sua conta. Para outros pedidos, fale com a Escola.

8. Menores de idade
Alunos com menos de 18 anos precisam de autorização do responsável legal; para menores de 12 anos, o consentimento específico do responsável (art. 14).

9. Regras de uso
Use o chat e as salas com respeito. A Escola pode desativar contas que descumprirem estas regras. As notas de pronúncia são um guia de treino, não uma certificação.

10. Mudanças
Se este termo mudar, o app pede um novo aceite antes de usar a voz ao vivo e a sala de vídeo.`;
module.exports = { DEFAULT_TERMS };
