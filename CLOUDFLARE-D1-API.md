# Configuração segura da inspeção Cloudflare D1

A tela **Configuração → Banco de dados → Cloudflare D1** consulta a API REST oficial da Cloudflare em modo somente leitura. O token não é persistido no D1, não é enviado ao navegador e não aparece nas respostas da API do VIPFLIX.

## Segredos do Worker

Configure no ambiente de produção do Worker `vipflix`:

- `CLOUDFLARE_API_TOKEN` — API Token da Cloudflare.
- `CLOUDFLARE_ACCOUNT_ID` — ID da conta Cloudflare que contém o D1.
- `CLOUDFLARE_D1_DATABASE_ID` — UUID do D1 (opcional se o banco se chamar `vipflix_db`).
- `CLOUDFLARE_D1_DATABASE_NAME` — nome do D1 (opcional; padrão `vipflix_db`).

Com Wrangler, execute os comandos a partir da raiz do projeto e informe cada valor quando solicitado:

```bash
npx wrangler secret put CLOUDFLARE_API_TOKEN
npx wrangler secret put CLOUDFLARE_ACCOUNT_ID
npx wrangler secret put CLOUDFLARE_D1_DATABASE_ID
```

O UUID do banco pode ser omitido quando o nome configurado for `vipflix_db`; nesse caso, a API procura esse nome na conta.

## Permissões mínimas

Crie um API Token limitado à conta que contém o banco, com a permissão **Account → D1 → Read**. A tela apenas lista bancos, tabelas e contagem de registros; não executa comandos de escrita. Não use Global API Key.

Depois de configurar os segredos, publique uma nova versão do Worker. Abra o painel VIPFLIX, entre em **Banco de dados → Cloudflare D1** e toque em **Atualizar**.

## Limites

- Esta integração consulta o D1 remoto pela API oficial; não corrige por si só um problema de binding `DB` do Worker usado pelo restante do aplicativo.
- A listagem de tabelas e contagem de registros é uma inspeção administrativa. O endpoint não oferece SQL livre pela interface.
- Supabase permanece na conexão Storage já existente. Este projeto não declara uma conexão SQL Supabase.
