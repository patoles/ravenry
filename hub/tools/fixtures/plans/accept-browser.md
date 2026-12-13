### Models in the browser
Runs on its own. Started: 2026-12-13 12:49. Not in the plan: stop and ask.
Goal: "run turbo and SenseVoice in Chrome on WebGPU on one episode and time it. If that takes under about 10 minutes, the whole thing can stay inside the extension with no server." (proposed 11:40, you: "Ok")
Rules: work the steps in order; tick a step [x] only with a Proof line holding real evidence (a command result, a number, a screenshot path you looked at); at a Gate, or at any outcome the plan did not foresee, mark it [?], write the Question and the Choices here, then stop and end your turn with the question; never skip a gate; after a hand-off, read this plan first and carry on from the first step not ticked.
Done when: Whisper large-v3-turbo and SenseVoice have each run inside Chrome on this Mac on One-Punch Man #01 (24 min), with wall time, model download size, peak memory, and in-cue kana CER from bench/asr/score.py compared with the Python runs (15.4 % turbo, 22.5 % SenseVoice), and the line filter rerun on the browser outputs.

- [x] Do: Whisper large-v3-turbo in headless Chrome 158 on WebGPU (transformers.js or onnxruntime-web), on the same VAD 0.2 segments as the Python run; wall time, download size, peak memory, CER.
  - Proof: bench/asr/scores/-dUOzVp6-Y0.vad02.turbo-web.json: in-cue kana CER 15.3 % (Python 15.4), rtf_asr 0.165 = 241 s for 1460 s of audio, device webgpu (Apple metal-3 adapter), fp16 encoder + decoder, 1.62 GB download, 10.5 s compile, 7.4 GB peak memory (GPU + renderer); greedy decode, no beam search in transformers.js (13:40)
- [x] Do: SenseVoice in the same Chrome (sherpa-onnx WebAssembly, or onnxruntime-web), same segments; wall time, download size, CER.
  - Proof: bench/asr/scores/-dUOzVp6-Y0.vad02.sensevoice-web.json: in-cue kana CER 22.1 % (Python 22.5), rtf_asr 0.170 = 249 s (sherpa-onnx WASM, single thread, 10x slower than native), 240 MB download, 0.9 GB memory (13:40)
- [x] Do: Line filter (bench/asr/linefilter.py rule as is) on the two browser outputs; precision and kept lines vs the Python outputs (78 kept, 99 % hand-checked).
  - Proof: bench/asr/scores/-dUOzVp6-Y0.linefilter-web.json: browser + browser 79 kept at 94.9 % automatic precision (Python 78 at 93.6 %); not hand-checked (13:40)
- [x] Branch: do both models together finish One-Punch Man in <= 10 min inside Chrome, with the filter still >= 90 % precise?
  - [x] Yes: the extension runs everything locally, no server
    - Proof: 8.4 min one after the other (241 + 249 s decode + about 12 s load), 4.9 min both at once in two tabs, filter 94.9 % (13:40)
  - [-] No: Gate, ask you: local helper app, server, or smaller models

Log:
- 12:49 Plan written after your "Ok"; step 1 handed to an agent
- 13:40 Steps 1 to 3 done: turbo 241 s at 15.3 %, SenseVoice 249 s at 22.1 %, filter 79 kept at 94.9 %
- 13:40 Step 4: Yes, 8.4 min for both models in Chrome; everything can stay in the extension
- 13:40 Plan complete: all steps done
