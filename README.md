# Evolution Team — Tatame

Sistema experimental de presença para a academia. O site central hospedado está em https://tatame-presenca-gf82.animatedridge32.chatgpt.site/ . O GitHub Pages direciona para esse endereço, para que todos os dispositivos utilizem a mesma base.

## Base central (v2.0)
A interface HTML/JavaScript está na raiz; cloud.js é o adaptador de sincronização. server/base.mjs contém o handler da API privada /api/base, executado no ambiente hospedado com um bucket R2. O frontend usa apenas a mesma origem do ambiente central. A API exige identidade autenticada da hospedagem, recusa escritas de outra origem e usa ETags para evitar sobrescritas concorrentes. O snapshot de alunos e presenças é cifrado no dispositivo antes de gravar.

## Migrar registros antigos
Abra primeiro o dispositivo que possui mais alunos, no endereço em que os cadastrou. No ambiente central, escolha Usar dados deste aparelho ou importe o backup JSON protegido e use a senha original. Caso a base já esteja configurada, utilize Importar dados antigos no painel para adicionar registros de outros aparelhos. No GitHub Pages, se houver uma base local anterior, o sistema oferece a exportação do backup antes de abrir o endereço central.

## Segurança
Nunca envie planilhas de alunos, CPFs, dados de saúde, fotos, backups ou dados biométricos para este repositório público. Guarde a senha da base central e os backups. O reconhecimento facial não possui prova de vida e ainda precisa ser validado no iPad. O CPF permite check-in por quem conhece o número. Use dados fictícios até avaliar a segurança, a autorização, a necessidade e a proteção dos dados pessoais. A confirmação de presença exige internet. O limite atual de cada snapshot central é 12 MB.
