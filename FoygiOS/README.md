# FoygiOS — Personal Operating System

Aplicação web pessoal integrada ao portfólio original `foygi.dev`. O repositório contém o site público, o catálogo `/projects`, a aplicação privada `/foygios/`, o schema do Supabase e a configuração de publicação em Cloudflare Pages.

> **Estado da entrega:** a aplicação está implementada e executa em modo local sem dependências de runtime. A integração Supabase/Cloudflare está preparada no código e documentada, mas precisa ser ativada com as credenciais da sua conta. Não foi possível executar testes de RLS ou publicar no seu ambiente sem acesso ao seu projeto Supabase/Cloudflare.

## 1. Endereços

| Endereço | Conteúdo |
| --- | --- |
| `/` | Portfólio público baseado no site original |
| `/projects` | Catálogo dos projetos públicos |
| `/foygios/` | Área privada / dashboard |
| `/foygios/login` | Login da aplicação |
| `/api/config` | Configuração de runtime servida pela Cloudflare Pages Function |

O arquivo `_redirects` direciona as rotas da aplicação para o ponto de entrada. As rotas são utilizáveis no endereço temporário `*.pages.dev`; o domínio próprio não é necessário.

## 2. O que está incluído

### Portfólio público

- Código HTML/CSS/JS e as oito imagens originais preservados em `portfolio-original/`.
- Portfólio refeito como uma visualização alimentada por conteúdo dinâmico, mantendo textos, seções, identidade escura/roxa e projetos de referência do site fornecido.
- Editor privado para textos, estatísticas, interesses, fotografias, redes sociais, imagem principal e rodapé.
- Rascunhos, versões anteriores, restauração e publicação separada.
- Catálogo `/projects` com pesquisa, filtro de categoria e ordenação.
- Cadastro, edição, publicação/privacidade e remoção de projetos do catálogo.
- Até três posições de destaque na home; projetos privados não são destacados nem exibidos no catálogo.
- Seção pública **Awards & Recognition / Premiações**, posicionada logo abaixo de projetos e administrável pelo FoygiOS (criar, editar, remover e publicar).
- A marca mantém o desenho original: **FYG branco** e **.DEV roxo**.
- No editor de imagens, é possível escolher uma imagem que já esteja no módulo Arquivos. O sistema cria uma cópia apropriada para a mídia pública do portfólio; o arquivo pessoal original não é apagado nem alterado.

### FoygiOS

- Login por e-mail e senha Supabase, recuperação de senha e logout; cadastro público não é exposto.
- Dashboard com widgets selecionáveis, arrastáveis e redimensionáveis; cores, tema claro/escuro e modo compacto.
- Projetos com cores, status, prioridades, datas, tecnologias, cronômetro, tempo acumulado, tarefas, cronograma, materiais/custos, memórias, documentação e links.
- Tarefas com prioridade, prazo, recorrência, checklist/subtarefas e vínculo opcional com projetos.
- Calendário mensal, semanal, diário e anual com semana iniciando na segunda-feira e datas calculadas pelo calendário nativo.
- Diário/memórias com anexos e seleção dos arquivos a manter ao editar.
- Metas, hábitos e check-ins, notas de conhecimento com Markdown simples e links externos seguros.
- Arquivos com upload, download e histórico de versões do arquivo principal.
- Ideias, páginas, compras/desejos, financeiro, lazer e Home Lab.
- Cápsulas do tempo com prazo de edição e abertura. No Supabase, RLS restringe o conteúdo no servidor.
- Ciclos anuais, ano em foco, fotografias históricas importadas, retrospectiva PDF, estatísticas, mapa de atividade, revisão semanal com espaço para reflexão manual, histórico, lixeira e mapa de conexões.
- Fluxos recuperados da versão HTML antiga: filtros de tarefas (incluindo hoje e próximos sete dias), check-ins e ajuste rápido de progresso das metas, reflexões das revisões semanais, ações em massa e navegação pelas fotografias históricas anuais.
- Migração automática, aditiva e sem apagar os dados antigos de `foygios_workspace_v1` (ou `foygios_prototype_v01`) para o armazenamento da versão atual, incluindo seções dos projetos e referências aos binários antigos do IndexedDB.
- Pesquisa global com `Ctrl+K`.
- Backup ZIP com registros e anexos disponíveis, e fluxo de restauração que acrescenta dados em vez de sobrescrever a base atual.

