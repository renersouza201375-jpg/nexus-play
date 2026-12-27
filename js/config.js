// Configuração do Nexus Play.
// TMDB: crie uma chave gratuita em https://www.themoviedb.org/settings/api
// e cadastre no GitHub como segredo TMDB_KEY (ou cole na tela Configurações do app, que salva só no aparelho).
export const CONFIG = {
  // Deixe vazia: a chave fica no segredo TMDB_KEY do GitHub e o site publica só os dados prontos (scripts/build-catalog.mjs).
  // Tudo o que estiver neste arquivo é público.
  tmdbKey: '',            // chave v3 (32 caracteres) ou token de leitura v4 (começa com "eyJ")
  siteUrl: 'https://renersouza201375-jpg.github.io/nexus-play/', // endereço público: usado quando a TV precisa abrir um arquivo do próprio app
  apkUrl: 'https://github.com/renersouza201375-jpg/nexus-play/releases/download/tv-teste/nexus-play-tv.apk', // refeito a cada atualização (.github/workflows/android-tv.yml)
  region: 'BR',
  language: 'pt-BR',
  timezone: 'America/Sao_Paulo',

  // Curadoria familiar: títulos acima desta classificação indicativa (BR) ficam fora.
  // Valores possíveis: 'L', '10', '12', '14', '16', '18'
  maxCertification: '14',
  // Gêneros TMDB bloqueados (27 = Terror). Para séries TVmaze: nomes de gênero.
  blockedMovieGenres: [27],
  blockedTvGenres: ['Horror', 'Adult'],

  // Destaques iniciais (buscados na API pelo título original + ano; nada é inventado).
  featuredMovies: [
    { query: 'Avengers: Doomsday', year: 2026 },
    { query: 'Dune: Part Three', year: 2026 },
  ],

  // Tempo de cache (minutos) por tipo de dado
  cacheMinutes: { catalog: 360, details: 1440, providers: 720, sports: 1, sportsLong: 30, schedule: 60, search: 60 },
};
