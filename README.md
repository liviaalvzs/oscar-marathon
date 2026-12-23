# Maratona de filmes

Controle do que você já viu do Oscar e de Cannes, com conta por e-mail e senha, progresso geral e por categoria e link para o Letterboxd. As telas são início (festivais, que abrem os anos), edição e filme.

Abertas agora: Oscar 2026 e Cannes 2026. As edições de 2025 já estão em `dados.json`; para abrir, inclua o id em `ABERTAS`, no `public/app.js`. O "2027 em breve" fica em `FESTIVAIS`, no mesmo arquivo.

- `public/`: o site (HTML, CSS e JS puros, sem build). É a única pasta publicada.
- `public/dados.json`: filmes, categorias e edições.
- `public/posters/` e `public/fotos/`: pôsteres (Wikipédia, com direitos dos detentores) e fotos dos indicados (Wikimedia Commons, com crédito em `public/creditos.html`).
- `supabase/schema.sql`: tabela `vistos`, em que cada conta só acessa as próprias marcações.
- `supabase/teste-permissoes.sql`: prova dessa regra. Não deixa nada gravado.

## Rodar e testar

```
python -m http.server 8795 --bind 127.0.0.1 --directory public
node test/progresso.test.mjs
```

## Publicar (conta pessoal do Cloudflare)

```
npx wrangler pages deploy public --project-name oscar-marathon --branch main
```

## Dados

- As listas vêm da Wikipédia em inglês, e os títulos brasileiros, da Wikipédia em português e do Wikidata. Sem título brasileiro registrado, fica o título internacional.
- Cannes traz a seleção oficial: Competição, Un Certain Regard, Fora de Competição, Sessões da Meia-Noite, Cannes Première, Sessões Especiais e Curtas em Competição. Ficam de fora as mostras paralelas, Cannes Classics, Cinéma de la Plage e La Cinef.
- Filme sem página encontrada no Letterboxd não tem o campo `letterboxd`; o site mostra uma busca no lugar.
- Para incluir uma edição, acrescente os filmes em `filmes` e a edição em `edicoes`, e rode o teste. Não mude o `id` de um filme já publicado: é ele que liga as marcações.

## Limites

- As categorias que a pessoa deixou de acompanhar ficam nos dados da conta (`user_metadata.ocultas`), não em tabela. Se ela mudar em dois aparelhos ao mesmo tempo, vale a última gravação.
- "Esqueci a senha" usa o envio padrão do Supabase, que aceita poucos e-mails por hora e pode recusar endereços de fora do projeto. Para abrir o site a mais gente, configure um SMTP próprio em Authentication > Emails > SMTP Settings.
- O link leva ao Site URL configurado em Authentication > URL Configuration. Se o endereço do site mudar, atualize lá.
- No plano gratuito, o Supabase pausa o projeto após uma semana sem uso.
