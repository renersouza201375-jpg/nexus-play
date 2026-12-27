# Nexus Play na TV: como gerar, instalar e testar

## O que já funciona na versão TV

- Interface própria para TV (16:9): menu lateral, cards e textos maiores, foco dourado bem visível.
- Controle remoto: setas movem o foco entre menu, filtros, prateleiras e cards, com rolagem automática; OK abre; Voltar fecha o player, depois volta à tela anterior e, na tela inicial, sai do app.
- Busca pelo teclado virtual da TV (campo no topo do menu lateral).
- Catálogo completo (Filmes, Séries, TV ao vivo, Esportes, Lançamentos, Minha biblioteca), sinopses e classificação indicativa.
- Trailers em tela cheia com player próprio: reproduzir e pausar, ±10 s, barra de progresso, volume, mudo, legendas, aviso de erro de conexão com Tentar novamente, e Voltar sem travar. Vídeos diretos (MP4/HLS autorizados) também aceitam troca de faixa de áudio.
- Canais e títulos de plataformas pagas abrem o app ou site oficial (Globoplay, Netflix, Disney+…). Nada é retransmitido.
- Minha biblioteca (salvos, favoritos, assistidos e sugestões), Continuar assistindo (para tudo o que toca dentro do Nexus Play), perfis e controle parental por PIN.

## Enviar do celular para a TV

No player, o botão **Enviar para a TV** manda o vídeo do celular ou do computador para a TV e transforma o aparelho em controle remoto. A TV baixa o vídeo direto da fonte autorizada e não precisa ter o Nexus Play instalado.

1. Ligue a TV e deixe o celular na mesma rede Wi-Fi que ela.
2. Abra o Nexus Play no Google Chrome ou no app Android (versão 1.0.4 ou mais nova) e comece um vídeo.
3. Toque em **Enviar para a TV**, no alto da tela, e escolha a TV.
4. Para voltar ao celular, toque em **Na TV: (nome)** e em **Continuar neste aparelho**.

| Aparelho de origem | Funciona com |
|---|---|
| Chrome no Android e no computador | Android TV, Google TV e Chromecast (Google Cast) |
| App Android do Nexus Play no celular | Android TV, Google TV e Chromecast. O celular precisa dos serviços do Google |
| iPhone e iPad | Só TVs com AirPlay |

Se o app do celular disser que a versão é antiga: o app do celular e o da TV são instalações separadas. Baixe o APK de novo **no celular** e abra o arquivo mais recente dos Downloads (o Android dá nomes como `nexus-play-tv (1).apk` às cópias novas).

Limites: trailers e canais do YouTube são enviados pelo app do YouTube; as legendas ainda não vão para a TV; a maioria dos Fire TV não recebe pelo Google Cast. Ainda não testado em aparelhos reais: os testes automáticos (`tests/tv-test.mjs`) usam uma TV simulada.

## Faixa etária da Google Play (ECA Digital)

O app Android consulta a faixa etária da conta Google pela API oficial Play Age Signals (versão 0.0.6) sempre que abre. Com a resposta, o Nexus Play limita a classificação indicativa em todos os perfis do aparelho:

| Faixa informada pela Google Play | Classificação máxima |
|---|---|
| Até 12 anos | 10 anos |
| 13 a 15 anos | 12 anos |
| 16 e 17 anos | 16 anos |
| 18 anos ou mais | a escolhida no perfil (padrão 14) |

- O PIN continua valendo: ele protege Configurações, perfil infantil e troca de perfil. A faixa etária só define o teto, e nem o PIN libera acima dele. Quem muda a idade é o responsável, na conta Google (Family Link).
- Se a consulta falhar ou a pessoa não compartilhar, vale a última faixa recebida. Sem nenhuma resposta, valem só o perfil e o PIN.
- A informação só serve para proteger menores. Ela não sai do aparelho e não é usada para anúncios, análises ou perfis, como exigem os termos da API. O identificador de instalação não é lido.
- **Limites conhecidos:** a documentação do Google cita celulares, dobráveis e tablets, sem mencionar TV. Em TVs Android sem suporte a API responde "aparelho não suportado" (código -11). No Fire TV não existe Google Play. Nesses casos valem só o perfil e o PIN. A API só responde para apps instalados pela Google Play: no APK de teste instalado à mão, ela não devolve a faixa.
- Antes de publicar: declare o uso da API no Play Console, conforme a política "Age Signals API and User Data".

## Televisores compatíveis

