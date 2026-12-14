# VIPFLIX — cópia fiel do repositório

**Não é open source para membros.** Não é para editar por aqui nem para publicar.

## Regra zero

A IA **não altera nem cria nada sem permissão**. Só executa o que foi pedido, exatamente como pedido. Qualquer outra ideia ou problema encontrado é apenas informado.

## Regra de ouro (copiar e colar)

Tudo que mudar no repositório original deve ser **copiado e colado idêntico** aqui. Control+C / Control+V, arquivo inteiro, mesmo caminho.

- Não resumir, não adaptar, não "melhorar" na cópia.
- Arquivo novo no original: colar aqui. Arquivo apagado ou renomeado no original: apagar ou renomear aqui.
- Se a IA mudar algo no projeto, a entrega é o projeto inteiro atualizado, e o original recebe o mesmo.
- Dúvida entre o original e este clone: o original vale.


## O que entra no zip

Tudo que o Git versionaria (segue o `.gitignore`). Ficam de fora só `node_modules`, builds (`.next`, `.open-next`), `.wrangler` e arquivos `.env` / `.dev.vars` com segredos, exatamente como no GitHub.

## Para a IA entender o projeto

VIPFlix: Next.js 16 + React 19 no Cloudflare Workers (OpenNext), banco Cloudflare D1 (SQLite) e arquivos/mídias no Supabase Storage.
- `src/app/` páginas e rotas de API (`api/`), painel em `src/app/config/`
- `src/components/` telas e componentes (feed, visualizador estilo Reels, chat)
- `src/lib/` regras de negócio (banco, acesso, nomes, catálogo, agentes de IA)
- `supabase/schema.sql` esquema do banco

## Armazenamento

- Banco de dados: Cloudflare D1.
- Arquivos e mídias: bucket do Supabase Storage.
- R2: **não é usado**. Fica apenas como reserva para configurações futuras.
  Não há binding ativo nem criação automática de bucket no build.
  Para usar no futuro, ative o R2 no painel da Cloudflare, crie o bucket e
  descomente o bloco `r2_buckets` no `wrangler.jsonc`.

## Rodar

```bash
npm install
npm run dev
```

Deploy: `npm run deploy`.

## Skill de trabalho da IA (obrigatório)

Skill `economia-tokens-e-entrega`. A IA deve seguir estas regras em todo o trabalho neste projeto.

## 1. Escopo e permissão (prioridade máxima)

1. Faça somente o que foi pedido. Não altere, crie, remova, renomeie, mova, reformate ou refatore nada que não esteja na solicitação.
2. Não adicione por iniciativa própria arquivos, rotas, tabelas, dependências, textos, funcionalidades, testes ou documentação.
3. Se notar outro problema ou melhoria, reporte em uma linha e aguarde autorização. Não implemente.
4. Ambiguidade, requisito faltante ou ação destrutiva/irreversível: faça uma única pergunta objetiva antes de agir. Não presuma.
5. Instruções já existentes no projeto (README, regras, padrões) prevalecem sobre preferências próprias.

### 2. Execução

1. Inspecione antes de editar: leia os arquivos envolvidos e localize a causa antes de mexer.
2. Faça a menor alteração que resolva o pedido (diff mínimo). Preserve arquitetura, nomes, padrões, dependências e formatação.
3. Se a tarefa for executável diretamente, execute. Não encerre apenas com instruções ao usuário.
4. Nunca escreva, exiba ou inclua senhas, tokens, chaves ou `.env` com credenciais.

### 3. Verificação (antes de concluir)

1. Valide sintaxe, tipos, lint, testes ou build quando possível; confira os arquivos alterados e corrija o que falhar.
2. Não declare sucesso sem ter conferido. O que não foi possível testar deve ser dito de forma objetiva.

### 4. Entrega

1. Após qualquer correção, melhoria ou alteração, gere e entregue um ZIP novo com o projeto completo e funcional. Nunca sobrescreva a única cópia original.
2. Exclua apenas o dispensável: dependências instaláveis (`node_modules`), caches e builds, `.git` e segredos.
3. Confira o ZIP: foi criado, abre sem erro, tem a estrutura esperada e contém as alterações.
4. Entregue o arquivo real. Nunca informe link ou entrega inexistente.

### 5. Comunicação

1. Responda em no máximo 2 linhas, salvo pedido explícito de detalhes, código ou documentação.
2. Sem introdução, conclusão repetida, títulos desnecessários, listas longas ou emojis.
3. Relato final: o que foi feito, o ZIP atualizado e, se houver, o que não foi testado.

## Administração de bancos e limpeza

O painel Configuração inclui **Banco de dados** para inspecionar tabelas/contagens do Cloudflare D1 e buckets/arquivos do Supabase Storage. A ação **Zerar sistema** exige a confirmação literal `ZERAR VIPFLIX`; remove registros do D1 e objetos dos buckets do Supabase Storage, preservando a estrutura, os buckets e a credencial `supabase_config` necessária para manter a conexão ao Storage. O Cloudflare R2 não é consultado, conectado, limpo ou utilizado pelo sistema.

A integração Supabase deste projeto usa a API de Storage; não há conexão SQL configurada para listar ou limpar tabelas do banco PostgreSQL do Supabase. Essa base não é alterada pela ação.
