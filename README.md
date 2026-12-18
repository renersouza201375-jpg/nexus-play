# Nexus Play

Plataforma de streaming com curadoria familiar, identidade preta e dourada, que mostra filmes, séries, TV ao vivo e esportes com dados reais e encaminha cada título para o serviço oficial onde ele está disponível. Funciona no celular, tablet, computador e TV (Android TV, Google TV e Fire TV).

## Páginas

| Menu | O que tem |
|---|---|
| Início | Destaques (Vingadores: Doutor Destino, Duna: Parte Três), jogos ao vivo, continuar assistindo, séries em alta, Universo Chicago, Marvel, Em alta nas plataformas |
| Filmes | 14 prateleiras (cinema, próximos, recentes, populares, mais bem avaliados, aventura, ação moderada, ficção científica, comédia, drama, suspense, documentários, familiares, animações), filtros de categoria, gênero, disponibilidade, ano e ordem, busca |
| Séries | 14 prateleiras (em alta, Netflix, Chicago, Marvel, policiais, médicas, investigação, ação e aventura, históricas, ficção científica, familiares, documentais, outras plataformas, seleção de qualidade), filtros de plataforma e situação, busca; ficha com temporadas, episódios, elenco, classificação, plataforma e botão Assistir |
| TV ao vivo | 25 canais em 6 categorias, filtro grátis/assinatura, programação (quando a fonte publica) e botão para a transmissão oficial |
| Esportes | Abas Ao vivo, Hoje, Amanhã, Próximos jogos, Resultados, Campeonatos; grupos Futebol brasileiro, Internacional, Libertadores, Champions, Seleções, Outros esportes; atualização a cada 60 s |
| Lançamentos | Estreias da semana, próximas estreias, novidades em casa, novas temporadas, Em alta nas plataformas |
| Minha lista | Títulos salvos, filtro filmes/séries, busca |

Também: busca global (filmes, séries, canais e jogos), página Em alta nas plataformas (Top 10 Netflix Brasil oficial), perfis com controle parental por PIN, Configurações.

## Estados de disponibilidade dos filmes

Calculados com dados oficiais do TMDB e da JustWatch para o Brasil: **Grátis**, **Assinatura**, **Aluguel/compra**, **Nos cinemas** (com trailer, data de estreia e botão Consultar sessões, nunca Assistir) e **Em breve**. Sem dado da fonte, o card mostra **Consultar**.

## Fontes de dados (nenhum dado é inventado)

- **TMDB**: filmes, séries, classificação indicativa BR, trailers, datas de estreia no Brasil. Precisa de chave gratuita.
- **JustWatch via TMDB**: onde assistir no Brasil.
- **TVmaze**: séries, temporadas, episódios, elenco, grade de TV. Sem chave.
- **ESPN**: placares, agenda e resultados. Sem chave.
- **Netflix Tudum Top 10**: ranking semanal oficial do Brasil, baixado pelo processo automático.
- `data/seeds.json`: só a lista de títulos da curadoria (Chicago, Marvel, The Chosen, Anne with an E, Lost in Space…). Os dados de cada título vêm das APIs.
- `data/channels.json`: canais e o link oficial de cada emissora.

## Começar

1. Crie a chave gratuita do TMDB em https://www.themoviedb.org/settings/api
2. Cole em `js/config.js` (`tmdbKey`) ou no app, em Configurações.
3. Rode localmente: `npx serve .` e abra http://localhost:3000
4. Publique a pasta em qualquer hospedagem estática (GitHub Pages já configurado em `.github/workflows/pages.yml`, ou Netlify/Vercel arrastando a pasta).

## Atualização automática e cache

- No app: cache em memória + `localStorage` com validade por tipo (catálogo 6 h, fichas 24 h, placares 1 min, grade 1 h) e service worker para abrir rápido e funcionar offline com os últimos dados.
- Placares ao vivo recarregam a cada 60 s; listas de filmes e séries são consultas às APIs, então novos títulos, estreias, temporadas e episódios aparecem sozinhos.
- `.github/workflows/update-data.yml` roda `scripts/update-data.mjs` a cada 6 horas: baixa o Top 10 Netflix Brasil e pré-carrega as séries da curadoria.

## Curadoria familiar

Classificação máxima padrão 14 anos (ajustável por perfil), filme de terror e conteúdo adulto bloqueados (`js/config.js`). No app Android, a faixa etária da Google Play (ECA Digital) reduz esse limite para crianças e adolescentes (ver GUIA-TV.md). Título acima da classificação some das listas e, se aberto por link, mostra aviso em vez do botão de assistir.

## Testes

`node tests/e2e.mjs` (precisa de Playwright e Chrome). Testa celular (390 px), tablet (820 px), computador (1440 px) e TV 1920×1080 só com setas, OK e Voltar: 119 verificações de menus, filtros, cards, fichas, player, Minha lista, esportes, TV ao vivo, busca global, faixa etária, rolagem lateral e erros de JavaScript. Usa respostas simuladas de `tests/fixtures.mjs` (só para teste).

## Smart TV

Ver [GUIA-TV.md](GUIA-TV.md).

Este produto usa a API do TMDB, mas não é endossado nem certificado pelo TMDB.
