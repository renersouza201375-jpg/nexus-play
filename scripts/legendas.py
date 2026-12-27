"""Cria legendas dos filmes e capítulos em inglês: ouve o filme (Whisper) e traduz para o português do Brasil (OPUS-MT).
Só trabalha com o que está em data/classics.json e data/serials.json, que são de domínio público ou licença livre.

  python scripts/legendas.py lista                  grupos de filmes sem legenda em português (JSON, para o GitHub Actions)
  python scripts/legendas.py fazer ID [ID...]       cria data/legendas/<id>.en.vtt e <id>.pt.vtt
  python scripts/legendas.py indice                 refaz data/legendas.json com os arquivos novos
  python scripts/legendas.py arquivo a.wav SAIDA    teste com um arquivo de som local (16 kHz, mono)
"""
import json, os, re, subprocess, sys, tempfile, time, urllib.parse, urllib.request, wave

PASTA, INDICE = 'data/legendas', 'data/legendas.json'
OUVIR, TRADUZIR = 'deepdml/faster-whisper-large-v3-turbo-ct2', 'Helsinki-NLP/opus-mt-tc-big-en-pt'
GRUPO_MIN = 200   # minutos de filme por máquina
GRUPOS = 14       # máquinas por rodada: cada rodada publica o que fez e chama a próxima
LARGURA, MAX_S = 42, 6.0
ler = lambda f: json.load(open(f, encoding='utf8'))


def titulos():
    """Longas primeiro. Fora os que já têm legenda em português no projeto e os que saíram do ar."""
    fontes, prontos = ler('data/sources.json')['items'], ler(INDICE)['items']
    filmes = [f for f in ler('data/classics.json')['films'] if f.get('fala') == 'en']
    caps = [e for s in ler('data/serials.json')['serials'] for e in s['episodes']]
    out = []
    for f in sorted(filmes, key=lambda x: -x['minutes']) + caps:
        info = fontes.get(f['id'], {})
        if info.get('ok') is False or any(x['lang'] == 'pt' for x in prontos.get(f['id'], [])) or os.path.exists(f"{PASTA}/{f['id']}.pt.vtt"):
            continue
        out.append({'id': f['id'], 'min': f.get('minutes') or 60, 'file': info['versions'][-1]['file'] if info.get('versions') else f['file']})
    return out


def lista():
    grupos, soma = [], GRUPO_MIN
    for t in titulos():
        if soma + t['min'] > GRUPO_MIN:
            grupos.append([]); soma = 0
        grupos[-1].append(t['id']); soma += t['min']
    print(json.dumps([' '.join(g) for g in grupos[:GRUPOS]]))


def so_som(i, video):
    """O acervo costuma ter só o som do mesmo filme (MP3), umas 6 vezes menor. Vale se a duração for a mesma do vídeo."""
    def seg(x):
        n = 0.0
        for p in str(x or 0).split(':'):
            n = n * 60 + float(p)
        return n
    try:
        with urllib.request.urlopen(f'https://archive.org/metadata/{urllib.parse.quote(i)}/files', timeout=60) as r:
            fs = json.load(r)['result']
        dur = seg(next(f for f in fs if f['name'] == video).get('length'))
        return next((f['name'] for f in fs if f['name'].lower().endswith('.mp3') and dur and abs(seg(f.get('length')) - dur) <= 2), video)
    except Exception:
        return video


def baixar(url, saida):
    # O acervo às vezes é lento ou corta a conexão: continua de onde parou
    for _ in range(8):
        if subprocess.run(['curl', '-sfL', '-C', '-', '--speed-limit', '20000', '--speed-time', '60', '-m', '3000', '-o', saida, url]).returncode == 0:
            return
        time.sleep(10)
    raise RuntimeError('o acervo não entregou o arquivo')


def som(entrada, saida):
    subprocess.run(['ffmpeg', '-v', 'error', '-y', '-i', entrada, '-vn', '-ac', '1', '-ar', '16000', saida], check=True)


def ouvir(modelo, wav):
    """Devolve frases [(início, fim, texto)], cortadas na pontuação, nas pausas ou quando ficam longas demais."""
    import numpy as np
    with wave.open(wav) as w:
        audio = np.frombuffer(w.readframes(w.getnframes()), np.int16).astype(np.float32) / 32768
    seg, _ = modelo.transcribe(audio, language='en', vad_filter=True, beam_size=5, word_timestamps=True, condition_on_previous_text=False)
    frases, atual = [], []

    def fechar():
        if atual:
            frases.append((atual[0].start, atual[-1].end, ''.join(p.word for p in atual).strip()))
            atual.clear()
    for s in seg:
        # Música e ruído fazem o modelo inventar falas: ficam de fora os trechos sem voz provável ou repetitivos
        if (s.no_speech_prob > 0.6 and s.avg_logprob < -0.8) or s.compression_ratio > 2.4 or s.avg_logprob < -1.3:
            continue
        for p in s.words or []:
            if atual and (p.start - atual[-1].end > 1 or p.end - atual[0].start > MAX_S or len(''.join(x.word for x in atual)) + len(p.word) > 2 * LARGURA):
                fechar()
            atual.append(p)
            if re.search(r'[.?!]["\']?$', p.word) and not re.search(r'\b(Mr|Mrs|Ms|Dr|St|Jr|Sr)\.$', p.word):
                fechar()
    fechar()
    limpas = [f for f in frases if re.search(r'\w', f[2])]
    # A mesma frase repetida muitas vezes seguidas também é invenção
    return [f for i, f in enumerate(limpas) if not (i >= 2 and f[2].lower() == limpas[i - 1][2].lower() == limpas[i - 2][2].lower())]


