# Página de treino

`index.html` + `frases.json`. Abrir por HTTP(S), não por arquivo (o `fetch` das frases e o microfone exigem).

- Local: `python -m http.server 8765` nesta pasta e abrir http://127.0.0.1:8765 (localhost libera o microfone).
- Celular: pela URL do GitHub Pages.
- Ver sem chave: `index.html#demo` (dados fictícios).

## Criar o recurso no Azure (uma vez)
1. portal.azure.com > Criar recurso > "Speech" (Serviços de Fala).
2. Região: Brazil South (ou East US); tipo de preço **Free F0** (5 h de áudio por mês grátis).
3. Em "Chaves e ponto de extremidade", copie a Chave 1 e a região; cole na página em "Configuração do Azure".

Ou pela CLI: `az login`, depois
`az cognitiveservices account create -n professor-ingles-fala -g <grupo> -l brazilsouth --kind SpeechServices --sku F0 --yes`
e `az cognitiveservices account keys list -n professor-ingles-fala -g <grupo>`.

## Fluxo com o Claude
Treine > "Copiar resumo para o professor" > cole no Claude com este repositório aberto > ele registra em
`sessoes/AAAA-MM-DD.md` e escolhe o próximo foco. Para trocar frases, edite `frases.json` (grupo, foco, frases).
