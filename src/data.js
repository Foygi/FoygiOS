export const DEFAULT_PORTFOLIO = {
  brand: "FYG.DEV",
  awards: [
    { id: "award-obr", title: "OBR Medalist", organization: "Olimpíada Brasileira de Robótica", distinction: "4× medalist", description: "Recognition recorded in the original portfolio." },
    { id: "award-municipal", title: "Municipal Champion", organization: "Competitions", distinction: "3× champion", description: "Recognition recorded in the original portfolio." }
  ],
  eyebrow: "WELCOME TO FOYGI.DEV",
  firstName: "Mauricio",
  lastName: "Kappke",
  intro: "Developer, robotics enthusiast and creator from Brazil. I like building things, experimenting with technology and turning ideas into projects.",
  location: "RS, Brazil",
  facts: [
    { value: "RS, Brazil", label: "Location" },
    { value: "14", label: "Years old" },
    { value: "4×", label: "OBR medalist" },
    { value: "3×", label: "Municipal champion" }
  ],
  homeImage: "images/realMe1.jpeg",
  aboutLead: "I'm Mauricio, a young developer who enjoys learning by creating.",
  aboutParagraphs: [
    "I’m interested in programming, robotics, games and technology. Most of what I learn comes from projects: I build something, break it, figure out why it broke, and try again.",
    "Outside code, I enjoy music, guitar, games and working on creative ideas. This website is a place to show some of the things I have made and the things I am currently learning."
  ],
  interests: [
    { number: "01", title: "Programming", detail: "Python · HTML · CSS" },
    { number: "02", title: "Robotics", detail: "OBR · LEGO robotics" },
    { number: "03", title: "Creative", detail: "Games · Design · Ideas" }
  ],
  photos: [
    { src: "images/obrPhoto1.jpg", alt: "Thinking with an iPad in hand.", caption: "I'm thinking with iPad in my hands." },
    { src: "images/afubraPhoto1.jpg", alt: "Starting the robot on the Afubra map.", caption: "I'm starting the robot on the Afubra map." },
    { src: "images/obrPhoto2.jpg", alt: "Programming on the Spike App.", caption: "I'm programming on the Spike App." },
    { src: "images/afubraPhoto2.jpg", alt: "Testing and analyzing the robot.", caption: "I'm testing and analyzing the test results of my robot." }
  ],
  contactTitle: "Let's Connect",
  contactLead: "Let's build something.",
  email: "kappke.mauricio.br@gmail.com",
  socials: [
    { label: "GH", url: "https://github.com/Foygi" },
    { label: "IG", url: "https://instagram.com/kappke.mauricio" }
  ],
  footer: "Built with curiosity. © 2026 Mauricio Kappke."
};

export const DEFAULT_PUBLIC_PROJECTS = [
  {
    id: "seed-foygidev", slug: "foygi-dev", pin_order: 1, is_published: true,
    data: { name: "foygi.dev", category: "WEB", year: "2026", description: "My personal portfolio website, built from scratch with HTML, CSS and JavaScript.", image: "images/FGYdev.jpg", technologies: ["HTML", "CSS", "JavaScript"], links: [{ title: "More info", url: "https://github.com/Foygi/foygi.dev" }] }
  },
  {
    id: "seed-obr", slug: "obr-robot", pin_order: 2, is_published: true,
    data: { name: "OBR Robot", category: "ROBOTICS", year: "2026", description: "A high precision 4×4 robot project using reflection sensors and Pybricks for the OBR.", image: "images/roboOBR.jpeg", technologies: ["Pybricks", "LEGO", "Python"], links: [{ title: "More info", url: "https://github.com/Foygi/OBR2026-Gigaflops" }] }
  },
  {
    id: "seed-spaze", slug: "spaze", pin_order: 3, is_published: true,
    data: { name: "Spaze", category: "GAME", year: "2026", description: "A pixel-art puzzle game about spins and escapes in space.", image: "images/spazeImage.png", technologies: ["Game development", "Pixel art"], links: [{ title: "More info", url: "https://foygi.itch.io/jogo-sem-nome" }] }
  }
];

