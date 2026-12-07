/* ==========================================================================
   PNHAL · Conteúdo pedagógico (6 idiomas)
   Etapa: t título · c contexto · s frase-alvo · tr tradução · ph fonemas→palavras
          a fala do professor/avatar que provoca a frase · py pinyin (chinês)
   Dicas articulatórias escritas para falantes de português brasileiro.
   ========================================================================== */
const GOALS = {
  career: { label: 'Carreira e reuniões', short: 'Carreira', desc: 'Reuniões, negociação e alinhamento com equipes internacionais.' },
  travel: { label: 'Viagens', short: 'Viagens', desc: 'Imigração, hotel, transporte e restaurantes.' },
  daily: { label: 'Conversa do dia a dia', short: 'Cotidiano', desc: 'Apresentações, opiniões, convites e amizades.' },
  interviews: { label: 'Entrevistas de emprego', short: 'Entrevistas', desc: 'Pitch pessoal, perguntas comportamentais e fechamento.' },
  health: { label: 'Saúde e atendimento clínico', short: 'Saúde', desc: 'Anamnese, exame físico e orientação ao paciente.' }
};

const LANGS = {
  en: { code: 'en', vg: 'm', vp: .8, vpref: ['Aaron'], name: 'Inglês', native: 'English', bcp: 'en-US', voices: ['en-US', 'en-GB', 'en'], recog: 'en-US', ttsLang: 'en', accent: '#6b4cf5', accentInk: '#ffffff',
    greet: "Hi, I'm Fábio! Ready to practice out loud today?", greetPt: 'Oi, eu sou o Fábio! Pronto para praticar em voz alta hoje?',
    praise: ['Excellent!', 'Great job!', 'Almost there. Try once more.'] },
  es: { code: 'es', vg: 'f', name: 'Espanhol', native: 'Español', bcp: 'es-MX', voices: ['es-MX', 'es-US', 'es-419', 'es-ES', 'es'], recog: 'es-MX', ttsLang: 'es', accent: '#2453c9', accentInk: '#ffffff',
    greet: '¡Hola, soy Lucía! ¿Practicamos en voz alta hoy?', greetPt: 'Olá, eu sou a Lucía! Vamos praticar em voz alta hoje?',
    praise: ['¡Excelente!', '¡Muy bien!', 'Casi. Inténtalo otra vez.'] },
  it: { code: 'it', vg: 'm', name: 'Italiano', native: 'Italiano', bcp: 'it-IT', voices: ['it-IT', 'it'], recog: 'it-IT', ttsLang: 'it', accent: '#a8761a', accentInk: '#ffffff',
    greet: 'Ciao, sono Marco! Pronto per esercitarti ad alta voce?', greetPt: 'Oi, eu sou o Marco! Pronto para praticar em voz alta?',
    praise: ['Eccellente!', 'Molto bene!', 'Quasi. Riprova ancora.'] },
  de: { code: 'de', vg: 'f', name: 'Alemão', native: 'Deutsch', bcp: 'de-DE', voices: ['de-DE', 'de-AT', 'de-CH', 'de'], recog: 'de-DE', ttsLang: 'de', accent: '#167d9c', accentInk: '#ffffff',
    greet: 'Hallo, ich bin Anna! Wollen wir heute laut üben?', greetPt: 'Olá, eu sou a Anna! Vamos praticar em voz alta hoje?',
    praise: ['Ausgezeichnet!', 'Sehr gut!', 'Fast. Versuch es noch einmal.'] },
  zh: { code: 'zh', vg: 'f', name: 'Chinês', native: '中文', bcp: 'zh-CN', voices: ['zh-CN', 'cmn-Hans-CN', 'zh-TW', 'zh'], recog: 'zh-CN', ttsLang: 'zh', accent: '#c4321c', accentInk: '#ffffff',
    greet: '你好，我是梅老师！我们今天大声练习吧！', greetPy: 'nǐ hǎo, wǒ shì méi lǎo shī! wǒ men jīn tiān dà shēng liàn xí ba!', greetPt: 'Olá, eu sou a professora Mei! Vamos praticar em voz alta hoje!',
    praise: ['太棒了！', '很好！', '差一点，再试一次。'] },
  gn: { code: 'gn', vg: 'f', name: 'Guarani', native: "Avañe'ẽ", bcp: 'es-PY', voices: ['es-PY', 'es-AR', 'es-419', 'es-MX', 'es-US', 'es-ES', 'es'], recog: 'es-PY', ttsLang: 'es', accent: '#b84a17', accentInk: '#ffffff', approx: true,
    greet: "Mba'éichapa! Che Arasy. Ñañe'ẽ hatãme ko'ãga.", greetPt: 'Olá! Eu sou a Arasy. Vamos falar em voz alta agora.',
    praise: ['Iporãiterei!', 'Iporã!', "Eñeha'ã jey."] }
};

