# ZIPA-small (zipa-small-crctc-500k) for sherpa-onnx

Phone recognizer: Zipformer2 CTC acoustic model that outputs International Phonetic Alphabet
symbols (127 tokens: `<blk>`, `<sos/eos>`, `<unk>`, word boundary `▁`, and 123 IPA code points).
Model by the ZIPA authors, published at https://huggingface.co/anyspeech/zipa-small-crctc-500k under CC-BY-4.0. This folder holds
`model.q4.onnx` and `tokens.txt` with descriptive metadata appended. `model.q4.onnx` is Pronunciada's 52 MB
copy of the model: the weights of its matrix multiplications are stored in 4 or 8 bits (MatMulNBits),
the other weights in float16, and the arithmetic stays in 32-bit floats; it needs ONNX Runtime 1.23
or newer (sherpa-onnx 2.0.3 ships a newer one). `model.onnx`, when present, is the ZIPA authors' file
unchanged. Appending metadata changes no output.

## Use with sherpa-onnx

    sherpa-onnx-offline --zipformer-ctc-model=model.q4.onnx --tokens=tokens.txt input.wav

Python: `sherpa_onnx.OfflineRecognizer.from_zipformer_ctc(model="model.q4.onnx", tokens="tokens.txt")`.
Greedy search gives the collapsed phone sequence; on practice clips it equals the token sequence of
the Pronunciada repository's own greedy decode.

## Inputs and outputs

- `x`: float32 `[N, T, 80]` log-mel fbank (kaldi-native-fbank with sherpa-onnx's default feature
  options: 16 kHz, 25 ms window, 10 ms shift, povey window, pre-emphasis 0.97, dither 0,
  snip_edges false, 80 bins, 20 Hz to 7600 Hz, log power, no normalisation); `x_lens`: int64 `[N]`.
- `log_probs`: float32 `[N, T', 127]`, `log_probs_len`: int64 `[N]`, with T' = (T - 7) // 2 (T >= 9).

## Known differences from sherpa-onnx's Zipformer CTC conventions

- Subsampling is 2 (one output frame per 20 ms), while `OfflineZipformerCtcModel::SubsamplingFactor()`
  returns 4: sherpa-onnx timestamps are twice the true time. The start of output frame j is
  0.02 j + 0.03 s.
- Input shorter than 9 fbank frames (about 90 ms) gives no output frame; Pronunciada pads such
  input with log(float32 eps).

## Scoring variants

`*.scoring.onnx` carry encoder activations as extra graph outputs (names in manifest.json); Pronunciada's
scorer reads them. sherpa-onnx can load them (extra outputs are computed and ignored), but they are meant
for direct ONNX Runtime use.

## Licence

CC-BY-4.0 (model and tokens, from the ZIPA release). Attribution: ZIPA, https://huggingface.co/anyspeech/zipa-small-crctc-500k.