export const MODULES = [
  { id: "dashboard", label: "Visão geral", icon: "⌂", group: "Principal" },
  { id: "projects", label: "Projetos", icon: "▧", group: "Trabalho" },
  { id: "tasks", label: "Tarefas", icon: "✓", group: "Trabalho" },
  { id: "calendar", label: "Calendário", icon: "▦", group: "Trabalho" },
  { id: "journal", label: "Diário e memórias", icon: "◷", group: "Pessoal" },
  { id: "goals", label: "Metas", icon: "◎", group: "Pessoal" },
  { id: "habits", label: "Hábitos", icon: "↗", group: "Pessoal" },
  { id: "knowledge", label: "Conhecimento", icon: "▤", group: "Pessoal" },
  { id: "files", label: "Arquivos", icon: "▱", group: "Pessoal" },
  { id: "ideas", label: "Ideias", icon: "✳", group: "Pessoal" },
  { id: "pages", label: "Páginas próprias", icon: "▣", group: "Pessoal" },
  { id: "wishlist", label: "Compras e desejos", icon: "♡", group: "Vida" },
  { id: "finance", label: "Financeiro", icon: "＄", group: "Vida" },
  { id: "leisure", label: "Lazer", icon: "▷", group: "Vida" },
  { id: "capsules", label: "Cápsula do tempo", icon: "◉", group: "Vida" },
  { id: "homelab", label: "Home Lab", icon: "⌘", group: "Tecnologia" },
  { id: "cycles", label: "Ciclos anuais", icon: "↻", group: "Histórico" },
  { id: "retrospective", label: "Retrospectiva anual", icon: "▤", group: "Histórico" },
  { id: "activity", label: "Mapa de atividade", icon: "▦", group: "Histórico" },
  { id: "reviews", label: "Revisões semanais", icon: "▥", group: "Histórico" },
  { id: "stats", label: "Estatísticas", icon: "▥", group: "Histórico" },
  { id: "connections", label: "Mapa de conexões", icon: "⌘", group: "Histórico" },
  { id: "history", label: "Histórico global", icon: "◴", group: "Histórico" },
  { id: "archive", label: "Arquivo e ações em massa", icon: "▣", group: "Sistema" },
  { id: "trash", label: "Lixeira", icon: "♲", group: "Sistema" },
  { id: "integrations", label: "Integrações", icon: "⌁", group: "Sistema" },
  { id: "portfolio", label: "Gerenciar portfólio", icon: "◈", group: "Sistema" },
  { id: "templates", label: "Modelos", icon: "▧", group: "Sistema" },
  { id: "settings", label: "Configurações", icon: "⚙", group: "Sistema" }
];

