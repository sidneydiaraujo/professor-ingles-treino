// Treino de pronúncia: grava, avalia com o pronunciada (WebAssembly, no aparelho) e mostra som por som.
{
const $ = id => document.getElementById(id);
const esc = s => String(s).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const store = {
  get(k, d) { try { const v = localStorage.getItem(k); return v == null ? d : JSON.parse(v); } catch { return d; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} }
};
const hoje = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`; };
// strictness do pronunciada (0 = tolerante, 1 = exigente). Teste de 11/12/2026 com voz sintética: em 0,5 a frase
// errada ficou 97 contra 99 da certa; em 1 ficou 81 contra 98. Padrão 0,8; o aluno escolhe na tela.
const rigor = () => +($('rigor')?.value || 0.8);

// Dicas em português para os sons que mais pegam falante de PT-BR (símbolos IPA)
const DICAS = {
  'θ': 'TH sem voz (think): ponta da língua entre os dentes e sopre. Não é T nem F.',
  'ð': 'TH com voz (this, the): língua entre os dentes e faça a garganta vibrar. Não é D.',
  'ɪ': 'I curto (sit, this): mais aberto e rápido que o nosso I, quase um "ê" fechado.',
  'i': 'I longo (meet, sheet): segure o "iii" mais tempo, sorrindo.',
  'h': 'H aspirado (how, help): só ar saindo, como embaçar um vidro. Não raspe a garganta como no R carioca.',
  'ɹ': 'R inglês (ready): enrole a língua para trás sem tocar no céu da boca.',
  'ɝ': 'ER (third, work): R inglês com a vogal, língua enrolada para trás.',
  'ɚ': 'ER fraco (better, later): um R inglês curto no fim, sem "ê".',
  'æ': 'Æ ("that", "plan"): boca bem aberta, entre "é" e "á".',
  'ʌ': 'Som de "but", "up": um "â" curto e relaxado.',
  'ə': 'Schwa: vogal fraca e curta, quase engolida.',
  'ʊ': 'U curto (good, put): curto e relaxado, sem esticar.',
  'u': 'U longo (do, you): lábios arredondados, mais longo.',
  'ŋ': 'NG final (working): termine no fundo da boca, sem soltar um "gue".',
  'l': 'L final (feel, will): a língua encosta atrás dos dentes; não vire "u".',
  'w': 'W (we, work): lábios bem arredondados antes de abrir.',
  'v': 'V (very): dentes de cima no lábio de baixo, com voz. Não é B.',
  'z': 'Z (is, was): com zumbido; o S final de verbo costuma soar Z.',
  't': 'T final: solte de leve ou segure; não acrescente "i" ("worki" não).',
  'd': 'D final (planned): termine no D sem acrescentar vogal ("plannedi" não).',
  'dʒ': 'J de "job": como "dj".',
  'tʃ': 'CH de "check": como "tch".',
  'ʃ': 'SH (should): como o nosso "ch" de "chave".',
  'ɛ': 'É curto (get, help).',
  'ɑ': 'A aberto e longo (start, part).',
  'ɔ': 'Ó aberto (thought, talk).',
  'oʊ': 'OU (go, know): comece em "ô" e feche em "u".',
  'eɪ': 'EI (day, make): comece em "ê" e deslize para "i".'
};
const dica = p => DICAS[p] || DICAS[p.replace(/[ːˈˌ]/g, '')] || '';
const DICA_TONICA = 'Sílaba tônica: em inglês a sílaba forte é mais longa e mais alta; as outras ficam fracas. Ouça o modelo e exagere a forte.';

let grupos = [], alvos = {}, gi = 0, fi = 0, scorer = null, ocupado = false, gravador = null, ultimoAudio = null;
let sessao = store.get('sessao', { data: hoje(), tentativas: [] });
if (sessao.data !== hoje()) sessao = { data: hoje(), tentativas: [] };

function msg(t, err) { $('msg').textContent = t; $('msg').className = 'msg' + (err ? ' err' : ''); }
function frase() { return grupos[gi]?.frases[fi] || ''; }
function render() {
  const g = grupos[gi];
  $('foco').textContent = g ? `Foco: ${g.foco}` : '';
  $('ref').textContent = g ? g.frases[fi] : '';
  pronto();
}
function pronto() {
  $('gravar').disabled = !scorer || ocupado;
  if (scorer && frase() && !alvos[frase()]) msg('Esta frase ainda não tem os sons esperados: peça ao professor para rodar o workflow "pronunciada web".', true);
}

// ---------- carregamento do avaliador (pron/: gerado pelo workflow) ----------
const ARQS = [['pron/models/model.onnx', 52.4e6], ['pron/models/pronunciada-en.bin', 3.2e6]];
let recebidos = 0, total = ARQS.reduce((a, x) => a + x[1], 0);
function barra() {
  $('cargaBar').style.width = Math.min(100, 100 * recebidos / total) + '%';
  $('cargaMb').textContent = `${(recebidos / 1e6).toFixed(1)} de ${(total / 1e6).toFixed(0)} MB`;
}
async function baixar(url) {
  const r = await fetch(url);
  if (!r.ok) throw new Error('não achei ' + url);
  if (!r.body) { const b = new Uint8Array(await r.arrayBuffer()); recebidos += b.length; barra(); return b; }
  const partes = [], leitor = r.body.getReader(); let n = 0;
  for (;;) { const { done, value } = await leitor.read(); if (done) break; partes.push(value); n += value.length; recebidos += value.length; barra(); }
  const b = new Uint8Array(n); let o = 0; for (const p of partes) { b.set(p, o); o += p.length; } return b;
}
function moduloWasm() {
  return new Promise((ok, falha) => {
    window.Module = { locateFile: f => 'pron/' + f, onRuntimeInitialized: () => ok(window.Module), onAbort: e => falha(new Error('o módulo parou: ' + e)) };
    const s = document.createElement('script'); s.src = 'pron/pronunciada-wasm-main.js'; s.onerror = () => falha(new Error('não achei pron/pronunciada-wasm-main.js')); document.body.appendChild(s);
  });
}
async function carregar() {
  try {
    const [mod, modelo, idioma, lista] = await Promise.all([moduloWasm(), baixar(ARQS[0][0]), baixar(ARQS[1][0]), fetch('pron/alvos.json').then(r => r.ok ? r.json() : [])]);
    for (const x of lista) alvos[x.text] = x.target;
    $('cargaTxt').textContent = 'Abrindo o modelo…';
    await new Promise(r => setTimeout(r, 30));
    scorer = createPronunciationScorer(mod, modelo, idioma);
    $('carga').classList.add('pronta'); $('cargaTxt').textContent = 'Avaliador pronto'; $('cargaMb').textContent = '';
    pronto();
  } catch (e) {
    $('cargaTxt').textContent = 'O avaliador não carregou'; msg(String(e.message || e) + '. Recarregue a página.', true);
  }
}

fetch('frases.json').then(r => r.json()).then(d => {
  grupos = d;
  $('grupo').innerHTML = d.map((g, i) => `<option value="${i}">${esc(g.grupo)}: ${esc(g.foco)}</option>`).join('');
  const ult = store.get('pos', { gi: 0, fi: 0 });
  gi = Math.min(ult.gi, d.length - 1); fi = Math.min(ult.fi, d[gi].frases.length - 1);
  $('grupo').value = gi; render();
}).catch(() => msg('Não achei frases.json.', true));

const ir = (g, f) => { gi = g; fi = f; store.set('pos', { gi, fi }); msg(''); render(); };
$('grupo').onchange = e => ir(+e.target.value, 0);
$('rigor').value = String(store.get('rigor', 0.8));
$('rigor').onchange = e => store.set('rigor', +e.target.value);
$('prox').onclick = () => ir(gi, (fi + 1) % grupos[gi].frases.length);
$('ant').onclick = () => { const n = grupos[gi].frases.length; ir(gi, (fi - 1 + n) % n); };

// ---------- voz modelo: síntese do próprio aparelho ----------
$('ouvir').onclick = () => {
  const t = frase(); if (!t) return;
  if (!('speechSynthesis' in window)) { msg('Este navegador não tem voz em inglês.', true); return; }
  speechSynthesis.cancel();
  const u = new SpeechSynthesisUtterance(t); u.lang = 'en-US'; u.rate = 0.9;
  const v = speechSynthesis.getVoices().find(v => v.lang === 'en-US') || speechSynthesis.getVoices().find(v => v.lang.startsWith('en'));
  if (v) u.voice = v;
  u.onend = () => msg('Agora repita.');
  speechSynthesis.speak(u);
};
$('minha').onclick = () => { if (ultimoAudio) new Audio(ultimoAudio).play().catch(() => msg('Não consegui tocar a gravação.', true)); };

// ---------- gravação: toque para começar, toque de novo para parar ----------
async function para16k(buf) {
  const ctx = new (window.AudioContext || window.webkitAudioContext)();
  const a = await ctx.decodeAudioData(buf).finally(() => ctx.close());
  const off = new OfflineAudioContext(1, Math.ceil(a.duration * 16000), 16000);
  const src = off.createBufferSource(); src.buffer = a; src.connect(off.destination); src.start();
  return (await off.startRendering()).getChannelData(0).slice();
}
function botao(estado) {
  const b = $('gravar'); b.classList.toggle('rec', estado === 'grav');
  b.textContent = estado === 'grav' ? 'Parar e avaliar' : estado === 'aval' ? 'Avaliando…' : 'Falar agora';
}
$('gravar').onclick = async () => {
  if (gravador) { gravador.stop(); return; }
  if (!scorer || ocupado) return;
  const t = frase(), alvo = alvos[t];
  if (!alvo) { pronto(); return; }
  let stream;
  try { stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: true } }); }
  catch { msg('Sem acesso ao microfone: libere a permissão do navegador para este site.', true); return; }
  const pedacos = []; gravador = new MediaRecorder(stream);
  gravador.ondataavailable = e => e.data.size && pedacos.push(e.data);
  gravador.onstop = async () => {
    stream.getTracks().forEach(x => x.stop()); gravador = null; ocupado = true; botao('aval'); pronto();
    try {
      const blob = new Blob(pedacos, { type: pedacos[0]?.type || 'audio/webm' });
      if (ultimoAudio) URL.revokeObjectURL(ultimoAudio);
      ultimoAudio = URL.createObjectURL(blob); $('minha').hidden = false;
      const amostras = await para16k(await blob.arrayBuffer());
      if (amostras.length < 16000 * 0.5) throw new Error('gravação curta demais; segure até terminar a frase');
      await new Promise(r => setTimeout(r, 30));
      const t0 = performance.now();
      const r = scorer.score(amostras, 16000, alvo, rigor());
      if (r.error) throw new Error(r.error);
      mostrar(t, r);
      msg(`${(amostras.length / 16000).toFixed(1)} s avaliados em ${Math.round(performance.now() - t0)} ms.` + (r.warnings?.length ? ' Aviso: ' + r.warnings.join('; ') : ''));
    } catch (e) { msg('Não deu: ' + (e.message || e), true); }
    ocupado = false; botao(); pronto();
  };
  gravador.start(); botao('grav'); msg('Gravando… fale a frase e toque em "Parar e avaliar".');
};

// ---------- resultado ----------
const cem = x => x == null || x < 0 ? null : Math.round(100 * x);
function cor(s) { return s >= 80 ? 'ok' : s >= 60 ? 'mid' : 'bad'; }

function mostrar(ref, r) {
  const sc = r.scores || {};
  const notas = [['Pronúncia', cem(r.prob)], ['Precisão', cem(sc.accuracy)], ['Fluência', cem(sc.fluency)], ['Completude', cem(r.completeness)], ['Entonação', cem(sc.prosodic)]].filter(x => x[1] != null);
  $('scores').innerHTML = notas.map(([n, v], i) => `<div class="${i ? '' : 'hero'}"><b class="${cor(v)}" style="background:none">${v}</b><span>${n}</span></div>`).join('');
  const words = (r.words || []).map(w => ({
    w: w.text, s: cem(w.prob) ?? 0,   // prob (0 a 1); o campo score vem em outra escala tonica: cem(w.stress_prob),
    tipo: w.omitted ? 'Omission' : (w.prob < 0.5 ? 'Mispronunciation' : 'None'),
    ph: (w.phones || []).map(p => ({ p: p.ipa, s: cem(p.prob) ?? 0 }))
  }));
  $('words').innerHTML = words.map((w, i) => {
    const cl = w.tipo === 'Omission' ? 'om' : cor(w.s);
    return `<button class="w ${cl}" data-i="${i}">${esc(w.w)} <small>${w.tipo === 'Omission' ? 'faltou' : w.s}</small></button>`;
  }).join('');
  $('det').innerHTML = '';
  $('words').onclick = e => { const b = e.target.closest('.w'); if (b) detalhe(words[+b.dataset.i]); };
  const pior = words.filter(w => w.tipo !== 'Omission').sort((a, b) => a.s - b.s)[0];
  if (pior && pior.s < 80) detalhe(pior);
  $('res').hidden = false;
  sessao.tentativas.push({ hora: new Date().toTimeString().slice(0, 5), frase: ref, ouvido: '', notas: Object.fromEntries(notas), palavras: words });
  store.set('sessao', sessao); hist();
}

function detalhe(w) {
  if (!w) return;
  const dicas = [...new Set(w.ph.filter(p => p.s < 70).map(p => dica(p.p)).filter(Boolean))];
  if (w.tonica != null && w.tonica < 50) dicas.push(DICA_TONICA);
  $('det').innerHTML = `<h2>${esc(w.w)}: ${w.tipo === 'Omission' ? 'não falada' : w.s + ' de 100'}${w.tonica != null ? ` · tônica ${w.tonica}` : ''}</h2>
    <div class="ph">${w.ph.map(p => `<span class="${cor(p.s)}">/${esc(p.p)}/ <small>${p.s}</small></span>`).join('')}</div>
    ${dicas.map(d => `<div class="tip">${esc(d)}</div>`).join('')}`;
}

function fracos() {
  const m = {};
  for (const t of sessao.tentativas) for (const w of t.palavras) for (const p of w.ph) {
    (m[p.p] ||= { n: 0, soma: 0, ex: new Set() }); m[p.p].n++; m[p.p].soma += p.s; if (p.s < 70) m[p.p].ex.add(w.w);
  }
  return Object.entries(m).map(([p, v]) => ({ p, media: Math.round(v.soma / v.n), n: v.n, ex: [...v.ex] })).filter(x => x.media < 80).sort((a, b) => a.media - b.media);
}

function hist() {
  $('hist').innerHTML = sessao.tentativas.map(t => `<li><b>${esc(t.notas['Pronúncia'] ?? '?')}</b> · ${esc(t.hora)} · ${esc(t.frase)}</li>`).join('') || '<li>Nenhuma tentativa ainda.</li>';
}

function resumo() {
  const ts = sessao.tentativas;
  const media = k => { const v = ts.map(t => t.notas[k]).filter(x => x != null); return v.length ? Math.round(v.reduce((a, b) => a + b, 0) / v.length) : '-'; };
  const L = [`# Sessão ${sessao.data} (treino de pronúncia, pronunciada, rigor ${rigor()})`, '', `Tentativas: ${ts.length}. Média: pronúncia ${media('Pronúncia')}, precisão ${media('Precisão')}, fluência ${media('Fluência')}, entonação ${media('Entonação')}.`, '', '## Sons mais fracos (média < 80)'];
  const f = fracos();
  L.push(...(f.length ? f.slice(0, 8).map(x => `- /${x.p}/ média ${x.media} em ${x.n} ocorrências${x.ex.length ? '; erros em: ' + x.ex.slice(0, 6).join(', ') : ''}`) : ['- nenhum abaixo de 80']));
  L.push('', '## Tentativas');
  for (const t of ts) {
    const ruins = t.palavras.filter(w => w.tipo !== 'None' || w.s < 70 || (w.tonica != null && w.tonica < 50)).map(w => `${w.w}${w.tipo === 'Omission' ? ' [não falada]' : ''} ${w.s}${w.tonica != null && w.tonica < 50 ? ' tônica ' + w.tonica : ''} (${w.ph.filter(p => p.s < 70).map(p => '/' + p.p + '/ ' + p.s).join(' ')})`);
    L.push(`- ${t.hora} "${t.frase}": ${Object.entries(t.notas).map(([k, v]) => k + ' ' + v).join(', ')}${ruins.length ? '\n  - problemas: ' + ruins.join('; ') : ''}`);
  }
  L.push('', 'Professor: registre em sessoes/' + sessao.data + '.md e monte o próximo treino focado nos sons mais fracos.');
  return L.join('\n');
}

