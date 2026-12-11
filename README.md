# Página de treino

`index.html`, `treino.js`, `frases.json` e `pron/` (gerada pelo workflow "pronunciada web", fora do git: `bash scripts/baixar-pronunciada.sh`). Abrir por HTTP(S), não por arquivo (o `fetch` das frases e o microfone exigem).

- Local: `python -m http.server 8765` nesta pasta e abrir http://127.0.0.1:8765 (localhost libera o microfone).
- Celular: pela URL do GitHub Pages.
- Ver sem chave: `index.html#demo` (dados fictícios).

## Avaliador (pronunciada)
Roda no aparelho (WebAssembly). O workflow `.github/workflows/pronunciada-web.yml` compila do fonte e calcula os sons
esperados de cada frase. Trocou `frases.json`? Faça push (o workflow roda sozinho), depois `bash scripts/baixar-pronunciada.sh`.

## Fluxo com o Claude
Treine > "Copiar resumo para o professor" > cole no Claude com este repositório aberto > ele registra em
`sessoes/AAAA-MM-DD.md` e escolhe o próximo foco.