| Plataforma | Situação |
|---|---|
| Android TV e Google TV (Android 7.0 ou mais novo) | Projeto pronto em `android-tv/`. Ainda não testado em aparelho real nem em emulador. |
| Amazon Fire TV (Fire OS 6 ou mais novo, baseado em Android) | Mesmo APK; o app detecta Fire TV. Não testado em aparelho real. |
| Samsung (Tizen) e LG (webOS) | Ainda não implementado. O app web já reconhece essas TVs e aceita os códigos de Voltar delas; falta empacotar cada uma. |

## Como gerar o APK

**Já pronto:** a cada atualização do código, o GitHub gera o APK sozinho e o deixa neste link fixo:
https://github.com/renersouza201375-jpg/nexus-play/releases/download/tv-teste/nexus-play-tv.apk

**Opção 1, sem instalar nada (GitHub):** envie o projeto para um repositório no GitHub, abra a aba Actions, escolha "Gerar APK/AAB Android TV" e clique em Run workflow. Ao terminar, baixe o arquivo `nexus-play-tv` na página da execução: dentro está `app-debug.apk`.

**Opção 2, no computador:** instale o Android Studio, abra a pasta `android-tv` e use Build > Build App Bundle(s)/APK(s) > Build APK(s). O APK fica em `android-tv/app/build/outputs/apk/debug/`.

O build copia o app web para dentro do APK, então ele funciona mesmo sem hospedar o site. Para o app da TV carregar sempre a versão publicada, coloque o endereço do site em `REMOTE_URL` no arquivo `android-tv/app/build.gradle.kts`.

## Como instalar na TV (APK de teste)

1. Na TV: Configurações > Preferências do dispositivo > Sobre > clique 7 vezes em "Build" para ativar o modo desenvolvedor. Depois ative "Depuração USB/ADB" e permita "Fontes desconhecidas" para o app que você vai usar.
2. Jeito mais simples: instale o app "Downloader" (Android TV e Fire TV), abra-o e digite o link fixo do APK acima.
3. Pelo computador, com o ADB: `adb connect IP-DA-TV` e depois `adb install app-debug.apk`.
4. O Nexus Play aparece na fileira de apps da TV com o banner dourado.

## Publicar na Google Play (AAB)

1. Crie uma chave de assinatura: `keytool -genkey -v -keystore release.jks -alias nexus -keyalg RSA -keysize 2048 -validity 10000`
2. No GitHub, em Settings > Secrets > Actions, cadastre `KEYSTORE_BASE64` (o arquivo em base64), `KEYSTORE_PASSWORD`, `KEY_ALIAS` e `KEY_PASSWORD`. O workflow passa a gerar também `app-release.aab`.
3. No Play Console: criar app, marcar o formato Android TV, enviar o AAB, capturas de tela de TV 1920×1080, banner 1280×720, política de privacidade e questionário de classificação.

## O que ainda depende de você ou de testes externos

- **Chave do TMDB** (gratuita) para ativar filmes, classificação e onde assistir.
- **Hospedar o site** (GitHub Pages, Netlify ou Vercel) para usar no celular e computador e para o processo automático de dados rodar.
- **Teste em aparelho real** de Android TV, Google TV e Fire TV: o código Android não pôde ser compilado aqui, porque este ambiente não tem o Android SDK. A navegação por controle remoto foi testada no navegador simulando uma TV 1920×1080 só com setas, OK e Voltar.
- **Conta única entre celular e TV**: perfis, lista e controle parental ficam salvos em cada aparelho. Sincronizar exige um servidor de contas (por exemplo Supabase ou Firebase), que ainda não existe no projeto.
- **Conta de desenvolvedor Google Play** (taxa única) e chave de assinatura para publicar.
- **Samsung Tizen e LG webOS**: empacotamento ainda não feito.
- **Faixa etária da Google Play**: só pode ser confirmada com o app instalado pela Google Play (teste interno) numa TV com suporte à API.

## Lista de verificação em aparelho real

- [ ] App aparece na tela inicial com banner e abre a tela de abertura.
- [ ] Setas percorrem menu lateral, filtros, prateleiras e cards sem pular nada.
- [ ] OK abre ficha; Voltar volta; Voltar na tela inicial sai.
- [ ] Teclado virtual abre na busca e a busca funciona.
- [ ] Trailer abre em tela cheia; botões do player respondem ao controle; Voltar fecha.
- [ ] Botão "Assistir" abre o app oficial instalado (Netflix, Globoplay, Disney+…).
- [ ] Esportes atualiza placar ao vivo sozinho.
- [ ] No celular, Enviar para a TV mostra a TV na lista, o filme toca nela e pausar, avançar e volume respondem.
- [ ] Sem internet: aparece a tela "Sem conexão" e Tentar novamente funciona.
- [ ] Instalado pela Google Play (teste interno) com uma conta supervisionada de menor: Perfil mostra a faixa etária e filmes acima do limite somem.
