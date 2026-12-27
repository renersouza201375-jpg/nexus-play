# Nexus Play

Plataforma de streaming com curadoria familiar, identidade preta e dourada, que mostra filmes, séries, TV ao vivo e esportes com dados reais e encaminha cada título para o serviço oficial onde ele está disponível. Funciona no celular, tablet, computador e TV (Android TV, Google TV e Fire TV).

## Páginas

| Menu | O que tem |
|---|---|
| Início | Primeira fileira com todos os longas grátis (um toque no cartaz já começa o filme), destaques (Vingadores: Doutor Destino, Duna: Parte Três), jogos ao vivo, continuar assistindo, séries em alta, Universo Chicago, Marvel, Em alta nas plataformas |
| Filmes | 14 prateleiras (cinema, próximos, recentes, populares, mais bem avaliados, aventura, ação moderada, ficção científica, comédia, drama, suspense, documentários, familiares, animações), filtros de categoria, gênero, disponibilidade, ano e ordem, busca |
| Locadora | Filmes que uma loja oficial aluga no Brasil (Apple TV, Prime Video, Claro tv+), por loja, gênero e ordem. O botão Alugar abre a loja: pagamento, preço e reprodução são dela (`js/locadora.js`) |
| Séries | 14 prateleiras (em alta, Netflix, Chicago, Marvel, policiais, médicas, investigação, ação e aventura, históricas, ficção científica, familiares, documentais, outras plataformas, seleção de qualidade), filtros de plataforma e situação, busca; ficha com temporadas, episódios, elenco, classificação, plataforma e botão Assistir |
| TV ao vivo | 25 canais em 6 categorias, filtro grátis/assinatura, programação (quando a fonte publica) e botão para a transmissão oficial |
| Esportes | Abas Ao vivo, Hoje, Amanhã, Próximos jogos, Resultados, Campeonatos; grupos Futebol brasileiro, Internacional, Libertadores, Champions, Seleções, Outros esportes; atualização a cada 60 s |
| Lançamentos | Estreias da semana, próximas estreias, novidades em casa, novas temporadas, Em alta nas plataformas |
| Minha biblioteca | Assistir depois, Para você (sugestões), Favoritos, Assistidos, Continuar assistindo, Histórico e Meus gostos (gêneros, favoritos e clubes). Cada perfil tem a sua, guardada no aparelho (`js/biblioteca.js`) |
| Meus vídeos | Aba da Minha biblioteca que toca vídeos que a pessoa gravou ou tem autorização para usar. Ficam só no aparelho (IndexedDB), por perfil, e nunca vão para o site nem para o repositório. Não aparecem no perfil infantil (`js/meus-videos.js`) |
| Baixar o app | Passo a passo por aparelho, com o do visitante primeiro (`js/baixar.js`). Os botões Compartilhar e Baixar o app ficam no topo de todas as páginas, menos na TV e no perfil infantil; dentro do app instalado só aparece Compartilhar |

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
2. No GitHub, cadastre a chave como segredo `TMDB_KEY` (Settings > Secrets and variables > Actions) e rode o workflow "Publicar site". A chave fica só no GitHub: a publicação roda `scripts/build-catalog.mjs`, que monta `data/tmdb/` com os dados prontos. Não cole a chave em `js/config.js`: esse arquivo é público. Para testar em um só aparelho, ela também pode ser colada em Configurações.
3. Rode localmente: `npx serve .` e abra http://localhost:3000
4. Publique a pasta em qualquer hospedagem estática (GitHub Pages já configurado em `.github/workflows/pages.yml`, ou Netlify/Vercel arrastando a pasta).

## Atualização automática e cache

- No app: cache em memória + `localStorage` com validade por tipo (catálogo 6 h, fichas 24 h, placares 1 min, grade 1 h) e service worker para abrir rápido e funcionar offline com os últimos dados.
- No celular e no tablet, puxar a tela para baixo no topo da página atualiza (`js/puxar.js`): recarrega o app e pede dados novos às fontes. Com música tocando ou vídeo na TV, só a página é refeita. O TVmaze mantém a validade normal, porque limita as consultas.
- Placares ao vivo recarregam a cada 60 s; listas de filmes e séries são consultas às APIs, então novos títulos, estreias, temporadas e episódios aparecem sozinhos.
- O catálogo de filmes é refeito a cada 6 horas, na publicação do site (`scripts/build-catalog.mjs`).
- `.github/workflows/update-data.yml` roda `scripts/update-data.mjs` a cada 6 horas: baixa o Top 10 Netflix Brasil e pré-carrega as séries da curadoria.