### Exportações

- Exportação de projeto em um ZIP com um PDF consolidado e a pasta `Arquivos-do-Projeto/` com os anexos associados.
- Índice do PDF com links internos clicáveis.
- Capítulos opcionais são omitidos quando não possuem conteúdo relacionado.
- Exportação de retrospectiva anual em PDF.

## 3. Migração da versão HTML anterior

A migração é automática e ocorre no modo local no mesmo navegador/origem em que a versão antiga salvou os dados. Caso a versão antiga tenha sido usada em outro endereço/navegador, abra **Configurações → Backup e restauração → Importar backup**: a importação aceita o JSON antigo e o ZIP integral antigo (`FoygiOS-Backup/dados.json`). O ZIP integral é recomendado porque também traz imagens e outros anexos binários. A importação é aditiva e não apaga a origem. O sistema combina projetos, tarefas, eventos, entradas do diário, metas, hábitos, notas, arquivos, ideias, compras, cápsulas, lazer, transações, páginas, modelos, revisões semanais e fotografias de ciclos anuais. Seções aninhadas de projetos (registros, documentação, marcos, decisões, versões, links, memórias, custos, problemas, sessões de tempo e anexos) são preservadas como registros relacionados.

Os arquivos binários antigos permanecem no IndexedDB original até serem incluídos em backup ou enviados ao Supabase. Ao importar o ZIP integral antigo, os binários do pacote são restaurados no IndexedDB compatível; se o Supabase estiver ativo, os anexos disponíveis são enviados para o bucket privado. A migração não limpa o `localStorage` nem o IndexedDB antigo. Faça um backup antes de limpar os dados do navegador.

## 4. Tecnologias e arquitetura

- Frontend: HTML, CSS e JavaScript ES Modules sem framework ou dependências externas de runtime.
- Hospedagem: Cloudflare Pages.
- Função de configuração: Cloudflare Pages Functions (`functions/api/config.js`).
- Dados: Supabase PostgreSQL por REST API.
- Autenticação: Supabase Auth.
- Arquivos: Supabase Storage.
- Controle de acesso: Row Level Security (RLS) no banco e políticas por pasta do usuário no Storage.
- Desenvolvimento e testes: Python 3 e Node.js 20 ou superior.

O navegador recebe apenas a chave pública/anon do Supabase. **Nunca configure nem publique uma chave `service_role` no frontend, em `config.js` ou no GitHub.**

## 5. Executar localmente no Windows

### O que instalar

1. Instale o **Python 3** (marque a opção para adicionar Python ao PATH durante a instalação).
2. Instale o **Node.js 20 LTS ou superior** para executar os testes.
3. Extraia a pasta do projeto para um local simples, por exemplo `C:\Projetos\FoygiOS`.

Não é necessário executar `npm install`: o projeto não possui dependências npm de runtime.

### Iniciar o site

Abra o PowerShell dentro da pasta principal do projeto (a pasta que contém `index.html`) e execute:

```powershell
python dev-server.py
```

Se o comando `python` não for reconhecido, tente:

```powershell
py dev-server.py
```

Abra no navegador:

```text
http://127.0.0.1:4173/
```

Para entrar no sistema local, acesse **FoygiOS → Entrar no modo local** na tela de login. Na primeira abertura no mesmo navegador em que a versão HTML antiga foi utilizada, a aplicação combina os dados da chave `foygios_workspace_v1` (ou `foygios_prototype_v01`) com os dados da versão atual, sem substituir registros atuais com o mesmo ID. As referências a arquivos antigos continuam apontando para o IndexedDB `foygios_local_files_v1`; não limpe os dados do site nem o IndexedDB antigo até concluir um backup e/ou sincronizar os anexos com o Supabase. Em modo local, os registros ficam no `localStorage` daquele navegador e computador. Não há sincronização entre dispositivos, autenticação real ou proteção de dados equivalente ao Supabase. Não use esse modo como armazenamento seguro de informações sensíveis.