const ROUTES = {
  en: {
    career: [
      { t: 'Alinhamento de prioridades', c: 'Reunião de planejamento', s: 'We need to think through our top priorities carefully.', tr: 'Precisamos pensar com cuidado nas nossas principais prioridades.', ph: 'th:think,through|r:priorities,carefully', a: 'What should our team focus on this quarter?' },
      { t: 'Prazos e proposta de valor', c: 'Negociação com stakeholders', s: 'Actually, we can accelerate the delivery schedule.', tr: 'Na verdade, podemos acelerar o cronograma de entrega.', ph: 'ae:actually|dh:the|dl:schedule', a: 'The client is worried about the deadline.' },
      { t: 'Síntese e encerramento', c: 'Fim de reunião', s: "Let's review the main takeaways before we wrap up.", tr: 'Vamos revisar os pontos principais antes de encerrar.', ph: 'ih:review|r:review,wrap|fin:wrap,up', a: 'Is there anything else before we finish?' }
    ],
    travel: [
      { t: 'Controle de passaporte', c: 'Imigração', s: "I'm staying for five days, and my return ticket is booked.", tr: 'Vou ficar cinco dias, e minha passagem de volta está reservada.', ph: 'r:return|ih:ticket|fin:booked', a: 'How long are you staying in the country?' },
      { t: 'Conexões e bagagem', c: 'Balcão da companhia aérea', s: 'Could you check whether my luggage goes straight through?', tr: 'Você pode verificar se minha bagagem vai direto até o destino?', ph: 'dh:whether|th:through|uh:luggage', a: 'Good morning! How can I help you today?' },
      { t: 'Hospedagem', c: 'Check-in no hotel', s: 'I asked for a quiet room on a higher floor.', tr: 'Eu pedi um quarto silencioso em um andar mais alto.', ph: 'ae:asked|h:higher|r:room', a: 'Is everything all right with your room?' }
    ],
    daily: [
      { t: 'Quebrando o gelo', c: 'Café com um colega', s: 'I really appreciate you taking the time to meet up.', tr: 'Agradeço muito por você tirar um tempo para nos encontrarmos.', ph: 'r:really|dh:the|fin:meet,up', a: 'Hi! Thanks for coming. How have you been?' },
      { t: 'Opiniões e histórias', c: 'Conversa em grupo', s: 'To be honest, I thought the movie was thoroughly engaging.', tr: 'Para ser sincero, achei o filme muito envolvente.', ph: 'th:thought,thoroughly|dh:the|schwa:to', a: 'What did you think of the movie last night?' },
      { t: 'Planos de fim de semana', c: 'Convite', s: "We're thinking about exploring the local market this weekend.", tr: 'Estamos pensando em explorar o mercado local neste fim de semana.', ph: 'th:thinking|dh:the,this|dl:local', a: 'Do you have any plans for the weekend?' }
    ],
    interviews: [
      { t: 'Pitch pessoal', c: 'Abertura da entrevista', s: "Throughout my career, I've focused on measurable impact.", tr: 'Ao longo da minha carreira, foquei em impacto mensurável.', ph: 'th:throughout|ae:impact|r:career', a: 'So, tell me a little about yourself.' },
      { t: 'Resolução de conflitos', c: 'Pergunta comportamental', s: 'We aligned the priorities through honest and open dialogue.', tr: 'Alinhamos as prioridades por meio de um diálogo honesto e aberto.', ph: 'th:through|dh:the|r:priorities', a: 'Tell me about a time you resolved a conflict at work.' },
      { t: 'Perguntas ao recrutador', c: 'Encerramento', s: 'What does success look like in the first ninety days?', tr: 'Como é o sucesso nos primeiros noventa dias?', ph: 'uh:does|schwa:success|fin:look,like', a: 'Do you have any questions for us?' }
    ],
    health: [
      { t: 'Queixa principal', c: 'Anamnese', s: 'Where does it hurt, and when did the pain start?', tr: 'Onde dói e quando a dor começou?', ph: 'h:hurt|dh:the|fin:start,did', a: "Good morning, doctor. I haven't been feeling well lately." },
      { t: 'Exame físico', c: 'Ausculta', s: 'Please take a deep breath and hold it for three seconds.', tr: 'Por favor, respire fundo e segure por três segundos.', ph: 'th:breath,three|h:hold|dl:hold', a: 'Okay, doctor. What should I do now?' },
      { t: 'Orientação e retorno', c: 'Plano terapêutico', s: 'Take this medicine twice a day and come back next week.', tr: 'Tome este remédio duas vezes ao dia e volte na semana que vem.', ph: 'dh:this|ae:back|fin:next,week', a: 'So, what do I need to do now?' }
    ]
  },
  es: {
    career: [
      { t: 'Prioridades do trimestre', c: 'Reunião de planejamento', s: 'Tenemos que decidir las prioridades del trimestre.', tr: 'Temos que decidir as prioridades do trimestre.', ph: 'ti:decidir|vow:tenemos,que', a: '¿En qué nos enfocamos este trimestre?' },
      { t: 'Prazos e entrega', c: 'Negociação', s: 'Podemos adelantar la entrega si trabajamos juntos.', tr: 'Podemos antecipar a entrega se trabalharmos juntos.', ph: 'x:trabajamos,juntos|vow:podemos,entrega', a: 'El cliente está preocupado por el plazo.' },
      { t: 'Encerramento', c: 'Fim de reunião', s: 'Antes de terminar, repasemos los puntos principales.', tr: 'Antes de terminar, vamos repassar os pontos principais.', ph: 'rr:repasemos|vow:antes,puntos', a: '¿Algo más antes de cerrar la reunión?' }
    ],
    travel: [
      { t: 'Imigração', c: 'Controle de passaportes', s: 'Voy a quedarme diez días y ya tengo el pasaje de regreso.', tr: 'Vou ficar dez dias e já tenho a passagem de volta.', ph: 'll:ya|ti:diez,días|x:pasaje|rr:regreso', a: '¿Cuánto tiempo va a quedarse en el país?' },
      { t: 'Pedindo informações', c: 'Na rua', s: 'Disculpe, ¿cómo llego a la calle Mayor?', tr: 'Com licença, como chego à rua Mayor?', ph: 'll:llego,calle,Mayor|ti:disculpe', a: '¿Te puedo ayudar en algo?' },
      { t: 'No restaurante', c: 'Pedido', s: 'Quiero el arroz con verduras y un jugo de naranja.', tr: 'Quero o arroz com legumes e um suco de laranja.', ph: 'rr:arroz|x:jugo,naranja|bv:verduras', a: '¿Qué le sirvo?' }
    ],
    daily: [
      { t: 'Apresentação', c: 'Encontro casual', s: 'Mucho gusto, me llamo Rafael y vivo en Río.', tr: 'Muito prazer, meu nome é Rafael e moro no Rio.', ph: 'll:llamo|rr:Rafael,Río|bv:vivo', a: '¡Hola! ¿Cómo te llamas?' },
      { t: 'Opinião', c: 'Conversa entre amigos', s: 'La verdad, la película me pareció increíble.', tr: 'Na verdade, o filme me pareceu incrível.', ph: 'vow:película,increíble|bv:verdad', a: '¿Qué te pareció la película?' },
      { t: 'Planos', c: 'Convite', s: '¿Quieres ir al mercado el domingo por la mañana?', tr: 'Você quer ir ao mercado no domingo de manhã?', ph: 'lfin:al,el|vow:domingo,mañana', a: '¿Qué hacemos este fin de semana?' }
    ],
    interviews: [
      { t: 'Pitch pessoal', c: 'Abertura', s: 'Tengo cinco años de experiencia en gestión de proyectos.', tr: 'Tenho cinco anos de experiência em gestão de projetos.', ph: 'x:gestión|ll:proyectos|vow:tengo,cinco', a: 'Cuéntame un poco sobre ti.' },
      { t: 'Trabalho em equipe', c: 'Pergunta comportamental', s: 'Siempre resuelvo los conflictos con diálogo y respeto.', tr: 'Sempre resolvo os conflitos com diálogo e respeito.', ph: 'rr:resuelvo,respeto|ti:diálogo|bv:resuelvo', a: '¿Cómo manejas los conflictos en el equipo?' },
      { t: 'Perguntas finais', c: 'Encerramento', s: '¿Cuáles serían mis principales desafíos en este puesto?', tr: 'Quais seriam meus principais desafios neste cargo?', ph: 'ti:desafíos|vow:este,puesto|lfin:principales', a: '¿Tienes alguna pregunta para nosotros?' }
    ],
    health: [
      { t: 'Queixa principal', c: 'Anamnese', s: '¿Dónde le duele y desde cuándo tiene el dolor?', tr: 'Onde dói e desde quando o senhor tem a dor?', ph: 'ti:tiene|lfin:el,dolor|vow:dónde,desde', a: 'Doctora, no me siento bien desde hace días.' },
      { t: 'Exame físico', c: 'Ausculta', s: 'Respire hondo y aguante el aire unos segundos.', tr: 'Respire fundo e segure o ar por alguns segundos.', ph: 'rr:respire|lfin:el|vow:hondo,segundos', a: '¿Qué tengo que hacer, doctora?' },
      { t: 'Prescrição', c: 'Orientação', s: 'Tome este jarabe cada ocho horas durante cinco días.', tr: 'Tome este xarope a cada oito horas durante cinco dias.', ph: 'x:jarabe|ti:días|vow:tome,este,ocho', a: '¿Y cómo tomo el medicamento?' }
    ]
  },
  it: {
    career: [
      { t: 'Prioridades', c: 'Reunião de planejamento', s: 'Dobbiamo definire le priorità di questo trimestre.', tr: 'Precisamos definir as prioridades deste trimestre.', ph: 'gem:dobbiamo|vfin:definire,questo,trimestre|r:priorità,trimestre', a: 'Su cosa ci concentriamo questo trimestre?' },
      { t: 'Prazos', c: 'Negociação', s: 'Possiamo anticipare la consegna di una settimana.', tr: 'Podemos antecipar a entrega em uma semana.', ph: 'gem:possiamo,settimana|gn:consegna|vfin:anticipare', a: 'Il cliente è preoccupato per la scadenza.' },
      { t: 'Encerramento', c: 'Fim de reunião', s: 'Prima di chiudere, riassumiamo i punti principali.', tr: 'Antes de encerrar, vamos resumir os pontos principais.', ph: 'gem:riassumiamo|vfin:chiudere,prima|r:riassumiamo', a: "C'è altro prima di chiudere?" }
    ],
    travel: [
      { t: 'Hospedagem', c: 'Check-in no hotel', s: 'Ho prenotato una camera doppia per tre notti.', tr: 'Reservei um quarto duplo para três noites.', ph: 'gem:doppia,notti|vfin:camera,notti|r:prenotato,tre', a: 'Buonasera! Ha una prenotazione?' },
      { t: 'Informações', c: 'Na estação', s: 'Scusi, a che ora parte il treno per Firenze?', tr: 'Com licença, a que horas sai o trem para Florença?', ph: 'z:Firenze|r:ora,treno|vfin:parte,Firenze', a: 'Posso aiutarla?' },
      { t: 'No restaurante', c: 'Pedido', s: "Vorrei una pizza margherita e un bicchiere d'acqua.", tr: 'Eu queria uma pizza margherita e um copo de água.', ph: 'gem:vorrei,bicchiere|z:pizza|r:vorrei', a: 'Cosa le porto?' }
    ],
    daily: [
      { t: 'Apresentação', c: 'Encontro casual', s: 'Piacere, mi chiamo Luca e abito a San Paolo.', tr: 'Prazer, me chamo Luca e moro em São Paulo.', ph: 'vfin:piacere,chiamo,abito|r:piacere', a: 'Ciao! Come ti chiami?' },
      { t: 'Família', c: 'Conversa', s: 'Mio figlio ha sette anni e gli piace molto il calcio.', tr: 'Meu filho tem sete anos e gosta muito de futebol.', ph: 'gli:figlio,gli|gem:sette,anni|vfin:sette,molto', a: 'Hai figli?' },
      { t: 'Planos', c: 'Convite', s: 'Domani andiamo insieme a vedere la partita?', tr: 'Amanhã vamos juntos ver o jogo?', ph: 'vfin:insieme,vedere|r:partita', a: 'Che fai domani?' }
    ],
    interviews: [
      { t: 'Pitch pessoal', c: 'Abertura', s: 'Ho cinque anni di esperienza nella gestione di progetti.', tr: 'Tenho cinco anos de experiência em gestão de projetos.', ph: 'gem:anni,nella,progetti|vfin:cinque,gestione', a: "Mi parli un po' di lei." },
      { t: 'Pontos fortes', c: 'Pergunta comportamental', s: 'Sono una persona organizzata e lavoro bene in squadra.', tr: 'Sou uma pessoa organizada e trabalho bem em equipe.', ph: 'z:organizzata|gem:organizzata|vfin:persona,bene,sono', a: 'Quali sono i suoi punti di forza?' },
      { t: 'Perguntas finais', c: 'Encerramento', s: 'Quali sono le prossime tappe del processo di selezione?', tr: 'Quais são as próximas etapas do processo seletivo?', ph: 'gem:prossime,tappe,processo|z:selezione|vfin:prossime,selezione', a: 'Ha qualche domanda per noi?' }
    ],
    health: [
      { t: 'Queixa principal', c: 'Anamnese', s: 'Dove le fa male e da quanto tempo?', tr: 'Onde dói e há quanto tempo?', ph: 'vfin:dove,male,tempo', a: 'Dottore, non mi sento bene.' },
      { t: 'Exame físico', c: 'Ausculta', s: 'Faccia un respiro profondo e trattenga il fiato.', tr: 'Respire fundo e segure o ar.', ph: 'gem:faccia,trattenga|r:respiro,profondo|vfin:profondo', a: 'Cosa devo fare adesso?' },
      { t: 'Prescrição', c: 'Orientação', s: 'Prenda questa medicina due volte al giorno dopo i pasti.', tr: 'Tome este remédio duas vezes ao dia depois das refeições.', ph: 'vfin:prenda,questa,volte,dopo|r:prenda,giorno', a: 'E come devo prendere la medicina?' }
    ]
  },
  de: {
    career: [
      { t: 'Prioridades', c: 'Reunião de planejamento', s: 'Wir müssen die Prioritäten für dieses Quartal festlegen.', tr: 'Precisamos definir as prioridades para este trimestre.', ph: 'ue:müssen,für|r:wir,für', a: 'Worauf konzentrieren wir uns in diesem Quartal?' },
      { t: 'Prazos', c: 'Negociação', s: 'Wir können die Lieferung um eine Woche vorziehen.', tr: 'Podemos antecipar a entrega em uma semana.', ph: 'oe:können|z:vorziehen|long:Lieferung', a: 'Der Kunde macht sich Sorgen wegen der Frist.' },
      { t: 'Encerramento', c: 'Fim de reunião', s: 'Bevor wir schließen, fassen wir die wichtigsten Punkte zusammen.', tr: 'Antes de encerrar, vamos resumir os pontos mais importantes.', ph: 'ich:wichtigsten|z:zusammen|r:bevor,wir', a: 'Gibt es noch etwas, bevor wir aufhören?' }
    ],
    travel: [
      { t: 'Hospedagem', c: 'Check-in', s: 'Ich habe ein Zimmer für drei Nächte reserviert.', tr: 'Reservei um quarto para três noites.', ph: 'ich:ich,Nächte|z:Zimmer|ue:für', a: 'Guten Abend! Haben Sie eine Reservierung?' },
      { t: 'Informações', c: 'Na estação', s: 'Entschuldigung, wann fährt der nächste Zug nach Berlin?', tr: 'Com licença, quando sai o próximo trem para Berlim?', ph: 'ach:nach|ich:nächste|z:Zug|fin:Zug', a: 'Kann ich Ihnen helfen?' },
      { t: 'No restaurante', c: 'Pedido', s: 'Ich hätte gern das Tagesgericht und ein Wasser, bitte.', tr: 'Eu gostaria do prato do dia e uma água, por favor.', ph: 'ich:ich,Tagesgericht|r:Wasser,gern|fin:und', a: 'Was darf es sein?' }
    ],
    daily: [
      { t: 'Apresentação', c: 'Encontro casual', s: 'Freut mich, ich heiße Paula und wohne in São Paulo.', tr: 'Prazer, me chamo Paula e moro em São Paulo.', ph: 'ich:mich,ich|long:wohne|r:freut', a: 'Hallo! Wie heißt du?' },
      { t: 'Família', c: 'Conversa', s: 'Mein Bruder wohnt in München und arbeitet als Arzt.', tr: 'Meu irmão mora em Munique e trabalha como médico.', ph: 'ue:München|ich:München|z:Arzt|r:Bruder', a: 'Hast du Geschwister?' },
      { t: 'Planos', c: 'Convite', s: 'Hast du am Wochenende Lust auf einen Ausflug?', tr: 'Você está a fim de fazer um passeio no fim de semana?', ph: 'ach:Wochenende|fin:Ausflug', a: 'Was machst du am Wochenende?' }
    ],
    interviews: [
      { t: 'Pitch pessoal', c: 'Abertura', s: 'Ich habe fünf Jahre Erfahrung im Projektmanagement.', tr: 'Tenho cinco anos de experiência em gestão de projetos.', ph: 'ich:ich|ue:fünf|long:Jahre|r:Erfahrung', a: 'Erzählen Sie mir bitte etwas über sich.' },
      { t: 'Pontos fortes', c: 'Pergunta comportamental', s: 'Ich arbeite gern im Team und löse Probleme zuverlässig.', tr: 'Gosto de trabalhar em equipe e resolvo problemas com confiabilidade.', ph: 'oe:löse|z:zuverlässig|ich:ich,zuverlässig|r:arbeite,gern', a: 'Was sind Ihre Stärken?' },
      { t: 'Perguntas finais', c: 'Encerramento', s: 'Wie sieht ein typischer Arbeitstag in diesem Team aus?', tr: 'Como é um dia de trabalho típico nesta equipe?', ph: 'ue:typischer|fin:Arbeitstag|long:sieht', a: 'Haben Sie noch Fragen an uns?' }
    ],
    health: [
      { t: 'Queixa principal', c: 'Anamnese', s: 'Wo tut es weh, und seit wann haben Sie Schmerzen?', tr: 'Onde dói e desde quando o senhor sente dores?', ph: 'z:Schmerzen|long:wo,weh', a: 'Guten Tag, Frau Doktor. Mir geht es nicht gut.' },
      { t: 'Exame físico', c: 'Ausculta', s: 'Atmen Sie bitte tief ein und halten Sie die Luft an.', tr: 'Por favor, respire fundo e segure o ar.', ph: 'long:tief|fin:und', a: 'Was soll ich jetzt machen?' },
      { t: 'Prescrição', c: 'Orientação', s: 'Nehmen Sie das Medikament zweimal täglich nach dem Essen.', tr: 'Tome o medicamento duas vezes ao dia após as refeições.', ph: 'z:zweimal|ach:nach|ich:täglich|long:nehmen', a: 'Wie soll ich das Medikament nehmen?' }
    ]
  },
  zh: {
    career: [
      { t: 'Prioridades', c: 'Reunião de planejamento', s: '我们先讨论最重要的问题。', py: 'wǒ men xiān tǎo lùn zuì zhòng yào de wèn tí', tr: 'Vamos discutir primeiro as questões mais importantes.', ph: 't3:我,讨|retro:重|alv:先|t4:最,要', a: '这个季度我们重点做什么？' },
      { t: 'Prazos', c: 'Negociação', s: '我们可以提前一周交货。', py: 'wǒ men kě yǐ tí qián yì zhōu jiāo huò', tr: 'Podemos antecipar a entrega em uma semana.', ph: 't3:可,以|alv:前,交|retro:周|asp:提', a: '客户很担心交货时间。' },
      { t: 'Encerramento', c: 'Fim de reunião', s: '会议结束前，我们总结一下。', py: 'huì yì jié shù qián wǒ men zǒng jié yí xià', tr: 'Antes de terminar a reunião, vamos resumir.', ph: 't2:结|retro:束|alv:前,下|t3:我,总', a: '结束之前还有别的事吗？' }
    ],
    travel: [
      { t: 'Imigração', c: 'Controle de passaportes', s: '我在这里住五天。', py: 'wǒ zài zhè lǐ zhù wǔ tiān', tr: 'Vou ficar aqui cinco dias.', ph: 'retro:这,住|t3:我,五|asp:天', a: '你要在这里待多久？' },
      { t: 'Pedindo informações', c: 'Na rua', s: '请问，去机场怎么走？', py: 'qǐng wèn qù jī chǎng zěn me zǒu', tr: 'Com licença, como chego ao aeroporto?', ph: 'alv:请,去,机|retro:场|t3:请,怎,走', a: '你好，需要帮忙吗？' },
      { t: 'Hospedagem', c: 'Check-in no hotel', s: '我想要一个安静的房间。', py: 'wǒ xiǎng yào yí gè ān jìng de fáng jiān', tr: 'Eu queria um quarto silencioso.', ph: 'alv:想,静,间|nasal:静,房,间|t3:我,想', a: '您的房间还满意吗？' }
    ],
    daily: [
      { t: 'Apresentação', c: 'Encontro casual', s: '很高兴认识你。', py: 'hěn gāo xìng rèn shi nǐ', tr: 'Muito prazer em conhecer você.', ph: 'retro:认,识|alv:兴|t3:很,你|nasal:兴', a: '你好！我叫梅。你叫什么名字？' },
      { t: 'Planos', c: 'Convite', s: '周末你想做什么？', py: 'zhōu mò nǐ xiǎng zuò shén me', tr: 'O que você quer fazer no fim de semana?', ph: 'retro:周,什|t3:你,想|alv:想', a: '这个周末我有空。' },
      { t: 'Refeição', c: 'Convite', s: '我们一起去吃饭吧。', py: 'wǒ men yì qǐ qù chī fàn ba', tr: 'Vamos comer juntos.', ph: 'alv:起,去|retro:吃|t4:去,饭', a: '你饿了吗？' }
    ],
    interviews: [
      { t: 'Pitch pessoal', c: 'Abertura', s: '我有五年的项目管理经验。', py: 'wǒ yǒu wǔ nián de xiàng mù guǎn lǐ jīng yàn', tr: 'Tenho cinco anos de experiência em gestão de projetos.', ph: 't3:我,有,五,管,理|alv:项,经|nasal:项,经', a: '请简单介绍一下你自己。' },
      { t: 'Pontos fortes', c: 'Pergunta comportamental', s: '我善于沟通和解决问题。', py: 'wǒ shàn yú gōu tōng hé jiě jué wèn tí', tr: 'Sou bom em comunicação e em resolver problemas.', ph: 'retro:善|ue:于,决|asp:通,题|alv:解,决', a: '你的优点是什么？' },
      { t: 'Perguntas finais', c: 'Encerramento', s: '这个职位最重要的是什么？', py: 'zhè ge zhí wèi zuì zhòng yào de shì shén me', tr: 'O que é mais importante neste cargo?', ph: 'retro:这,职,重,是,什|t4:位,最', a: '你有什么问题要问我们吗？' }
    ],
    health: [
      { t: 'Queixa principal', c: 'Anamnese', s: '你哪里不舒服？', py: 'nǐ nǎ lǐ bù shū fu', tr: 'Onde você está se sentindo mal?', ph: 't3:你,哪,里|retro:舒|t4:不', a: '医生，我这两天不太舒服。' },
      { t: 'Duração', c: 'Anamnese', s: '疼了几天了？', py: 'téng le jǐ tiān le', tr: 'Há quantos dias está doendo?', ph: 't2:疼|asp:疼,天|alv:几|nasal:疼', a: '我肚子疼。' },
      { t: 'Prescrição', c: 'Orientação', s: '请每天吃两次药。', py: 'qǐng měi tiān chī liǎng cì yào', tr: 'Tome o remédio duas vezes por dia, por favor.', ph: 'alv:请|retro:吃|nasal:两|t3:请,每,两|asp:次,天', a: '这个药怎么吃？' }
    ]
  },
  gn: {
    career: [
      { t: 'Abertura da reunião', c: 'Equipe de trabalho', s: "Ko'ẽ porã opavavépe. Ñañepyrũta ñamba'apo.", tr: 'Bom dia a todos. Vamos começar a trabalhar.', ph: "puso:Ko'ẽ,ñamba'apo|nasal:Ko'ẽ,porã,Ñañepyrũta|mb:ñamba'apo", a: "Mba'éichapa peime?" },
      { t: 'Remarcar', c: 'Agenda', s: "Ndaikatúi ko'ãga, ikatu ko'ẽrõ?", tr: 'Não posso agora, pode ser amanhã?', ph: "mb:Ndaikatúi|puso:ko'ãga,ko'ẽrõ|nasal:ko'ãga,ko'ẽrõ|stress:ikatu", a: "Ikatúpa jajotopa ko'ãga?" },
      { t: 'Pedir repetição', c: 'Reunião', s: "Ndaikũmbýi. Ikatúpa ere jey mbeguekatu?", tr: 'Não entendi. Pode repetir devagar?', ph: 'nasal:Ndaikũmbýi|mb:Ndaikũmbýi,mbeguekatu|stress:mbeguekatu', a: 'Reikũmbýpa?' }
    ],
    travel: [
      { t: 'Localização', c: 'Rodoviária', s: 'Mamópa oĩ pe terminal?', tr: 'Onde fica o terminal?', ph: 'nasal:oĩ|stress:Mamópa', a: "Mba'épa reheka?" },
      { t: 'No mercado', c: 'Compra', s: "Mboýpa ovale ko tembi'u?", tr: 'Quanto custa esta comida?', ph: "mb:Mboýpa,tembi'u|puso:tembi'u|y:Mboýpa", a: "Mba'épa reipota?" },
      { t: 'Despedida', c: 'Hospedagem', s: "Aguyjevete, jajotopata ko'ẽrõ.", tr: 'Muito obrigado, nos vemos amanhã.', ph: "puso:ko'ẽrõ|nasal:ko'ẽrõ|stress:Aguyjevete,jajotopata", a: 'Iporãma, jaha!' }
    ],
    daily: [
      { t: 'Cumprimento', c: 'Encontro casual', s: "Iporã, aguyje. Ha nde, mba'éichapa reiko?", tr: 'Bem, obrigado. E você, como vai?', ph: "puso:mba'éichapa|nasal:Iporã|stress:aguyje", a: "Mba'éichapa reiko?" },
      { t: 'Apresentação', c: 'Conhecendo alguém', s: 'Che réra Pedro ha aiko Asunción-pe.', tr: 'Meu nome é Pedro e moro em Assunção.', ph: 'ch:Che|stress:aiko', a: "Mba'éichapa nde réra?" },
      { t: 'Convite', c: 'Refeição', s: "Jaha jakaru oñondive ko'ãga.", tr: 'Vamos comer juntos agora.', ph: "nasal:oñondive,ko'ãga|puso:ko'ãga|stress:jakaru", a: 'Rekarúma piko?' }
    ],
    interviews: [
      { t: 'Profissão', c: 'Abertura', s: "Che mbo'ehára ha amba'apo peteĩ mbo'ehaópe.", tr: 'Sou professor e trabalho em uma escola.', ph: "mb:mbo'ehára,amba'apo,mbo'ehaópe|puso:mbo'ehára,amba'apo|nasal:peteĩ", a: "Mba'e rejapo?" },
      { t: 'Idiomas', c: 'Competências', s: "Añe'ẽ avañe'ẽ ha karai ñe'ẽ.", tr: 'Falo guarani e espanhol.', ph: "nasal:Añe'ẽ,avañe'ẽ,ñe'ẽ|puso:Añe'ẽ,avañe'ẽ,ñe'ẽ", a: "Mba'e ñe'ẽ piko reikuaa?" },
      { t: 'Motivação', c: 'Fechamento', s: "Amba'apose pende ndive.", tr: 'Quero trabalhar com vocês.', ph: "mb:Amba'apose,ndive|puso:Amba'apose|stress:ndive", a: "Mba'ére piko reju ko'ápe?" }
    ],
    health: [
      { t: 'Queixa principal', c: 'Anamnese', s: 'Mamópa nderasy? Ehechaukamína chéve.', tr: 'Onde dói? Mostre para mim, por favor.', ph: 'mb:nderasy|y:nderasy|ch:chéve|stress:Mamópa', a: 'Che rasy ha che akã rasy.' },
      { t: 'Duração', c: 'Anamnese', s: 'Mboy ára guivépa nderasy?', tr: 'Há quantos dias você está doente?', ph: 'mb:Mboy,nderasy|y:Mboy,nderasy|stress:guivépa', a: 'Che akã rasy ha che rete hakú.' },
      { t: 'Prescrição', c: 'Orientação', s: "Eho'u ko pohã mokõi jey ára ñavõ.", tr: 'Tome este remédio duas vezes por dia.', ph: "puso:Eho'u|nasal:pohã,mokõi,ñavõ", a: "Mba'éichapa aho'úta ko pohã?" }
    ]
  }
};

