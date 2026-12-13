### Better Japanese transcripts
Runs on its own. Started: 2026-12-13 02:35. Not in the plan: stop and ask.
Goal: ""measure a cloud model (Whisper large or Gemini on the episode audio) on the same 3 episodes. If it lands at 10 % or better, the filtering problem mostly goes away and the cost is cents per episode." (agreed with you 02:34; "Yes"). Plus the line filter: teach only lines we are confident in."
Rules: work the steps in order; tick a step [x] only with a Proof line holding real evidence (a command result, a number, a screenshot path you looked at); at a Gate, or at any outcome the plan did not foresee, mark it [?], write the Question and the Choices here, then stop and end your turn with the question; never skip a gate; after a hand-off, read this plan first and carry on from the first step not ticked.
Done when: every model below is scored on the 3 episodes with bench/asr/score.py (whole CER, in-cue kana CER, lines usable, RTF or cost per episode), and the line filter reports precision (share of kept lines with kana CER <= 10 %) and yield (kept lines per episode).

- [x] Do: Local strong models on One-Punch Man, Marginal Prince, Monster Strike: Whisper large-v3 (faster-whisper, cached) and kotoba-whisper v2 (Japanese-tuned), same VAD and scoring as the SenseVoice runs, compared with SenseVoice VAD 0.2.
  - Proof: in-cue kana CER on the same VAD 0.2 segments (bench/asr/scores/table.md lines 24, 36, 44, checked with grep): large-v3-turbo 15.4 / 6.0 / 6.3 % (One-Punch Man / Marginal Prince / Monster Strike) vs SenseVoice 22.5 / 8.0 / 9.7; large-v3 16.9 / 6.9 / 6.8; kotoba v2 20.4 / 10.1 / 10.1. Turbo is best on all 3; clean scenes 7 %, loud music 18 to 27 %. Lines usable 61 / 71 / 75 % (text-aligned). Turbo invents 10 to 18 lines per episode (mostly ご視聴ありがとうございました on songs). RTF 0.14 on the Mac GPU (fp16, MPS). Whisper's own vad_filter is worse (35 to 37 % on One-Punch Man). No local model reaches 10 % on One-Punch Man; even decoding the exact caption spans gives 12.4 to 15.8 %. (04:36)
- [x] Gate: Cloud models need an API key and send the episode audio to that service. Which services, with which key?
  - Question: Local turbo is at 6 % on the two calm episodes but 15.4 % on One-Punch Man (loud music). Which cloud services may get the 3 episodes' audio (about 75 min in total), and where is the key? I can't look up keys myself: the permission check blocked my search.
  - Choices: OpenAI gpt-4o-transcribe (give me the env var or file holding the key) | Gemini 2.5 (same) | both | skip cloud, go to the line filter with local models
  - Answer: skip cloud, go to the line filter with local models (11:30)
- [-] Do: Cloud models on the same 3 episodes (the services chosen at the gate), with cost per episode.
  - Skipped: you chose "skip cloud, go to the line filter with local models" at the gate (11:30)
- [x] Do: Line filter over the best sources: keep a line only when the model is confident or two models agree; report precision and yield per episode. Target: >= 90 % precision with >= 20 kept lines per episode.
  - Proof: `.venv/bin/python -I linefilter.py` (bench/asr, table in scores/linefilter.md): rule = no stock phrase, SenseVoice agrees within 10 %, turbo mean word prob >= 0.88 (picked leave-one-episode-out). Kept 78 / 116 / 167 lines (One-Punch Man / Marginal Prince / Monster Strike), automatic precision 93.6 / 94.0 / 88.6 %; hand check of all 31 lines the judge failed: 99 / 96 / 91 % (97 % on Monster Strike without 10 uncaptioned ad lines). Real errors kept: 9, mostly names and game terms. Without the filter 57 / 71 / 67 % of lines are right. (11:32)
- [x] Branch: does the best single source reach <= 10 % in-cue kana CER on all 3 episodes?
  - [-] Yes: lessons can use the full transcript of that source
  - [x] No: lessons use filtered lines only
    - Proof: best single source is turbo at 15.4 / 6.0 / 6.3 % in-cue kana CER (bench/asr/scores/table.md); One-Punch Man misses 10 % (11:32)

Log:
- 02:35 Plan written after your "Yes"; step 1 (Whisper large-v3, turbo, kotoba-whisper v2 on the 3 episodes) handed to an agent
- 04:36 Step 1 done: Whisper large-v3-turbo best everywhere, 15.4 / 6.0 / 6.3 % in-cue kana CER (SenseVoice 22.5 / 8.0 / 9.7)
- 04:36 Step 2 gate: asked which cloud services and keys
- 11:30 Step 2: you chose "skip cloud, go to the line filter with local models"
- 11:30 Step 3 skipped (no cloud); step 4 line filter started
- 11:32 Step 4 done: filter keeps 78 / 116 / 167 lines at 99 / 96 / 91 % hand-checked precision
- 11:32 Step 5: No, One-Punch Man at 15.4 %; lessons use filtered lines only
- 11:32 Plan complete: all steps done