Para encerrar o servidor, volte ao PowerShell e pressione `Ctrl+C`.

### Executar os testes

Em outro PowerShell, na pasta principal:

```powershell
npm run check
npm test
```

## 6. Configurar o Supabase

> O Supabase é configurado pelo navegador. Você não precisa instalar o Supabase no Windows nem usar um terminal Supabase para executar o schema.

1. Crie um projeto Supabase no painel oficial.
2. Abra o projeto e entre em **SQL Editor**.
3. Abra o arquivo `supabase/schema.sql` deste repositório, copie o conteúdo inteiro, cole em uma nova consulta e execute.
4. Aguarde o resultado sem erros. O script cria tabelas, índices, funções, triggers, políticas RLS e buckets do Storage.
5. Em **Authentication → Users**, crie manualmente somente a conta que terá acesso ao FoygiOS.
6. Em **Authentication → Settings**, desative o cadastro público (*Enable sign ups*). Não deixe o sistema aberto a cadastros.
7. Mantenha a confirmação de e-mail habilitada (*Confirm email*) e configure o SMTP/serviço de e-mail do Supabase conforme o volume e as regras da conta.
8. Configure os endereços permitidos de redirecionamento de autenticação para o endereço temporário Cloudflare Pages, por exemplo `https://SEU-PROJETO.pages.dev/**`.
9. Copie a URL do projeto e a chave pública/anon da área **Project Settings → API**. Não copie a chave `service_role`.

O schema cria:

- `app_records`, `app_settings`, `audit_logs` e `profiles` para dados privados e histórico;
- `portfolio_drafts`, `portfolio_published` e `portfolio_projects` para separar rascunhos, conteúdo publicado e catálogo público;
- `time_capsules` e `time_capsule_content`, com políticas por prazo;
- buckets `private-files` (privado) e `portfolio-media` (leitura pública, escrita somente pelo proprietário).

**Atenção às imagens do portfólio:** o bucket `portfolio-media` tem leitura pública. Assim, uma imagem enviada para esse bucket pode ser acessada por URL assim que o upload termina, mesmo antes de publicar o texto do portfólio. Envie ali somente imagens que você já considera apropriadas para divulgação pública. Arquivos pessoais devem usar o bucket privado `private-files`.

As tabelas pessoais usam RLS com `owner_id = auth.uid()`. A exclusão de projetos passa pela função `delete_project_confirmed`, que exige a palavra exata `EXCLUIR` e desvincula registros filhos antes de excluir o projeto.

### Observação sobre cápsulas

O conteúdo de uma cápsula pode ser lido enquanto ainda está no prazo de edição ou depois da data de abertura. Entre esses momentos, a política RLS não retorna o conteúdo. Atualizações e inserções são recusadas pelo servidor após o prazo de edição. O modo local apenas simula esse comportamento com o relógio do dispositivo e não pode oferecer a mesma garantia.

## 7. Publicar na Cloudflare Pages pelo GitHub

1. Crie um repositório no GitHub.
2. Envie **todo o conteúdo desta pasta** para a raiz do repositório: `index.html`, `src/`, `portfolio-original/`, `images/`, `functions/`, `_redirects`, `_headers`, `supabase/` e os arquivos de documentação.
3. No painel Cloudflare, abra **Workers & Pages → Create → Pages → Connect to Git**.
4. Selecione o repositório criado.
5. Configure o projeto como site estático, sem framework. Deixe o comando de build vazio e defina o diretório de saída como `.` (raiz do repositório).
6. Salve e publique. A Cloudflare Pages detecta a pasta `functions/` na raiz para publicar `/api/config`.
7. Depois da primeira publicação, abra as configurações do projeto Pages e adicione estas variáveis em **Settings → Variables and Secrets**:

```text
SUPABASE_URL = https://SEU-PROJETO.supabase.co
SUPABASE_ANON_KEY = SUA_CHAVE_PUBLICA_ANON
```

8. Configure as variáveis tanto no ambiente Production quanto em Preview, conforme desejar, e faça um novo deploy.
9. Teste o endereço temporário fornecido pela Cloudflare. O domínio `foygi.dev` pode ser conectado depois, sem reconstruir a aplicação.