## Nexus Player e sistema de fontes
- `js/fontes.js`: registro das fontes autorizadas (conteúdo, formatos, origem, autorização), funcionamento de cada uma no aparelho e diagnóstico de falhas. Endereço que não é de uma fonte registrada é recusado.
- `js/motores.js`: MP4 e WebM tocam direto; HLS usa hls.js e DASH usa dash.js, guardados em `js/vendor/` (com as licenças) e carregados só quando um vídeo precisa. Vídeo com DRM não é contornado: o app avisa que só toca no aplicativo oficial.
- `js/player.js`: controles, qualidade, legendas, áudio, retomada e troca automática para outra fonte autorizada do mesmo vídeo. Contra travamentos: usa primeiro a cópia no servidor rápido do acervo (campo `fast` de `data/sources.json`), junta um trecho antes de continuar, passa para a versão mais leve no mesmo ponto (aqui ou na TV) e começa os próximos filmes por ela durante 6 horas.
- Idioma e legendas: os botões Legendas e Idioma do player. A escolha fica em cada perfil (`np:legenda`); sem escolha, filme em inglês começa com a legenda em português, quando existe. As legendas do projeto ficam em `data/legendas/`, com o índice em `data/legendas.json` (`auto` = tradução automática, avisada no player). Só entram legendas de licença livre ou traduções de filmes de direito livre. O robô `.github/workflows/legendas.yml` (`scripts/legendas.py`) transcreve e traduz os filmes em inglês que ainda não têm, toda segunda ou quando for acionado.
- `data/sources.json`: situação dos vídeos do Internet Archive (existe, licença, qualidades, legendas), refeita a cada 6 h por `scripts/check-sources.mjs`. Vídeo retirado do acervo perde o botão PLAY.
- `media/teste-stream/`: transmissão HLS e DASH do próprio projeto, usada em Perfil > Teste do player. Hoje nenhum título do catálogo é HLS ou DASH.

Para incluir uma fonte nova: acrescente um item em `PROVIDERS` (`js/fontes.js`) com a autorização comprovada e passe a fonte para `openPlayer`, com `alternatives` se houver mais de uma.

## Plataforma híbrida: tocar aqui ou abrir o serviço oficial
Cada título mostra um botão principal, só com o que existe de verdade:
- **Assistir agora**: toca no player do app (domínio público, licença livre ou parceiro com autorização).
- **Assistir gratuitamente**: grátis num serviço oficial, abre fora do app.
- **Abrir (serviço)**: precisa de assinatura, aluguel ou compra, abre o site ou aplicativo oficial.
- **Alugar em (loja)**: quando uma loja oficial aluga o título. Aparece junto do botão do serviço por assinatura, para quem não assina.
- **Indisponível**: nenhum serviço confirmado no Brasil.

Onde fica cada parte:
- `js/conectores.js`: serviços externos. Cada conector tem nome, página oficial e, quando existe, a busca do próprio serviço. Disponibilidade: JustWatch, via TMDB (crédito obrigatório). O botão abre a página do próprio título quando o código dele é conhecido; senão, a busca do serviço; senão, a página inicial.
- `scripts/links-diretos.mjs`: na publicação, pega no Wikidata (dados livres, CC0) o código de cada título em Netflix, Disney+, HBO Max, Prime Video, Apple TV, Globoplay, Crunchyroll e MUBI, e confere se a página abre. O resultado fica em `data/tmdb/links.json` e cada página é conferida de novo a cada 15 a 24 dias. Sem código conhecido: Paramount+, Mercado Play, Pluto TV, NetMovies, Plex, Claro tv+, Looke, Oldflix e Belas Artes.
- `js/fontes.js`: fontes que tocam no app. O painel fica em `#/fontes` (`js/painel.js`).
- `data/classics.json` e `data/serials.json`: filmes e séries grátis. Para somar um título, é preciso a marca de domínio público (lançado até 1955) ou licença Creative Commons sem "NC" na ficha do Internet Archive. Depois rode `node scripts/check-sources.mjs`.
- `data/parceiros.json`: conteúdo próprio ou licenciado, com autorização, regiões e prazo. Vazio até existir um contrato. Fora do prazo ou da região, o título some sozinho.
- `js/planos.js`: base para planos, anúncios e comissões. Hoje só existe o plano gratuito: nada é cobrado e nenhum link é de afiliado.
- `node tests/fontes-reais.mjs`: toca cada vídeo pela internet, sem simulação.

## Pesquisa

- `#/busca`: títulos, atores e diretores, canais, programas da TV de hoje (TVmaze), rádios, podcasts, audiolivros e jogos. As últimas buscas ficam só no aparelho (`np:buscas`).
- `#/pessoa/<id>`: filmes dirigidos, filmes no elenco e séries. Vem de `data/tmdb/people.json`, gerado por `scripts/build-catalog.mjs`, e respeita a classificação do perfil.

