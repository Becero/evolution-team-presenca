# Implantação Cloudflare — Evolution Team Presença

Esta branch é uma etapa de migração, ainda não é uma versão pronta para produção.

## Serviços necessários

- Cloudflare Pages: publica a interface e executa `functions/`.
- Cloudflare D1: guarda usuários de professores, hashes de senha, sessões e vínculos de login de alunos.
- Cloudflare R2: guarda somente o snapshot cifrado da base central.
- Domínio próprio: pode ser associado ao projeto Pages depois da validação.

## Configuração

1. Crie um projeto Pages conectado a esta branch/repositório.
2. Crie um banco D1 chamado `evolution-team-auth` e associe-o ao binding `DB`.
3. Crie um bucket R2 chamado `evolution-team-presenca` e associe-o ao binding `BUCKET`.
4. Aplique `migrations/0001_auth.sql` ao banco D1.
5. Configure `BOOTSTRAP_TOKEN` como secret de ambiente no Pages. Use um valor aleatório forte, não o coloque no Git.
6. Preencha o `database_id` real em `wrangler.toml` se usar Wrangler para deploy.
7. Só então abra o site e crie o administrador inicial com o token. Remova/rotacione o secret após o primeiro cadastro.
8. Valide com cadastros fictícios antes de importar qualquer dado real.

## O que já existe nesta etapa

- Tabelas D1 para professores, sessões e contas de alunos.
- Hash de senhas com PBKDF2-SHA-256 e salt individual.
- Sessões de professores em cookie HttpOnly, Secure e SameSite=Strict.
- Criação inicial do administrador por token de bootstrap.
- Endpoints iniciais de login/logout e gestão de contas.
- API central protegida por sessão de professor e mantendo o snapshot cifrado no R2.
- Tela inicial do frontend ligada ao login individual do professor.

## O que ainda precisa ser concluído antes da produção

- Interface administrativa para criar, desativar e redefinir contas de professores.
- Fluxo completo de conta individual de aluno, incluindo sessão segura e recuperação/reset de senha.
- Tela de aluno e autorização para consultar somente os próprios dados.
- Decisão e implementação segura do quiosque compartilhado: CPF e reconhecimento facial atuais dependem de consultar a base completa no navegador. Não se deve liberar a base inteira nem a senha-mestra a qualquer aluno.
- Autorização e revisão do fluxo biométrico; o reconhecimento facial atual não tem prova de vida.
- Testes automatizados, limites de tentativas, rate limiting, política de retenção, auditoria e validação LGPD.
- Migração de backup protegido e testes de concorrência/recuperação.
- Configuração real do projeto Cloudflare, domínio, bindings e secrets.

**Não publique esta branch como produção nem importe dados pessoais reais até concluir os itens pendentes.** A branch principal e a hospedagem atual não foram alteradas.