$('copiar').onclick = async () => {
  const t = resumo(); $('resumo').value = t; $('resumo').hidden = false;
  try { await navigator.clipboard.writeText(t); msg('Resumo copiado. Cole no Claude.'); }
  catch { $('resumo').select(); msg('Não consegui copiar sozinho: o texto está selecionado abaixo, copie manualmente.'); }
};
$('limpar').onclick = () => { if ($('limpar').dataset.c) { sessao = { data: hoje(), tentativas: [] }; store.set('sessao', sessao); hist(); $('resumo').hidden = true; $('limpar').textContent = 'Nova sessão'; delete $('limpar').dataset.c; msg('Sessão zerada.'); } else { $('limpar').dataset.c = 1; $('limpar').textContent = 'Toque de novo para apagar'; } };

hist();

// #demo: resultado de exemplo no formato do pronunciada, sem carregar o modelo (dados fictícios)
if (location.hash === '#demo') {
  const P = (ipa, s) => ({ ipa, prob: s / 100 });
  const W = (text, s, ph, extra) => ({ text, prob: s / 100, omitted: false, phones: ph, ...extra });
  sessao = { data: hoje(), tentativas: [] }; store.set = () => {};
  $('carga').classList.add('pronta'); $('cargaTxt').textContent = 'Demonstração (sem modelo)';
  mostrar('I think this is the third thing on the list.', { prob: 0.71, completeness: 1, scores: { accuracy: 0.68, fluency: 0.84, prosodic: 0.76, total: 0.71 }, warnings: [],
    words: [W('I', 98, [P('aɪ', 98)]), W('think', 42, [P('θ', 18), P('ɪ', 74), P('ŋ', 60), P('k', 90)]), W('this', 81, [P('ð', 66), P('ɪ', 88), P('s', 92)]), W('is', 93, [P('ɪ', 90), P('z', 95)]), W('the', 88, [P('ð', 80), P('ə', 95)]),
      W('third', 55, [P('θ', 30), P('ɝ', 70), P('d', 66)]), W('thing', 47, [P('θ', 22), P('ɪ', 70), P('ŋ', 58)]), W('on', 95, [P('ɑ', 94), P('n', 96)]), W('the', 90, [P('ð', 85), P('ə', 95)]), W('list', 77, [P('l', 72), P('ɪ', 79), P('s', 88), P('t', 70)], { stress_prob: 0.42 })] });
  msg('Exemplo de demonstração (dados fictícios).');
} else {
  carregar();
}
}
