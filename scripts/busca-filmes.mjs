// Temporário: ficha completa dos escolhidos (arquivos, licença, descrição) e dados do TMDB para conferir título, ano e classificação.
const ids = `LimiteMrioPeixoto1931RioDeJaneiroDrama|Limite|1931
GangaBrutaHumbertoMauro1933Drama|Ganga Bruta|1933
ODescobrimentoDoBrasilHumbertoMauro1937|O Descobrimento do Brasil|1937
AlAllCarnavalAdemarGonzaga1936Comodia|Alô, Alô, Carnaval|1936
ObrioGildaAbreu1946Drama|O Ébrio|1946
LbiosSemBeijosAdhemarGonzaga1930Drama|Lábios Sem Beijos|1930
AitarDaPraiaGentilRoiz1925Drama|Aitaré da Praia|1925
BrasaDormidaHumbertoMauro1928DramaAcao|Brasa Dormida|1928
FragmentosDaVidaJoseMedina1929Drama|Fragmentos da Vida|1929
ArgilaHumbertoMauro1940Drama|Argila|1942
SangueMineiroHumbertoMauro1929Drama|Sangue Mineiro|1929
TesouroPerdidoHumbertoMauro1927DramaAo|Tesouro Perdido|1927
OndeEstasFelicidadeMesquitinha1939Drama|Onde Estás Felicidade?|1939
OJovemTataravLuizDeBarros1936Commdia|O Jovem Tataravô|1936
VinteEQuatroHorasDeSonhoChiancaDeGarcia1941Comdia|24 Horas de Sonho|1941
BandeirantesHumbertoMauro1940Ao|Bandeirantes|1940
AFilhaDoAdvogadoJotaSoares1926Drama|A Filha do Advogado|1926
o-segredo-das-asas-1944|O Segredo das Asas|1944
angu_de_caroco_1955|Angu de Caroço|1955
MyManGodfrey1936|My Man Godfrey|1936
ThatUncertainFeeling|That Uncertain Feeling|1941
farewell_to_arms|A Farewell to Arms|1932
Algiers_|Algiers|1938
Detour|Detour|1945
ScarletStreet|Scarlet Street|1945
Hitch_Hiker|The Hitch-Hiker|1953
kansascityconfidencial|Kansas City Confidential|1952
TheSoutherner|The Southerner|1945
angel_on_my_shoulder|Angel on My Shoulder|1946
TheScarletPimpernel|The Scarlet Pimpernel|1934
The_Son_of_Monte_Cristo|The Son of Monte Cristo|1940
YoungandInnocentTheGirlWasYoung|Young and Innocent|1937
Sabotage_1936|Sabotage|1936
Hitchcock_Secret_Agent|Secret Agent|1936
Jamaica_Inn|Jamaica Inn|1939
Milky_Way_movie|The Milky Way|1936
pot_o_gold|Pot o' Gold|1941
things_to_come_ipod|Things to Come|1936
little_men|Little Men|1940
ThePaintedHills|The Painted Hills|1951
my_dear_secretary|My Dear Secretary|1948
Indiscreet|Indiscreet|1931
AbileneTown|Abilene Town|1946
big_trees|The Big Trees|1952
Santa_Fe_Trail|Santa Fe Trail|1940
Jackie_Robinson_Story_The|The Jackie Robinson Story|1950
beneath_the_12-mile_reef|Beneath the 12-Mile Reef|1953
The_Big_Combo_1955|The Big Combo|1955
cause_for_alarm_1951|Cause for Alarm!|1951
Woman_on_the_Run|Woman on the Run|1950
amazing_mr_x|The Amazing Mr. X|1948
TheGhostTrain|The Ghost Train|1941
nancy_drew_reporter|Nancy Drew... Reporter|1939
TerrorByNight1946|Terror by Night|1946
TheWomanInGreen1945|The Woman in Green|1945
The_Triumph_of_Sherlock_Holmes|The Triumph of Sherlock Holmes|1935
scrooge_ipod|Scrooge|1935
DonQuixote|Don Quixote|1933
dick_tracys_dilemma|Dick Tracy's Dilemma|1947
tarzans_revenge|Tarzan's Revenge|1938
disorder_in_the_court|Disorder in the Court|1936
malice_in_the_palace|Malice in the Palace|1949
sing_a_song_of_six_pants|Sing a Song of Six Pants|1947
cheers_for_miss_bishop|Cheers for Miss Bishop|1941
Our_Town|Our Town|1940
last_of_the_mohicans_1920|The Last of the Mohicans|1920
OurHospitality_29|Our Hospitality|1923
ParlorBedroomandBath|Parlor, Bedroom and Bath|1931
CC_1917_10_22_TheAdventurer|The Adventurer|1917
The_Curious_Adventures_of_Mr._Wonderbird|La Bergère et le Ramoneur|1952
Popeye_meetsSinbadtheSailor|Popeye the Sailor Meets Sindbad the Sailor|1936
popeye-the-sailor-meets-sindbad-the-sailor-1936|Popeye the Sailor Meets Sindbad the Sailor|1936
PopeyeTheSailorMeetsAliBabasFortyThieves|Popeye the Sailor Meets Ali Baba's Forty Thieves|1937
popeye-the-sailor-meets-ali-babas-forty-thieves-1937_202405|Popeye the Sailor Meets Ali Baba's Forty Thieves|1937
Christmas_Comes_But_Once_A_Year_1936|Christmas Comes But Once a Year|1936
Dancing_On_The_Moon_1935|Dancing on the Moon|1935
Peeping_Penguins_1937|Peeping Penguins|1937
A_Car-Tune_Portrait_1937|A Car-Tune Portrait|1937
Play_Safe_1936|Play Safe|1936
JackFrost_|Jack Frost|1934
SOLDIER|The Brave Tin Soldier|1934
BettyBoopPoorCinderella1934HD|Poor Cinderella|1934
betty-boop-and-grampy-1935|Betty Boop and Grampy|1935
Felix_BoldKingCole|Bold King Cole|1936
Felix_NeptuneNonsense|Neptune Nonsense|1936
Gabby_Goes_Fishing_1941|Gabby Goes Fishing|1941
RideforC1937|A Ride for Cinderella|1937
Coachfor1936|A Coach for Cinderella|1936
superman_mechanical_monsters|The Mechanical Monsters|1941
superman_billion_dollar_limited|Billion Dollar Limited|1942
superman_arctic_giant|The Arctic Giant|1942
superman_bulleteers|The Bulleteers|1942
superman-electronic-earthquake|Electric Earthquake|1942
Sita_Sings_the_Blues|Sita Sings the Blues|2008
Sita1080pFLAC|Sita Sings the Blues|2008
sprite-fright|Sprite Fright|2021
valkaama|Valkaama|2010`.split('\n').map((l) => l.split('|'));
const get = async (u) => { for (let i = 0; i < 3; i++) { try { const r = await fetch(u, { signal: AbortSignal.timeout(30000) }); if (r.ok) return await r.json(); } catch {} await new Promise((r) => setTimeout(r, 1000 * (i + 1))); } return null; };
const key = (process.env.TMDB_KEY || '').trim(), v4 = key.startsWith('eyJ');
const tm = async (p, q) => { const u = new URL('https://api.themoviedb.org/3/' + p); for (const [k, v] of Object.entries(q)) u.searchParams.set(k, v); if (!v4) u.searchParams.set('api_key', key); try { const r = await fetch(u, { headers: v4 ? { Authorization: 'Bearer ' + key } : {} }); return r.ok ? await r.json() : null; } catch { return null; } };
const out = [], list = ids.map((x, i) => [i, x]);
await Promise.all(Array.from({ length: 8 }, async () => { for (let w; (w = list.shift());) {
  const [i, [id, title, year]] = w, m = await get('https://archive.org/metadata/' + encodeURIComponent(id));
  const files = (m?.files || []).filter((f) => /\.(mp4|srt|vtt)$/i.test(f.name)).map((f) => `${f.name}[${f.height || ''},${Math.round((+f.length || 0) / 60)}m,${Math.round(f.size / 1e6)}MB]`).slice(0, 14).join(' ; ');
  const s = await tm('search/movie', { query: title, language: 'pt-BR' }), c = (s?.results || []).filter((r) => Math.abs(+(r.release_date || '').slice(0, 4) - year) <= 1).slice(0, 2), t = [];
  for (const r of c) { const d = await tm('movie/' + r.id, { language: 'pt-BR', append_to_response: 'release_dates' }); t.push(`${r.id} "${d?.title}" orig="${d?.original_title}" ${d?.release_date} ${d?.runtime}m cert=${(d?.release_dates?.results || []).filter((x) => ['BR', 'US'].includes(x.iso_3166_1)).map((x) => x.iso_3166_1 + ':' + x.release_dates.map((y) => y.certification).filter(Boolean).join()).join(' ')} gen=${(d?.genres || []).map((g) => g.name).join()} ${(d?.overview || '').slice(0, 130)}`); }
  out[i] = `@${id} | ${(m?.metadata?.licenseurl || 'SEM').replace(/.*creativecommons.org\//, '')} | ${m?.metadata?.year || m?.metadata?.date || ''}\n@   ARQ ${files}\n@   TMDB ${t.join('\n@   TMDB ') || 'nada'}`;
} }));
console.log(out.join('\n').replaceAll(key || '\u0000', '***'));