A função `/api/config` entrega essas duas variáveis ao frontend sem precisar gravar chaves no código. A chave anon é pública por definição; a proteção real depende de Auth, RLS e políticas de Storage. Não adicione `service_role` às variáveis dessa aplicação.

## 8. Atualizar o sistema

1. Faça as alterações localmente.
2. Execute `npm run check` e `npm test`.
3. Teste `python dev-server.py` no navegador.
4. Faça `git add .`, `git commit -m "Descreva a atualização"` e `git push`.
5. A Cloudflare Pages executará um novo deploy automaticamente quando conectada ao GitHub.
6. Caso altere o banco, leia e execute apenas a migração SQL correspondente no SQL Editor do Supabase. Faça backup antes de mudanças estruturais.

## 9. Variáveis e segredos

- `SUPABASE_URL`: URL pública do seu projeto Supabase.
- `SUPABASE_ANON_KEY`: chave pública/anon do Supabase.
- `.env.example`: referência para os nomes das variáveis; Cloudflare Pages utiliza Variables and Secrets no painel.
- `config.js`: valores vazios para execução estática/local; a Pages Function injeta a configuração no ambiente publicado.

Nunca comite `.env`, `.dev.vars`, tokens de sessão, senhas ou chaves administrativas. O `.gitignore` já exclui os arquivos usuais de segredo.

## 10. Relatório de testes

O relatório gerado para esta entrega está em [`docs/TEST-REPORT.md`](docs/TEST-REPORT.md). Os testes automatizados cobrem utilitários, início de semana, operações locais de registros, lixeira/restauração, confirmação de exclusão de projetos, estrutura de PDF, conteúdo do ZIP e leitura de ZIP com nomes Unicode. O teste de navegador completo, a aplicação do SQL em uma instância Supabase real e a implantação Cloudflare ainda não foram validados.

## 11. Limitações conhecidas antes de produção

Esta entrega implementa a arquitetura e os fluxos principais, mas não deve ser confundida com uma versão enterprise com todos os recursos avançados da especificação já finalizados:

1. **MFA:** há autenticação por e-mail/senha e recuperação; MFA não está ativado nem configurado nesta versão.
2. **Notificações e lembretes:** os campos e datas são armazenados, mas ainda não existe serviço agendador para enviar notificações push/e-mail em segundo plano.
3. **Revisão semanal:** a revisão anterior é gerada quando o dashboard é aberto; não existe execução agendada em background.
4. **Editor de páginas e documentos:** Markdown é simples e as estruturas personalizadas são mais básicas do que um construtor visual de blocos com tabelas, widgets e campos arrastáveis.
5. **PDFs:** os PDFs têm capa, índice e links internos, mas não incorporam automaticamente fotografias, gráficos vetoriais ou um layout editorial completo. Textos são normalizados para compatibilidade com as fontes padrão do PDF.
6. **Cronograma:** a tela apresenta tarefas em linha do tempo, mas ainda não calcula caminho crítico nem dependências avançadas entre tarefas.
7. **Gerenciamento do portfólio:** o editor permite alterar o conteúdo original e enviar imagens; estatísticas, interesses, fotos/legendas e redes sociais são editados como listas JSON, não por um editor visual campo a campo.
8. **Exclusão de arquivos:** remover um vínculo não apaga o objeto do Storage automaticamente, para evitar apagar arquivos compartilhados. A limpeza definitiva de objetos órfãos deve ser administrada separadamente.
9. **Cápsulas em backup:** conteúdo cujo prazo de edição já terminou não pode ser restaurado por importação comum, pois isso exigiria ignorar a regra de bloqueio. O backup sinaliza e omite essas cápsulas na restauração.
10. **Integrações externas:** não há monitoramento real do Home Lab, integração bancária, Objetiva, GitHub API, calendário externo ou sincronização de serviços de terceiros.
11. **Sincronização:** só fica ativa depois de conectar o Supabase. O modo local é individual por navegador.
12. **Teste de produção:** a aplicação ainda precisa ser validada com as chaves reais, regras de Auth, políticas RLS executadas no Supabase e deploy Cloudflare do seu projeto.

Consulte `docs/FEATURE-MATRIX.md` para a matriz detalhada de recursos entregues e pendências.