export const ENTITY_CONFIG = {
  projects: {
    title: "Projeto", plural: "Projetos", icon: "▧", empty: "Seus projetos começam com uma ideia.",
    fields: [
      ["description", "Descrição", "textarea"], ["image", "Imagem / capa (URL)", "url"], ["category", "Categoria", "text"], ["color", "Cor do projeto", "color"],
      ["status", "Status", "select", ["Planejamento", "Em andamento", "Pausado", "Concluído", "Arquivado"]], ["custom_status", "Status personalizado (opcional)", "text"],
      ["priority", "Prioridade", "select", ["Baixa", "Normal", "Alta", "Urgente"]],
      ["start_at", "Início", "date"], ["due_at", "Previsão de conclusão", "date"],
      ["technologies", "Tecnologias (separe por vírgula)", "tags"], ["goals", "Objetivos", "textarea"], ["custom_fields", "Campos adicionais (JSON)", "json"], ["years", "Anos vinculados (separe por vírgula)", "tags"]
    ]
  },
  tasks: {
    title: "Tarefa", plural: "Tarefas", icon: "✓", empty: "Nenhuma tarefa por aqui. Aproveite para respirar.",
    fields: [["description", "Descrição", "textarea"], ["status", "Status", "select", ["A fazer", "Em andamento", "Concluída", "Adiada"]], ["priority", "Prioridade", "select", ["Baixa", "Normal", "Alta", "Urgente"]], ["start_at", "Início", "date"], ["due_at", "Prazo", "date"], ["category", "Categoria", "text"], ["tags", "Tags (separe por vírgula)", "tags"], ["recurrence", "Recorrência", "select", ["Não se repete", "Diária", "Semanal", "Mensal", "Anual"]], ["subtasks", "Checklist / subtarefas (uma por linha)", "textarea"]]
  },
  calendar: {
    title: "Evento", plural: "Eventos", icon: "▦", empty: "Seu calendário está livre.",
    fields: [["description", "Descrição", "textarea"], ["start_at", "Início", "datetime"], ["end_at", "Término", "datetime"], ["category", "Categoria", "text"], ["color", "Cor", "color"], ["recurrence", "Repetição", "select", ["Não se repete", "Diária", "Semanal", "Mensal", "Anual"]], ["reminder", "Lembrete", "select", ["Sem lembrete", "Na hora", "5 minutos antes", "30 minutos antes", "1 hora antes", "1 dia antes"]]]
  },
  journal: {
    title: "Memória", plural: "Diário e memórias", icon: "◷", empty: "Guarde aqui o que merece ser lembrado.",
    fields: [["description", "Registro", "textarea"], ["event_date", "Data", "date"], ["category", "Categoria", "text"], ["tags", "Tags (separe por vírgula)", "tags"], ["attachments", "Imagens e anexos", "files"]]
  },
  goals: {
    title: "Meta", plural: "Metas", icon: "◎", empty: "Defina algo que vale a pena perseguir.",
    fields: [["description", "Descrição", "textarea"], ["horizon", "Horizonte", "select", ["Curto prazo", "Médio prazo", "Longo prazo", "Anual"]], ["status", "Status", "select", ["Não iniciada", "Em andamento", "Concluída", "Pausada"]], ["progress", "Progresso (%)", "number"], ["start_at", "Início", "date"], ["due_at", "Prazo", "date"], ["milestones", "Etapas", "textarea"]]
  },
  habits: {
    title: "Hábito", plural: "Hábitos", icon: "↗", empty: "Pequenas ações, grandes mudanças.",
    fields: [["description", "Descrição", "textarea"], ["frequency", "Frequência", "select", ["Diário", "Dias úteis", "Semanal", "Personalizada"]], ["target", "Meta por período", "number"], ["category", "Categoria", "text"], ["active", "Ativo", "checkbox"]]
  },
  knowledge: {
    title: "Nota", plural: "Conhecimento", icon: "▤", empty: "Suas ideias e referências merecem um lugar organizado.",
    fields: [["content", "Conteúdo (Markdown)", "textarea"], ["folder", "Pasta", "text"], ["tags", "Tags (separe por vírgula)", "tags"], ["reference_url", "Link de referência", "url"]]
  },
  files: {
    title: "Arquivo", plural: "Arquivos", icon: "▱", empty: "Seus documentos aparecerão aqui.",
    fields: [["description", "Descrição", "textarea"], ["folder", "Pasta", "text"], ["tags", "Tags (separe por vírgula)", "tags"], ["file", "Selecionar arquivo", "file"]]
  },
  ideas: {
    title: "Ideia", plural: "Ideias", icon: "✳", empty: "Capture uma ideia antes que ela escape.",
    fields: [["description", "Descrição", "textarea"], ["category", "Categoria", "text"], ["status", "Status", "select", ["Nova", "Explorando", "Transformada em projeto", "Descartada"]], ["reference_url", "Link", "url"], ["attachments", "Imagens e anexos", "files"]]
  },
  pages: {
    title: "Página", plural: "Páginas próprias", icon: "▣", empty: "Crie um espaço com a estrutura que fizer sentido.",
    fields: [["description", "Descrição", "textarea"], ["content", "Conteúdo inicial (Markdown)", "textarea"], ["category", "Categoria", "text"], ["icon", "Ícone", "text"], ["tags", "Tags (separe por vírgula)", "tags"]]
  },
  wishlist: {
    title: "Desejo", plural: "Compras e desejos", icon: "♡", empty: "Guarde o que pretende comprar, sem perder de vista o orçamento.",
    fields: [["description", "Descrição", "textarea"], ["price", "Preço estimado (R$)", "number"], ["category", "Categoria", "text"], ["priority", "Prioridade", "select", ["Baixa", "Normal", "Alta"]], ["status", "Status", "select", ["Desejado", "Planejado", "Comprado", "Desistido"]], ["reference_url", "Link", "url"], ["desired_at", "Data desejada", "date"]]
  },
  finance: {
    title: "Lançamento", plural: "Financeiro", icon: "＄", empty: "Registre entradas e saídas para acompanhar seu saldo.",
    fields: [["description", "Descrição", "textarea"], ["transaction_type", "Tipo", "select", ["Despesa", "Receita"]], ["amount", "Valor (R$)", "number"], ["category", "Categoria", "text"], ["transaction_date", "Data", "date"], ["payment_method", "Forma de pagamento", "text"], ["notes", "Observações", "textarea"]]
  },
  leisure: {
    title: "Item de lazer", plural: "Lazer", icon: "▷", empty: "Filmes, jogos, livros e outras pausas bem aproveitadas.",
    fields: [["description", "Descrição", "textarea"], ["kind", "Tipo", "select", ["Filme", "Série", "Jogo", "Livro", "Leitura", "RPG", "Outro"]], ["status", "Status", "select", ["Quero conhecer", "Em andamento", "Concluído", "Abandonado"]], ["rating", "Avaliação (0–10)", "number"], ["progress", "Progresso (%)", "number"], ["reference_url", "Link", "url"], ["notes", "Anotações", "textarea"]]
  },
  homelab: {
    title: "Equipamento / serviço", plural: "Home Lab", icon: "⌘", empty: "Organize equipamentos, servidores e serviços sem simular monitoramento.",
    fields: [["description", "Descrição", "textarea"], ["kind", "Tipo", "select", ["Equipamento", "Servidor", "Serviço", "Projeto eletrônico", "Referência"]], ["status", "Status", "select", ["Planejado", "Ativo", "Em manutenção", "Desativado"]], ["address", "Endereço / IP / URL", "text"], ["maintenance_date", "Próxima manutenção", "date"], ["notes", "Documentação", "textarea"]]
  },
  cycles: {
    title: "Ciclo anual", plural: "Ciclos anuais", icon: "↻", empty: "Cada ano merece seu próprio espaço de reflexão.",
    fields: [["year", "Ano", "number"], ["description", "Tema / intenção do ano", "textarea"], ["status", "Status", "select", ["Em foco", "Encerrado"]], ["highlights", "Informações importantes", "textarea"]]
  },
  reviews: {
    title: "Revisão semanal", plural: "Revisões semanais", icon: "▥", empty: "Gere uma revisão para transformar atividade em aprendizado.",
    fields: [["week_start", "Início da semana", "date"], ["content", "Resumo", "textarea"], ["highlights", "Destaques", "textarea"], ["next_week", "Foco da próxima semana", "textarea"]]
  },
  templates: {
    title: "Modelo", plural: "Modelos", icon: "▧", empty: "Salve estruturas que deseja reutilizar.",
    fields: [["template_type", "Tipo", "select", ["Projeto", "Tarefa", "Nota", "Diário", "Documentação", "Página"]], ["description", "Estrutura / instruções", "textarea"], ["template_json", "Campos padrão (JSON)", "json"]]
  }
};