## Música e áudio

- `js/musica.js`: página Música (rádios, podcasts, audiolivros, música livre e busca nos serviços pagos). Tudo toca em `js/player.js` no modo áudio, que pode ser minimizado e continua com a tela apagada.
- `data/audio.json`: escolha das fontes e o texto da autorização de cada uma. Só entram rádios que publicam a permissão para repetir o sinal, podcasts distribuídos em RSS pelo próprio programa e gravações em domínio público ou licença livre.
- `data/audio-itens.json`: faixas e episódios, gerado por `scripts/build-audio.mjs`, que confere a licença no Internet Archive e se o servidor do podcast aceita tocar em outro site. Quando não aceita (Rádio Senado e Jornal da USP), o app mostra os episódios e abre a página oficial.
- TV Brasil, Rádio Nacional e Rádio MEC abrem o player oficial da EBC dentro do app, com a fonte citada. Os botões de tocar são os da EBC.
- Canal do YouTube que o robô não confirmou: a página do canal pergunta ao player oficial, sem som, e só mostra o PLAY se a imagem começar.

## Central esportiva
- `js/esportes.js`: classificação, notícias, meus times, página do jogo (lances, estatísticas, escalações) e página do clube. Dados públicos da ESPN, sem chave. A ESPN não publica esse serviço oficialmente: se ele parar, o app avisa.
- `js/avisos.js`: times seguidos e avisos de jogos, guardados no aparelho. O aviso aparece com o app aberto; para lembrar com ele fechado há o calendário.
- `data/transmissoes.json`: quem tem os direitos de cada campeonato no Brasil, com as fontes e a data da conferência. É editado à mão quando os direitos mudam.
- `scripts/build-sports.mjs`: a cada publicação guarda uma cópia (`data/sports/`) para o aparelho que não consegue falar com a ESPN.

## Curadoria familiar

Classificação máxima padrão 14 anos (ajustável por perfil), filme de terror e conteúdo adulto bloqueados (`js/config.js`). No app Android, a faixa etária da Google Play (ECA Digital) reduz esse limite para crianças e adolescentes (ver GUIA-TV.md). Título acima da classificação some das listas e, se aberto por link, mostra aviso em vez do botão de assistir.

**Perfil infantil:** só aparece e só toca o que tem classificação conhecida e dentro do limite do perfil; sem classificação conta como proibido (`kidsOk` e `certAllowed` em `js/core.js`, com uma última barreira em `openPlayer`). A classificação dos filmes grátis vem do TMDB, na publicação. Quando não existe, vale a seleção feita à mão com `"infantil": true` em `data/classics.json` e `data/audio.json`: é uma escolha do projeto, não uma classificação oficial. TV ao vivo, rádios e podcasts não aparecem, e abrir qualquer site ou serviço fora do app pede o PIN.

A tela inicial desse perfil é "Filmes de criança" (`js/infantil.js`): a seleção `infantil` que toca no app e, do catálogo, os títulos de Família e Animação com classificação permitida. Nos outros perfis ela é uma aba da Minha biblioteca, só com classificação Livre. A Minha biblioteca também mostra os perfis e cria o de criança.

**Pornografia** não entra em nenhum perfil: títulos marcados como `adult` ou `softcore` pelo TMDB e do gênero `Adult` do TVmaze ficam fora do catálogo, da pesquisa e das fichas. Filmes comuns de 18 anos continuam nos perfis que permitem.

## Testes

`node tests/e2e.mjs` (precisa de Playwright e Chrome). Testa celular (390 px), tablet (820 px), computador (1440 px) e TV 1920×1080 só com setas, OK e Voltar: 143 verificações de menus, filtros, cards, fichas, player, Minha biblioteca, esportes, TV ao vivo, busca global, faixa etária, rolagem lateral e erros de JavaScript. `node tests/regressoes.mjs` confere catálogo, fontes, troca automática, HLS, DASH, legendas, diagnóstico e central esportiva, com vídeo de verdade (`SO=Esportes` roda só esses cenários). Usa respostas simuladas de `tests/fixtures.mjs` (só para teste).

`node tests/regressoes.mjs` confere os problemas corrigidos na auditoria de 12/2026: catálogo sem expor a chave, progresso salvo, retomada com próximo capítulo, curadoria dos trailers e uso sem internet. Os dois rodam sozinhos a cada pull request (`.github/workflows/testes.yml`).

## Smart TV

Ver [GUIA-TV.md](GUIA-TV.md).

Este produto usa a API do TMDB, mas não é endossado nem certificado pelo TMDB.