def tradutor():
    import torch
    from transformers import MarianMTModel, MarianTokenizer
    tok, mod = MarianTokenizer.from_pretrained(TRADUZIR), MarianMTModel.from_pretrained(TRADUZIR).eval()

    def traduzir(textos):
        ordem, saida = sorted(range(len(textos)), key=lambda i: len(textos[i])), [''] * len(textos)
        for k in range(0, len(ordem), 24):
            ids = ordem[k:k + 24]
            lote = tok(['>>pob<< ' + textos[i] for i in ids], return_tensors='pt', padding=True)
            with torch.inference_mode():
                # Sem <unk>: ele some do texto e come letras ("Ótimo" vira "timo")
                g = mod.generate(**lote, num_beams=4, max_new_tokens=120, bad_words_ids=[[tok.unk_token_id]])
            for i, t in zip(ids, tok.batch_decode(g, skip_special_tokens=True)):
                saida[i] = t.strip()
        return saida
    return traduzir


def linhas(t):
    """Duas linhas de tamanho parecido, sem cortar palavra."""
    if len(t) <= LARGURA:
        return t
    cortes = [m.start() for m in re.finditer(' ', t)]
    if not cortes:
        return t
    c = min(cortes, key=lambda x: abs(x - len(t) / 2))
    return t[:c] + '\n' + t[c + 1:]


def tempo(s):
    ms = round(s * 1000)
    return f'{ms // 3600000:02d}:{ms // 60000 % 60:02d}:{ms // 1000 % 60:02d}.{ms % 1000:03d}'


def gravar(nome, frases, nota):
    blocos = []
    for i, (a, b, t) in enumerate(frases):
        # Fica na tela o bastante para ler, sem passar por cima da próxima
        prox = frases[i + 1][0] if i + 1 < len(frases) else b + 3
        b = max(b, min(a + max(1.2, len(t) / 17), prox))
        if b > a:
            blocos.append(f"{tempo(a)} --> {tempo(b)}\n{linhas(t.replace('-->', '->').replace('&', '&amp;').replace('<', '&lt;'))}")
    with open(nome, 'w', encoding='utf8') as f:
        f.write(f'WEBVTT\n\nNOTE {nota}\n\n' + '\n\n'.join(blocos) + '\n')


def preparar():
    from faster_whisper import WhisperModel
    return WhisperModel(OUVIR, device='cpu', compute_type='int8', cpu_threads=os.cpu_count() or 4), tradutor()


def criar(modelo, traduzir, wav, saida):
    t0 = time.time(); frases = ouvir(modelo, wav); t1 = time.time()
    if len(frases) < 5:
        print(f'{saida}: quase sem falas ({len(frases)}), sem legenda', flush=True); return
    pt = traduzir([f[2] for f in frases])
    gravar(saida + '.en.vtt', frases, 'Transcrição automática feita por IA para o Nexus Play.')
    gravar(saida + '.pt.vtt', [(a, b, t) for (a, b, _), t in zip(frases, pt) if t], 'Transcrição e tradução automáticas feitas por IA para o Nexus Play.')
    print(f'{saida}: {len(frases)} falas, ouvir {t1 - t0:.0f} s, traduzir {time.time() - t1:.0f} s', flush=True)


def fazer(ids):
    alvo, falhas = {t['id']: t for t in titulos()}, 0
    modelo, traduzir = preparar()
    for i in ids:
        if i not in alvo:
            continue
        try:
            with tempfile.TemporaryDirectory() as d:
                t0, nome = time.time(), so_som(i, alvo[i]['file'])
                baixar(f"https://archive.org/download/{urllib.parse.quote(i)}/{urllib.parse.quote(nome)}", d + '/v.mp4')
                print(f'{i}: {nome} baixado em {time.time() - t0:.0f} s', flush=True)
                som(d + '/v.mp4', d + '/a.wav'); os.remove(d + '/v.mp4')
                criar(modelo, traduzir, d + '/a.wav', f'{PASTA}/{i}')
        except Exception as e:  # um filme com defeito não derruba os outros
            falhas += 1; print(f'::warning::{i}: {e}', flush=True)
    if falhas == len(ids):
        sys.exit('Nenhum filme deste grupo deu certo.')


def indice():
    d = ler(INDICE)
    for f in sorted(os.listdir(PASTA)):
        i, lang, _ = f.rsplit('.', 2)
        l = d['items'].setdefault(i, [])
        if not any(x['file'] == f for x in l):
            l.append({'file': f, 'lang': lang, 'auto': True})
        l.sort(key=lambda x: x['lang'] != 'pt')
    d['items'] = dict(sorted(d['items'].items()))
    with open(INDICE, 'w', encoding='utf8') as f:
        f.write(json.dumps(d, ensure_ascii=False, indent=1) + '\n')


if __name__ == '__main__':
    modo, *resto = sys.argv[1:] or ['']
    if modo == 'lista': lista()
    elif modo == 'fazer': fazer(resto)
    elif modo == 'indice': indice()
    elif modo == 'arquivo': criar(*preparar(), resto[0], resto[1])
    else: sys.exit(__doc__)