export const DEFAULT_SETTINGS = {
  theme: "dark", accent: "#a855f7", compact: false,
  widgets: ["today", "tasks", "projects", "calendar", "habits", "activity"],
  hiddenModules: [],
  dashboardTitle: "Seu espaço, do seu jeito"
};

export const WIDGETS = [
  { id: "today", title: "Hoje", description: "Data e foco do dia" },
  { id: "tasks", title: "Tarefas", description: "Pendências abertas" },
  { id: "projects", title: "Projetos", description: "Projetos ativos" },
  { id: "calendar", title: "Próximos eventos", description: "Agenda" },
  { id: "habits", title: "Hábitos", description: "Consistência" },
  { id: "activity", title: "Atividade", description: "Últimos registros" },
  { id: "goals", title: "Metas", description: "Progresso" },
  { id: "finance", title: "Saldo", description: "Resumo financeiro" }
];

ENTITY_CONFIG.materials = {
  title: "Material", plural: "Materiais e custos", icon: "◫", empty: "Nenhum material registrado neste projeto.",
  fields: [["description", "Descrição", "textarea"], ["quantity", "Quantidade", "number"], ["unit_price", "Valor unitário (R$)", "number"], ["status", "Grupo", "select", ["A comprar", "Comprado", "Em utilização"]], ["category", "Categoria", "text"], ["notes", "Observações", "textarea"]]
};
ENTITY_CONFIG.project_links = {
  title: "Link", plural: "Links", icon: "↗", empty: "Adicione links úteis para este projeto.",
  fields: [["description", "Título do link", "text"], ["url", "Endereço", "url"], ["color", "Cor do link", "color"], ["bold_words", "Palavras em negrito (separe por vírgula)", "tags"]]
};
ENTITY_CONFIG.memories = {
  title: "Memória do projeto", plural: "Memórias", icon: "◷", empty: "Registre marcos, fotos e acontecimentos do projeto.",
  fields: [["description", "Descrição", "textarea"], ["event_date", "Data", "date"], ["attachments", "Imagens e anexos", "files"], ["tags", "Tags (separe por vírgula)", "tags"]]
};
ENTITY_CONFIG.project_docs = {
  title: "Documentação", plural: "Documentação", icon: "▤", empty: "Documente decisões, problemas, soluções e etapas.",
  fields: [["content", "Conteúdo (Markdown)", "textarea"], ["category", "Tipo", "select", ["Documentação técnica", "Decisão", "Problema e solução", "Etapa", "Diário de desenvolvimento"]], ["tags", "Tags (separe por vírgula)", "tags"], ["attachments", "Anexos", "files"]]
};

