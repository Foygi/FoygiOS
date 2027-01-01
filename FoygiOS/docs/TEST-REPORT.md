# Relatório de validação — FoygiOS

**Data da execução:** 1 de janeiro de 2027  
**Ambiente:** container Linux de desenvolvimento; Node.js e Python instalados.  
**Objetivo:** registrar apenas verificações efetivamente executadas nesta entrega.

## Testes automatizados

Comando executado:

```bash
npm run check && npm test
```

Resultado: **13 testes aprovados, 0 falhas**.

1. Utilitários: slug, tags, normalização de URL e bloqueio de esquemas inseguros.
2. Calendário: início da semana na segunda-feira, inclusive transição de ano.
3. Backend Supabase: cabeçalho `Content-Type` JSON e preservação de cabeçalhos binários de upload.
4. Backend Supabase: renovação da sessão e repetição de uma requisição após HTTP 401.
5. LocalStore: criação, lixeira e restauração.
6. Exclusão de projetos: exige exatamente `EXCLUIR` e preserva registros associados removendo somente o vínculo.
7. PDF: cabeçalho, índice, link interno e omissão de capítulo sem conteúdo.
8. ZIP de projeto: exatamente um PDF, pasta `Arquivos-do-Projeto/` e um anexo recuperável.
9. Leitor ZIP: rejeita arquivo inválido.
10. ZIP: preserva nomes de arquivos Unicode.
11. Migração: combina dados antigos com registros atuais e preserva seções aninhadas de projetos, anexos legados e fotografias anuais.
12. Importação manual: mescla JSON legado com os dados atuais sem apagar a origem; binários do ZIP antigo têm rotina de restauração para o IndexedDB legado.
13. Exportação de projeto: respeita os capítulos e arquivos selecionados na pré-conferência.

O comando `npm run check` também validou a sintaxe dos módulos JavaScript e da Cloudflare Pages Function. Foi verificada a leitura do mapeamento de fotografia anual legado e o PDF consolidado de exportação respeita as seleções do usuário. Foi gerado um PDF e um ZIP de projeto de amostra; `pdfinfo` reconheceu o PDF com 3 páginas e `unzip -t` validou todas as entradas do ZIP sem erros.

## Smoke test HTTP local

O servidor local `python dev-server.py` foi iniciado e as respostas HTTP abaixo foram verificadas:

| Caminho | Resultado |
|---|---:|
| `/` | 200 |
| `/projects` | 200 |
| `/foygios/` | 200 |
| `/foygios/login` | 200 |
| `/src/main.js` | 200 |
| `/images/FGYdev.jpg` | 200 |
| `/portfolio-original/style.css` | 200 |
| `/api/config` | 200 (configuração vazia no ambiente local) |

Isso valida a entrega dos arquivos e o fallback das rotas no servidor de desenvolvimento, mas não substitui testes completos em navegador.

## Não executado / depende de credenciais ou ambiente adicional

- O SQL ainda não foi aplicado numa instância Supabase real.
- RLS, buckets, Auth, recuperação de senha e sessão não foram testados contra uma conta real.
- O deploy na Cloudflare Pages e a configuração do endereço `*.pages.dev` não foram executados na conta do usuário.
- Não foi possível confirmar um teste visual completo de ponta a ponta em navegador headless neste ambiente; a tentativa de inicialização do navegador não concluiu.
- Não foram realizados testes multiusuário, dispositivos reais, acessibilidade com leitor de tela ou carga concorrente.

## Conclusão

O código passou nas verificações automatizadas e no smoke test HTTP listados. A integração remota e a qualidade visual em navegadores reais permanecem pendentes de validação após a configuração do Supabase e a publicação da Cloudflare. Consulte `FEATURE-MATRIX.md` para as limitações funcionais conhecidas.
