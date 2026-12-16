# Evolution Team — implantação independente (Workers Free + D1)

Esta variante experimental mantém a interface e a API do ramo migration/cloudflare-auth. Nenhum servidor ChatGPT e nenhum bucket R2 são necessários. O D1 guarda contas, sessões e o snapshot cifrado da academia. Esta base nova não substitui nem exclui os dados da hospedagem anterior.

## Implantação pela tela Workers & Pages > Criar aplicativo > GitHub

1. Mantenha a conta Cloudflare no plano **Workers Free**. Não ative Workers Paid, R2, cartão ou domínio pago.
2. Selecione o repositório Becero/evolution-team-presenca e a branch **deploy/cloudflare-free**. Não publique a main. Configure nome do Worker `evolution-team-presenca-free`, comando de build `npm run build`, comando de implantação `npx wrangler deploy`. Preview opcional: `npx wrangler versions upload`. Não vincule um domínio pago.
3. O Wrangler moderno pode provisionar o banco D1 `evolution-team-presenca-free` automaticamente. Se não o fizer, crie esse banco **no plano gratuito**, confirme o ID e associe o binding `DB`. Não escolha a base de produção anterior.
4. Abra o banco novo e aplique as migrações `migrations/0001_auth.sql` e `migrations/0002_central.sql`, nesta ordem, uma vez. Pelo terminal autenticado: `npx wrangler d1 migrations apply DB --remote`. Pelo dashboard, use o console D1 e execute os SQLs. As operações são aditivas (CREATE IF NOT EXISTS).
5. No computador autenticado com Wrangler, execute `node cloudflare/setup-admin.mjs`. Informe usuário, nome e senha. O assistente cria o primeiro administrador sem substituir nenhuma conta existente e configura a chave da base automaticamente, sem mostrar seu valor.
6. Abra o endereço workers.dev fornecido pelo painel. Entre com usuário e senha de professor. Registre alunos fictícios e teste de dois aparelhos, antes de importar dados reais.
7. Acesse a hospedagem anterior, exporte o backup criptografado e, no painel novo, escolha Importar dados antigos, usando a senha original do backup. Compare contagens de alunos e presenças antes de trocar a rotina. Guarde o backup original. A URL antiga fica preservada.

## Limites e validação
- D1 no Workers Free aplica cotas diárias e de armazenamento. Se uma cota é atingida, operações podem falhar; não faça upgrade automático. Consulte https://developers.cloudflare.com/d1/platform/pricing/.
- O protótipo armazena a base cifrada em fragmentos transacionais de até 1 MiB, com limite total de 12 MiB. A revisão condicional protege contra gravações concorrentes.
- `npm test` executa testes de API em Miniflare local e D1 emulado, sem dados reais.
- É preciso validar CPU, login, limites, câmera e compatibilidade do iPad na implantação Cloudflare real.
- O terminal compartilhado continua usando a base decifrada no navegador do professor. A prova de vida facial, autorização individual de aluno, recuperação de senhas, auditoria e revisões de privacidade continuam pendentes. Não use dados reais em dispositivos públicos ou desassistidos antes de concluir a revisão de segurança e obter autorização apropriada.
- A senha do professor é distinta do CPF. CPF é identificador de presença no protótipo, não senha segura.
