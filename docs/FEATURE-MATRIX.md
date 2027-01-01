# Matriz de recursos — FoygiOS

Esta matriz distingue os fluxos que já existem no código, os recursos que funcionam com ressalvas e os que precisam de um serviço/integração adicional. “Preparado para Supabase” significa que há código e SQL no projeto; não significa que o schema já foi executado na conta Supabase do usuário.

## Base e publicação

| Recurso | Situação | Observações |
|---|---|---|
| Portfólio `/` baseado no material enviado | Implementado | Textos, seções principais, cores escuras/roxo e imagens originais incorporados; versão original preservada em `portfolio-original/`. |
| Catálogo público `/projects` | Implementado | Pesquisa, filtro, ordenação e somente projetos publicados. |
| Até três destaques | Implementado | Posições 1–3 exclusivas; item privado não pode ser destacado. |
| Admin do portfólio | Parcial | Rascunho, publicar, versões, restauração, CRUD de premiações e seleção de imagens da biblioteca do módulo Arquivos; facts/interesses/fotos/redes sociais ainda são editados como JSON em vez de formulários visuais individuais. |
| Premiações no portfólio | Implementado no escopo atual | Seção imediatamente abaixo dos projetos; criar, editar, excluir e publicar premiações com texto, organização, ano, distinção e imagem. |
| Seleção de imagens já armazenadas | Implementado no escopo atual | O editor localiza imagens no módulo Arquivos e copia o conteúdo para a biblioteca pública do portfólio sem remover o original privado. O arquivo só ficará visível publicamente após estar no bucket público e ser referenciado no conteúdo publicado. |
| Rotas `/`, `/projects`, `/foygios/`, `/foygios/login` | Implementado | SPA fallback configurado em `_redirects`. |
| Cloudflare Pages | Preparado | Arquivo Pages Function `/api/config`; deploy não foi executado na conta real. |
| Supabase Auth/Postgres/Storage | Preparado | Cliente e SQL/RLS incluídos; precisa criar projeto, executar schema e inserir URL/chave pública. |
| Cadastro público desativado | Implementado no produto | A interface não expõe cadastro; a configuração global de sign-ups deve ser desligada no painel Supabase. |
| MFA | Pendente | Não implementado. |

## Aplicação privada

| Módulo | Situação | Escopo atual / ressalvas |
|---|---|---|
| Dashboard | Parcial | Widgets podem ser adicionados/removidos, reordenados por arrastar e redimensionados; preferências persistem. Não há múltiplos dashboards independentes nem título/cor individual por widget. |
| Projetos | Parcial | CRUD, cor, status, prioridade, datas, objetivos, tags/tecnologias, cronômetro, tarefas relacionadas, cronograma básico, custos, memórias, docs, links, exportação e exclusão confirmada. Dependências críticas, versionamento completo e decisões/problemas como subtipos estruturados ainda são básicos. |
| Tarefas | Parcial | CRUD, prioridades, datas, subtarefas/checklist, tags, recorrência diária/semanal/mensal/anual e vínculo com projeto. Lembretes são armazenados, mas não enviados; recorrência não tem calendário customizado. |
| Calendário | Implementado no escopo atual | Mês/semana/dia/ano, segunda-feira como primeiro dia, cálculo nativo de datas e eventos/tarefas com datas. Não sincroniza com Google/Apple Calendar. |
| Diário e memórias | Parcial | Registros, datas, categorias, tags e anexos; sem editor multimídia dedicado para incorporar vídeo/áudio dentro do texto. |
| Metas | Parcial | Horizonte, status, progresso, etapas, ajuste rápido de progresso em incrementos de 5% e check-ins com histórico; indicadores e dependências com projetos são simples. |
| Hábitos | Parcial | Frequência, check-ins e histórico de datas; não há agendamento avançado por dias específicos nem lembretes em background. |
| Base de conhecimento | Parcial | Notas com Markdown simples, pastas, tags e links externos que abrem o endereço direto; sem backlinks/links internos bidirecionais ou editor WYSIWYG. |
| Arquivos | Parcial | Upload, pastas textuais, tags, download e versões do arquivo principal; sem visualizador universal para todos os formatos ou versionamento avançado de pastas. |
| Ideias | Implementado no escopo atual | Captura, categorias, status, links e conversão de ideia em projeto, preservando a referência quando a operação conclui. |
| Páginas próprias | Parcial | Páginas com texto Markdown/categoria/tags; construtor de blocos, tabelas e widgets customizados ainda não existe. |
| Compras e desejos | Implementado no escopo atual | Cadastro de preço, categoria, prioridade, status, data e link. |
| Financeiro | Parcial | Receitas/despesas, categorias, datas e resumo/saldo; sem importação bancária, orçamento por envelope ou conciliação. |
| Lazer | Parcial | Filmes, séries, jogos, livros, RPG, status, progresso e avaliação. |
| Cápsulas do tempo | Parcial / requer Supabase para segurança forte | Prazo de edição e abertura; o SQL/RLS restringe leitura e escrita do conteúdo no servidor. No modo local a barreira depende do relógio do dispositivo e não é inviolável. |
| Home Lab | Parcial | Inventário e documentação de equipamentos/serviços; nenhum monitoramento real é simulado. |
| Ciclos anuais | Parcial | Navegação por ano, ano atual automático, resumo por registros, criação manual de fotografias históricas e exibição de fotografias importadas; não cria snapshots imutáveis automáticos de cada ciclo. |
| Revisão semanal | Parcial | Geração e salvamento ao abrir o sistema/manual, editor de reflexão (o que foi bom, desafios e próxima semana) e exportação TXT; não roda em background enquanto o usuário está offline. |
| Estatísticas e heatmap | Parcial | Métricas agregadas e atividade por dia com base nos registros disponíveis; sem análise avançada ou exportação de gráficos vetoriais. |
| Pesquisa global / Ctrl+K | Implementado no escopo atual | Busca registros e abre o contexto correspondente. |
| Mapa de conexões | Parcial | Visualização de relações por vínculo de projeto e tags; não é um grafo livre editável. |
| Histórico global | Implementado no escopo atual | Histórico local e triggers de auditoria no SQL Supabase. |
| Modelos | Parcial | Modelos JSON para tipos selecionados; sem galeria visual de blocos. |
| Lixeira | Implementado no escopo atual | Remover/restaurar e apagar definitivamente com confirmação adicional. |
| Personalização | Parcial | Tema, cor de destaque, modo compacto, menu/widget visível, ordem e tamanho dos widgets; sem construtor completo de páginas/layouts. |

