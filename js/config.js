// Configuração do Nexus Play.
// TMDB: crie uma chave gratuita em https://www.themoviedb.org/settings/api
// e cole abaixo (ou na tela Configurações do app, que salva no navegador).
export const CONFIG = {
  tmdbKey: '',            // chave v3 (32 caracteres) ou token de leitura v4 (começa com "eyJ")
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