/* Fonemas-alvo por idioma: ipa, nome, como articular, erro típico de lusófono,
   palavras de exemplo, frase de reforço e pares mínimos para treino perceptivo */
const PHONEMES = {
  en: {
    th: { ipa: 'θ', name: 'TH surdo', tip: 'Ponha a ponta da língua levemente entre os dentes e sopre um ar contínuo, sem vibrar a garganta.', err: 'Trocar por /t/, /f/ ou /s/: “tink”, “fink”, “sink”.', words: ['think', 'three', 'through', 'thanks', 'health'], drill: 'I think three thoughtful thoughts every Thursday.', pairs: [['think', 'sink'], ['three', 'tree'], ['thank', 'tank'], ['mouth', 'mouse'], ['path', 'pass']] },
    dh: { ipa: 'ð', name: 'TH sonoro', tip: 'Mesma posição do TH surdo, mas com a garganta vibrando, como um “z” com a língua entre os dentes.', err: 'Trocar por /d/: “dis”, “dey”, “mudder”.', words: ['the', 'this', 'they', 'mother', 'whether'], drill: 'They gathered their things together with their mother.', pairs: [['they', 'day'], ['though', 'dough'], ['then', 'den'], ['breathe', 'breed']] },
    ae: { ipa: 'æ', name: 'A aberto anterior', tip: 'Abra bem a boca como para “á”, mas empurre a língua para a frente e estique os lábios: fica entre “é” e “á”.', err: 'Fechar em “é”: bad soa como bed.', words: ['actually', 'back', 'have', 'plan', 'asked'], drill: 'The happy cat sat back on the black mat.', pairs: [['bad', 'bed'], ['man', 'men'], ['sat', 'set'], ['had', 'head']] },
    ih: { ipa: 'ɪ', name: 'I curto e relaxado', tip: 'Língua um pouco mais baixa e relaxada que no “i” português, e bem curto.', err: 'Alongar como “ii”: ship vira sheep.', words: ['ticket', 'review', 'this', 'live', 'sit'], drill: 'This big ship will sit in it.', pairs: [['ship', 'sheep'], ['live', 'leave'], ['sit', 'seat'], ['fill', 'feel']] },
    r: { ipa: 'ɹ', name: 'R aproximante', tip: 'Curve a ponta da língua para trás sem tocar o céu da boca e arredonde um pouco os lábios. Nada de vibrar ou raspar na garganta.', err: 'Usar o “r” carioca de garganta ou o “r” batido de “caro”.', words: ['really', 'return', 'room', 'career', 'priorities'], drill: 'Rachel rarely reads really long reports.', pairs: [['right', 'light'], ['rice', 'lice'], ['road', 'load'], ['grass', 'glass']] },
    h: { ipa: 'h', name: 'H aspirado', tip: 'É só um sopro de ar leve, sem atrito na garganta. E não deixe de pronunciá-lo.', err: 'Omitir (hair soa como air) ou raspar como “rr”.', words: ['higher', 'hold', 'hurt', 'help', 'hotel'], drill: 'Harry hopes his hotel has hot water.', pairs: [['hair', 'air'], ['heat', 'eat'], ['hand', 'and'], ['hold', 'old']] },
    uh: { ipa: 'ʌ', name: 'A central curto', tip: 'Boca semiaberta, língua relaxada no centro, som curto como o “â” de “cama”, sem nasalizar.', err: 'Abrir demais em “á” ou arredondar em “ó”.', words: ['luggage', 'does', 'up', 'some', 'cup'], drill: 'Come up for some fun in the sun.', pairs: [['cup', 'cap'], ['luck', 'lock'], ['hut', 'hat'], ['but', 'bat']] },
    fin: { ipa: '-C', name: 'Consoante final', tip: 'Termine a palavra na consoante: segure o fechamento da boca e não solte nenhuma vogal depois.', err: 'Acrescentar “i”: worki, bigi, Facebooki.', words: ['booked', 'start', 'wrap', 'next', 'week'], drill: 'Bob kept his laptop and big black bag at work.', pairs: [] },
    dl: { ipa: 'ɫ', name: 'L escuro final', tip: 'No fim da sílaba, mantenha a ponta da língua nos alvéolos e eleve o fundo da língua. Não transforme em “u”.', err: 'Vocalizar: hotel vira “hoteu”, school vira “skuu”.', words: ['schedule', 'local', 'hold', 'call', 'well'], drill: 'Bill will call the hotel at all costs.', pairs: [] },
    schwa: { ipa: 'ə', name: 'Vogal reduzida', tip: 'Sílabas átonas viram um som neutro e curto. Concentre a força na sílaba tônica.', err: 'Pronunciar todas as vogais “cheias”, deixando o ritmo silabado.', words: ['to', 'success', 'about', 'banana', 'the'], drill: 'A banana and a coffee for the doctor.', pairs: [] }
  },
  es: {
    rr: { ipa: 'r', name: 'R vibrante múltiplo', tip: 'No “rr” e no “r” inicial, a ponta da língua vibra várias vezes atrás dos dentes de cima. Nunca use o “r” de garganta.', err: 'Usar o “r” carioca: perro soa “pehho”.', words: ['perro', 'arroz', 'Río', 'repasemos', 'respeto'], drill: 'El perro de Rosa corre rápido por la carretera.', pairs: [['pero', 'perro'], ['caro', 'carro'], ['cero', 'cerro'], ['coro', 'corro']] },
    x: { ipa: 'x', name: 'Jota', tip: 'Atrito áspero no fundo da boca, como um pigarro suave. Vale para “j” e para “g” antes de “e/i”.', err: 'Usar o “j” português: jugo soa “jugo” brasileiro.', words: ['jugo', 'trabajamos', 'gestión', 'jarabe', 'naranja'], drill: 'Julia trabaja en el jardín con su hijo Jorge.', pairs: [['caja', 'casa'], ['jota', 'gota'], ['hijo', 'hilo']] },
    vow: { ipa: 'e o', name: 'Vogais puras', tip: 'O espanhol só tem 5 vogais, todas médias e orais. Não abra “é/ó” e não nasalize antes de m ou n.', err: 'Nasalizar: mano vira “mãno”; abrir “o” como em “avó”.', words: ['tenemos', 'antes', 'domingo', 'mañana', 'este'], drill: 'Ana come manzanas en la mañana con Manuel.', pairs: [['peso', 'piso'], ['mesa', 'misa']] },
    ti: { ipa: 't d', name: 'T e D sem chiar', tip: 'Antes de “i” e “e”, o “t” e o “d” continuam secos, com a língua nos dentes.', err: 'Chiar como no português: tiene vira “tchiene”, días vira “djías”.', words: ['tiene', 'días', 'decidir', 'diálogo', 'tiempo'], drill: 'Tienes tiempo de decidir el día de partida.', pairs: [] },
    ll: { ipa: 'ʝ', name: 'LL e Y', tip: 'Soam como um “i” consonantal forte, quase um “dj” suave. No Rio da Prata viram “ch/j” chiados.', err: 'Usar o “lh” português: calle vira “calhe”.', words: ['llamo', 'calle', 'ya', 'proyectos', 'llego'], drill: 'Yo llamo a la llave amarilla de la calle.', pairs: [] },
    lfin: { ipa: '-l', name: 'L final', tip: 'O “l” no fim da sílaba é claro: ponta da língua nos alvéolos.', err: 'Vocalizar em “u”: Brasil vira “Brasiu”, el vira “eu”.', words: ['el', 'al', 'dolor', 'papel', 'hotel'], drill: 'El papel del hotel está en el portal.', pairs: [] },
    bv: { ipa: 'b β', name: 'B e V iguais', tip: '“v” e “b” soam igual: os lábios se aproximam. Entre vogais, quase não se tocam.', err: 'Pronunciar “v” com os dentes no lábio, como em português.', words: ['vivo', 'verduras', 'verdad', 'resuelvo', 'vamos'], drill: 'Vamos a ver la vida en Valencia.', pairs: [] }
  },
  it: {
    gem: { ipa: 'Cː', name: 'Consoantes duplas', tip: 'Segure a consoante dupla por mais tempo e apoie na sílaba anterior: fat-to, pal-la.', err: 'Pronunciar como simples: fatto soa como fato.', words: ['settimana', 'doppia', 'notti', 'anni', 'faccia'], drill: 'Abbiamo fatto una bella passeggiata sotto il sole.', pairs: [['fato', 'fatto'], ['pala', 'palla'], ['nono', 'nonno'], ['sete', 'sette'], ['caro', 'carro']] },
    gli: { ipa: 'ʎ', name: 'GLI', tip: 'Dorso da língua bem colado no céu da boca, contato longo e tenso.', err: 'Trocar por “li” ou por um “lh” frouxo.', words: ['figlio', 'gli', 'famiglia', 'voglio', 'meglio'], drill: 'Mio figlio vuole sbagliare meno.', pairs: [['figlio', 'filo']] },
    gn: { ipa: 'ɲ', name: 'GN', tip: 'Parecido com o “nh”, mas mais tenso e sempre longo.', err: 'Nasalizar a vogal anterior em vez de fazer a consoante.', words: ['consegna', 'signore', 'sogno', 'giugno', 'campagna'], drill: 'Il signore sogna la campagna in giugno.', pairs: [] },
    z: { ipa: 'ts dz', name: 'Z africado', tip: 'O “z” italiano é “t+s” (pizza = pittsa) ou “d+z” (zero = dzero).', err: 'Usar o “z” português de “zebra”.', words: ['pizza', 'Firenze', 'selezione', 'organizzata', 'piazza'], drill: 'La ragazza mangia la pizza in piazza.', pairs: [] },
    vfin: { ipa: '-e -o', name: 'Vogais finais plenas', tip: '“e” final é /e/ e “o” final é /o/. Nunca reduza para “i” ou “u”.', err: 'Dizer “setchi” para sette, “moltu” para molto.', words: ['sette', 'molto', 'notte', 'vedere', 'dove'], drill: 'Ogni notte leggo sette pagine.', pairs: [] },
    r: { ipa: 'r', name: 'R alveolar', tip: 'O “r” é sempre na ponta da língua: batido entre vogais e vibrante no início ou dobrado.', err: 'Usar o “r” de garganta.', words: ['priorità', 'treno', 'respiro', 'ora', 'vorrei'], drill: 'Roberto arriva a Roma per Ferragosto.', pairs: [] }
  },
  de: {
    ich: { ipa: 'ç', name: 'Ich-Laut', tip: 'Língua na posição de “i” e sopre o ar entre o meio da língua e o céu da boca, como um gato chiando de leve.', err: 'Dizer “isch” ou “ikh”.', words: ['ich', 'mich', 'nicht', 'täglich', 'Nächte'], drill: 'Ich möchte nicht sprechen, sondern lächeln.', pairs: [['Kirche', 'Kirsche'], ['mich', 'misch'], ['Fichte', 'fischte']] },
    ach: { ipa: 'x', name: 'Ach-Laut', tip: 'Depois de a, o, u: atrito áspero no fundo da boca, parecido com o “rr” carioca, mas mais atrás.', err: 'Trocar por “k” ou por um “r” fraco.', words: ['nach', 'Wochenende', 'Buch', 'acht', 'machen'], drill: 'Nach acht Wochen suchen wir das Buch noch.', pairs: [['Nacht', 'nackt'], ['lachen', 'Laken']] },
    ue: { ipa: 'y', name: 'Ü', tip: 'Diga “i” e, sem mexer a língua, arredonde os lábios como para “u”.', err: 'Dizer “u” ou “i”.', words: ['für', 'müssen', 'fünf', 'München', 'Tür'], drill: 'Die Tür zur Küche ist für Müller.', pairs: [['Tür', 'Tour'], ['Mütter', 'Mutter'], ['Brüder', 'Bruder'], ['Kissen', 'küssen']] },
    oe: { ipa: 'ø', name: 'Ö', tip: 'Diga “ê” e arredonde os lábios como para “ô”.', err: 'Dizer “ô” ou “ê”.', words: ['können', 'löse', 'schön', 'hören', 'Köln'], drill: 'Die Möwe hört die schönen Töne.', pairs: [['schon', 'schön'], ['lesen', 'lösen'], ['Ofen', 'Öfen']] },
    r: { ipa: 'ʁ', name: 'R alemão', tip: 'No início, um “r” suave no fundo da garganta. No fim da sílaba (-er) vira quase um “a”.', err: 'Usar o “r” batido de “caro” ou pronunciar “-er” como “ér”.', words: ['wir', 'für', 'Bruder', 'Wasser', 'gern'], drill: 'Mein Bruder fährt immer hierher.', pairs: [] },
    long: { ipa: 'Vː', name: 'Vogais longas e curtas', tip: 'Vogal longa antes de uma consoante (Staat), curta antes de duas (Stadt). A duração muda o sentido.', err: 'Fazer todas com a mesma duração.', words: ['wohne', 'tief', 'Jahre', 'Lieferung', 'nehmen'], drill: 'Wir wohnen seit Jahren am See.', pairs: [['Staat', 'Stadt'], ['Miete', 'Mitte'], ['Ofen', 'offen'], ['bieten', 'bitten']] },
    fin: { ipa: '-p -t -k', name: 'Ensurdecimento final', tip: 'b, d, g no fim soam p, t, k: Tag = “Tak”, und = “unt”.', err: 'Vozear a final ou acrescentar vogal: “Tagui”.', words: ['Zug', 'und', 'Ausflug', 'Arbeitstag', 'Kind'], drill: 'Am Abend geht der Hund mit dem Kind zum Wald.', pairs: [] },
    z: { ipa: 'ts', name: 'Z = ts', tip: 'O “z” alemão é sempre “t+s”: Zeit = “tsait”.', err: 'Usar o “z” de “zebra”.', words: ['Zug', 'Zimmer', 'zusammen', 'zweimal', 'Schmerzen'], drill: 'Zehn Katzen sitzen zu Hause.', pairs: [] }
  },
  zh: {
    t1: { ipa: '˥', name: '1º tom: alto e plano', tip: 'Voz alta e sustentada, sem cair no fim, como uma nota cantada.', err: 'Deixar a voz cair no final, como na fala portuguesa.', words: ['先', '天', '周', '高', '机'], drill: '星期天他开车去机场。', drillPy: 'xīng qī tiān tā kāi chē qù jī chǎng', pairs: [['妈', '麻'], ['汤', '糖'], ['书', '熟']] },
    t2: { ipa: '˧˥', name: '2º tom: ascendente', tip: 'Comece no meio e suba, como numa pergunta surpresa: “é?”.', err: 'Subir pouco e soar como 1º tom.', words: ['结', '疼', '房', '什', '题'], drill: '明年同学来学习。', drillPy: 'míng nián tóng xué lái xué xí', pairs: [['麻', '马'], ['糖', '躺'], ['题', '体']] },
    t3: { ipa: '˨˩˦', name: '3º tom: baixo', tip: 'Desça bem grave. Isolado, sobe no fim; antes de outro 3º tom, vira 2º tom (sândi).', err: 'Fazer a curva completa sempre e ficar lento.', words: ['我', '你', '五', '想', '请'], drill: '我很好，你也好。', drillPy: 'wǒ hěn hǎo, nǐ yě hǎo', pairs: [['马', '骂'], ['买', '卖'], ['躺', '烫']] },
    t4: { ipa: '˥˩', name: '4º tom: descendente', tip: 'Comece alto e caia rápido e firme, como uma ordem: “Já!”.', err: 'Cair devagar ou começar baixo.', words: ['最', '去', '饭', '不', '要'], drill: '这个是最重要的事。', drillPy: 'zhè ge shì zuì zhòng yào de shì', pairs: [['骂', '妈'], ['卖', '买'], ['是', '时']] },
    retro: { ipa: 'ʂ', name: 'Retroflexas zh ch sh r', tip: 'Curve a ponta da língua para trás, atrás dos alvéolos. Diferente de z, c, s, que são planos.', err: 'Pronunciar sh como “s” ou zh como “dz”.', words: ['这', '是', '吃', '认', '重'], drill: '知识就是力量。', drillPy: 'zhī shi jiù shì lì liàng', pairs: [['四', '是'], ['资', '知'], ['三', '山'], ['擦', '插']] },
    asp: { ipa: 'pʰ', name: 'Aspiração', tip: 'p, t, k, q, ch, c saem com um sopro forte. b, d, g são surdas e sem sopro, não “vozeadas” como no português.', err: 'Não soprar no p/t/k ou vozear b/d/g.', words: ['天', '提', '通', '次', '疼'], drill: '他天天跑步。', drillPy: 'tā tiān tiān pǎo bù', pairs: [['爸', '怕'], ['肚', '兔'], ['古', '苦']] },
    alv: { ipa: 'ɕ', name: 'j q x', tip: 'Língua plana atrás dos dentes de baixo e lábios esticados. x fica entre “s” e “ch”.', err: 'Pronunciar x como “ks” e q como “k”.', words: ['想', '去', '请', '机', '先'], drill: '谢谢你请我去看戏。', drillPy: 'xiè xie nǐ qǐng wǒ qù kàn xì', pairs: [['西', '师'], ['七', '吃'], ['鸡', '知']] },
    ue: { ipa: 'y', name: 'ü', tip: 'Diga “i” e arredonde os lábios como para “u”, sem mexer a língua.', err: 'Dizer “u” ou “iu”.', words: ['于', '决', '女', '绿', '去'], drill: '女儿去旅行。', drillPy: 'nǚ ér qù lǚ xíng', pairs: [['女', '努'], ['绿', '路']] },
    nasal: { ipa: '-ŋ', name: 'Finais -n e -ng', tip: '-n fecha com a ponta da língua nos alvéolos; -ng fecha com o fundo da língua, sem soltar “g”.', err: 'Só nasalizar a vogal, como em português.', words: ['静', '房', '两', '经', '疼'], drill: '星星很亮，山上很冷。', drillPy: 'xīng xing hěn liàng, shān shàng hěn lěng', pairs: [['山', '商'], ['金', '京'], ['心', '星']] }
  },
  gn: {
    puso: { ipa: 'ʔ', name: "Puso (')", tip: 'Uma parada breve na garganta entre as vogais, como no “uh-oh”. As vogais não se juntam.', err: "Ligar as vogais: ka'a vira “kaa”.", words: ["ka'a", "ka'aru", "ko'ẽ", "mba'e", "tembi'u"], drill: "ka'a · ka'aru · ko'ẽ · mba'e · tembi'u · ñe'ẽ", pairs: [] },
    y: { ipa: 'ɨ', name: 'Vogal y', tip: 'Língua na posição de “u” e lábios esticados como em “i”. Um som fechado e central.', err: 'Pronunciar como “i”.', words: ['y', 'yvy', 'yvága', 'pytã', 'mbyja'], drill: 'y · yvy · yvága · pytã · mbyja', pairs: [] },
    nasal: { ipa: 'ã', name: 'Nasalidade', tip: 'Vogais com til saem pelo nariz, e a nasalidade se espalha pela palavra (harmonia nasal).', err: 'Tirar a nasalidade ou nasalizar só o fim.', words: ['porã', "ñe'ẽ", 'pohã', 'mitã', 'tesãi'], drill: "porã · ñe'ẽ · pohã · mitã · tesãi", pairs: [] },
    stress: { ipa: 'ˈσ', name: 'Tônica final', tip: 'Em guarani a tônica cai, em geral, na última sílaba. O acento escrito marca as exceções (ára, óga).', err: 'Acentuar a penúltima, como no português.', words: ['jagua', 'kuarahy', 'pyhare', 'mbarakaja', 'aguyje'], drill: 'jagua · kuarahy · pyhare · mbarakaja · aguyje', pairs: [] },
    mb: { ipa: 'ᵐb', name: 'mb, nd, ng', tip: 'Um único som: começa nasal e solta oral, sem vogal no meio.', err: 'Separar como “em-bo” ou omitir a nasal.', words: ["mbo'ehára", 'nde', "mba'e", 'ndaikatúi', 'mbegue'], drill: "mbo'ehára · nde · mba'e · ndaikatúi · mbegue", pairs: [] },
    ch: { ipa: 'ʃ', name: 'ch', tip: '“ch” soa como o “x” de “xícara”: che = “xê”.', err: 'Pronunciar como o “tch” de “tchau”.', words: ['che', 'chéve', 'chupe', 'chake', 'chipa'], drill: 'che · chéve · chipa · chake', pairs: [] }
  }
};

/* Números por extenso para normalizar transcrições ("5" → "five") */
const NUMWORDS = {
  en: { 2: 'two', 3: 'three', 5: 'five', 90: 'ninety', 7: 'seven', 10: 'ten', 1: 'one' },
  es: { 5: 'cinco', 8: 'ocho', 10: 'diez', 1: 'un', 2: 'dos', 3: 'tres' },
  it: { 3: 'tre', 5: 'cinque', 7: 'sette', 2: 'due', 1: 'un' },
  de: { 3: 'drei', 5: 'fünf', 2: 'zwei', 1: 'ein' },
  zh: { 1: '一', 2: '两', 5: '五', 3: '三' },
  gn: { 1: 'peteĩ', 2: 'mokõi', 3: 'mbohapy' }
};