## Exportação e segurança

| Recurso | Situação | Observações |
|---|---|---|
| ZIP do projeto | Implementado no escopo atual | Pré-conferência permite selecionar capítulos e arquivos; o ZIP contém um PDF consolidado e a pasta `Arquivos-do-Projeto/`; anexos associados são copiados sem mudar os originais. |
| Índice com links internos | Implementado no escopo atual | Destinos internos no PDF gerado. |
| Omitir capítulos vazios | Implementado | Capítulos sem conteúdo não são adicionados. |
| PDF da retrospectiva | Parcial | Capa, índice e seções; ainda não inclui fotos automaticamente, gráficos elaborados ou diagramação editorial avançada. |
| Backup ZIP/restauração | Parcial | Registros e anexos recuperáveis incluídos; restauração é aditiva. Trilhas de auditoria não são reinseridas; conteúdos de cápsulas bloqueadas não são restaurados para não contornar o prazo. |
| RLS e isolamento por usuário | Preparado, não validado em conta real | SQL define políticas; precisa ser aplicado e testado no projeto Supabase real. |
| Arquivos pessoais privados | Preparado | Bucket privado e políticas por UUID do proprietário no caminho. |
| Confirmação `EXCLUIR` para projeto | Implementado no código e no SQL | A função RPC do servidor valida a palavra exata e desvincula registros associados. |
| Remoção de imagens em memórias | Parcial | O vínculo removido deixa de ser mostrado; os objetos não são eliminados automaticamente do Storage para proteger referências compartilhadas. |
| Notificações push/e-mail | Pendente | Requer um serviço de agendamento e permissões adicionais. |
| Integrações externas (banco, calendário, Home Lab, Objetiva) | Pendente | Nenhuma integração foi presumida como conectada. |

## Migração do HTML anterior

| Recurso | Situação | Observações |
|---|---|---|
| Importação de `foygios_workspace_v1` / `foygios_prototype_v01` | Implementado no escopo atual | Mescla IDs antigos com os registros atuais, sem substituir IDs já existentes. A migração é executada uma vez no mesmo navegador e deixa os dados antigos intactos. |
| Importação de backup JSON/ZIP do HTML antigo | Implementado no escopo atual | A tela de restauração reconhece o JSON antigo e o ZIP integral antigo; o ZIP restaura os anexos do IndexedDB. A importação é aditiva. |
| Seções aninhadas de projetos | Implementado no escopo atual | Registros, documentação, marcos, decisões, versões, links, memórias, custos, problemas, sessões de tempo e anexos são transformados em registros relacionados. |
| Binários do IndexedDB legado | Compatibilidade preservada | Pré-visualização, download, backup e seleção da imagem de portfólio consultam o IndexedDB `foygios_local_files_v1`; não limpar a origem antes de backup/sincronização. |
| Filtros de tarefas e metas | Implementado no escopo atual | Filtros de pendentes, hoje, próximos sete dias e concluídas; check-ins e ajuste de progresso em 5%. |

## Observação de privacidade para mídia pública

O bucket `portfolio-media` é público para permitir que o navegador dos visitantes carregue capas e fotografias do portfólio. Portanto, a URL de um arquivo enviado para esse bucket pode ser acessada antes da publicação do rascunho. Use esse bucket apenas para imagens aprovadas para divulgação. Documentos, fotos privadas e anexos pessoais devem permanecer em `private-files`.

## Preparação necessária antes de usar com dados importantes

1. Criar o projeto Supabase e executar `supabase/schema.sql` no SQL Editor.
2. Desativar o cadastro público em Supabase Auth e criar manualmente a conta autorizada.
3. Configurar `SUPABASE_URL` e `SUPABASE_ANON_KEY` na Cloudflare Pages.
4. Implantar e testar RLS/Storage, autenticação, recuperação de senha e upload na instância real.
5. Configurar backup independente do Supabase e testar uma restauração antes de armazenar dados importantes.