ENTITY_CONFIG.project_logs = { title: "Registro de desenvolvimento", plural: "Diário do projeto", icon: "◷", empty: "Registre o que aconteceu no desenvolvimento.", fields: [["description", "Registro", "textarea"], ["event_date", "Data", "date"], ["category", "Categoria", "text"], ["attachments", "Imagens e anexos", "files"], ["tags", "Tags", "tags"]] };
ENTITY_CONFIG.project_milestones = { title: "Etapa", plural: "Etapas", icon: "◉", empty: "Divida o projeto em etapas acompanháveis.", fields: [["description", "Descrição", "textarea"], ["status", "Status", "select", ["Não iniciada", "Em andamento", "Concluída", "Bloqueada"]], ["due_at", "Prazo", "date"], ["order", "Ordem", "number"]] };
ENTITY_CONFIG.project_versions = { title: "Versão", plural: "Versões", icon: "⌁", empty: "Registre versões e releases do projeto.", fields: [["description", "Notas da versão", "textarea"], ["version", "Identificador", "text"], ["release_date", "Data", "date"], ["reference_url", "Link da versão", "url"]] };
ENTITY_CONFIG.project_decisions = { title: "Decisão", plural: "Decisões", icon: "◆", empty: "Registre decisões importantes e seus motivos.", fields: [["description", "Contexto e decisão", "textarea"], ["event_date", "Data", "date"], ["status", "Estado", "select", ["Aprovada", "Em avaliação", "Substituída"]], ["tags", "Tags", "tags"]] };
ENTITY_CONFIG.project_issues = { title: "Problema", plural: "Problemas e soluções", icon: "⚑", empty: "Acompanhe problemas, hipóteses e soluções.", fields: [["description", "Descrição do problema", "textarea"], ["solution", "Solução / investigação", "textarea"], ["status", "Status", "select", ["Aberto", "Investigando", "Resolvido", "Descartado"]], ["priority", "Prioridade", "select", ["Baixa", "Normal", "Alta", "Crítica"]], ["event_date", "Data", "date"]] };
ENTITY_CONFIG.project_files = { title: "Arquivo do projeto", plural: "Arquivos do projeto", icon: "▱", empty: "Anexe materiais e arquivos originais do projeto.", fields: [["description", "Descrição", "textarea"], ["file", "Selecionar arquivo", "file"], ["category", "Categoria", "text"], ["tags", "Tags", "tags"]] };
ENTITY_CONFIG.project_time_entries = { title: "Registro de tempo", plural: "Tempo dedicado", icon: "◴", empty: "Registre sessões de trabalho manualmente ou pelo cronômetro.", fields: [["description", "Atividade", "textarea"], ["started_at", "Início", "datetime"], ["ended_at", "Término", "datetime"], ["duration_minutes", "Duração em minutos", "number"], ["category", "Categoria", "text"]] };
