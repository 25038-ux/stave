# Voice providers — placeholders only

STAVE ships the browser-native path: the Web Speech API for speech-to-text
and `speechSynthesis` for text-to-speech. Every provider below is a
**placeholder**: all values are empty, and no key ever ships in client source.
A cloud provider can only be enabled through a same-origin proxy that holds
the secret server-side.

Catalog: **126 entries**, mirrored from `/control/voice-providers.json`. Generated 2026-12-16T03:23Z.
<!-- voice-providers-30 -->

| Provider | Kind | Licence | Free tier | Env var |
| --- | --- | --- | --- | --- |
| `web-speech` | stt, tts | browser | yes | `VOICE_WEB_SPEECH` |
| `piper` | tts | MIT | yes | `VOICE_PIPER` |
| `kokoro` | tts | Apache-2.0 | yes | `VOICE_KOKORO` |
| `coqui-tts` | tts | MPL-2.0 | yes | `VOICE_COQUI_TTS` |
| `xtts-v2` | tts, sts | Coqui Public Model License | yes | `VOICE_XTTS_V2` |
| `espeak-ng` | tts | GPL-3.0 | yes | `VOICE_ESPEAK_NG` |
| `marytts` | tts | LGPL-2.1 | yes | `VOICE_MARYTTS` |
| `mimic3` | tts | MIT | yes | `VOICE_MIMIC3` |
| `festival` | tts | MIT-style | yes | `VOICE_FESTIVAL` |
| `bark` | tts | MIT | yes | `VOICE_BARK` |
| `tortoise-tts` | tts | Apache-2.0 | yes | `VOICE_TORTOISE_TTS` |
| `styletts2` | tts | MIT | yes | `VOICE_STYLETTS2` |
| `vits` | tts | MIT | yes | `VOICE_VITS` |
| `fastspeech2` | tts | Apache-2.0 | yes | `VOICE_FASTSPEECH2` |
| `glow-tts` | tts | Apache-2.0 | yes | `VOICE_GLOW_TTS` |
| `tacotron2` | tts | BSD-3-Clause | yes | `VOICE_TACOTRON2` |
| `melotts` | tts | MIT | yes | `VOICE_MELOTTS` |
| `matcha-tts` | tts | MIT | yes | `VOICE_MATCHA_TTS` |
| `parler-tts` | tts | Apache-2.0 | yes | `VOICE_PARLER_TTS` |
| `f5-tts` | tts | MIT code / CC-BY-NC weights | yes | `VOICE_F5_TTS` |
| `fish-speech` | tts | see upstream | yes | `VOICE_FISH_SPEECH` |
| `chattts` | tts | AGPL-3.0 | yes | `VOICE_CHATTTS` |
| `cosyvoice` | tts, sts | Apache-2.0 | yes | `VOICE_COSYVOICE` |
| `indextts` | tts | Apache-2.0 | yes | `VOICE_INDEXTTS` |
| `orpheus-tts` | tts | Apache-2.0 | yes | `VOICE_ORPHEUS_TTS` |
| `dia` | tts | Apache-2.0 | yes | `VOICE_DIA` |
| `sesame-csm` | tts | Apache-2.0 | yes | `VOICE_SESAME_CSM` |
| `zonos` | tts | Apache-2.0 | yes | `VOICE_ZONOS` |
| `outetts` | tts | Apache-2.0 | yes | `VOICE_OUTETTS` |
| `spark-tts` | tts | Apache-2.0 | yes | `VOICE_SPARK_TTS` |
| `megatts` | tts | Apache-2.0 | yes | `VOICE_MEGATTS` |
| `higgs-audio` | tts, stt | Apache-2.0 | yes | `VOICE_HIGGS_AUDIO` |
| `vibevoice` | tts | MIT | yes | `VOICE_VIBEVOICE` |
| `chatterbox` | tts | MIT | yes | `VOICE_CHATTERBOX` |
| `moshi` | stt, tts, sts | MIT code / CC-BY-4.0 weights | yes | `VOICE_MOSHI` |
| `qwen-tts` | tts | Apache-2.0 | yes | `VOICE_QWEN_TTS` |
| `step-audio` | stt, tts | Apache-2.0 | yes | `VOICE_STEP_AUDIO` |
| `glm-4-voice` | stt, tts | MIT | yes | `VOICE_GLM_4_VOICE` |
| `llama-omni` | stt, tts | Llama license | yes | `VOICE_LLAMA_OMNI` |
| `gpt-sovits` | tts, sts | MIT | yes | `VOICE_GPT_SOVITS` |
| `openvoice` | tts, sts | MIT | yes | `VOICE_OPENVOICE` |
| `rvc` | sts | MIT | yes | `VOICE_RVC` |
| `seed-vc` | sts | GPL-3.0 | yes | `VOICE_SEED_VC` |
| `knn-vc` | sts | MIT | yes | `VOICE_KNN_VC` |
| `whisper` | stt | MIT | yes | `VOICE_WHISPER` |
| `whisper-cpp` | stt | MIT | yes | `VOICE_WHISPER_CPP` |
| `faster-whisper` | stt | MIT | yes | `VOICE_FASTER_WHISPER` |
| `whisperx` | stt, diarization | BSD-2-Clause | yes | `VOICE_WHISPERX` |
| `vosk` | stt | Apache-2.0 | yes | `VOICE_VOSK` |
| `vosk-browser` | stt | Apache-2.0 | yes | `VOICE_VOSK_BROWSER` |
| `sherpa-onnx` | stt, tts, vad | Apache-2.0 | yes | `VOICE_SHERPA_ONNX` |
| `moonshine` | stt | see upstream | yes | `VOICE_MOONSHINE` |
| `wav2vec2` | stt | MIT | yes | `VOICE_WAV2VEC2` |
| `hubert` | stt | MIT | yes | `VOICE_HUBERT` |
| `nemo-parakeet` | stt | Apache-2.0 | yes | `VOICE_NEMO_PARAKEET` |
| `nemo-canary` | stt, stt-translate | Apache-2.0 | yes | `VOICE_NEMO_CANARY` |
| `deepspeech` | stt | MPL-2.0 | yes | `VOICE_DEEPSPEECH` |
| `kaldi` | stt | Apache-2.0 | yes | `VOICE_KALDI` |
| `speechbrain` | stt, tts, diarization | Apache-2.0 | yes | `VOICE_SPEECHBRAIN` |
| `transformers-js` | stt, tts | Apache-2.0 | yes | `VOICE_TRANSFORMERS_JS` |
| `onnxruntime-web` | runtime | MIT | yes | `VOICE_ONNXRUNTIME_WEB` |
| `silero-vad` | vad | MIT | yes | `VOICE_SILERO_VAD` |
| `webrtcvad` | vad | MIT | yes | `VOICE_WEBRTCVAD` |
| `webrtcvad-wasm` | vad | MIT | yes | `VOICE_WEBRTCVAD_WASM` |
| `ten-vad` | vad | Apache-2.0 | yes | `VOICE_TEN_VAD` |
| `rnnoise` | noise | BSD-3-Clause | yes | `VOICE_RNNOISE` |
| `deepfilternet` | noise | MIT/Apache-2.0 | yes | `VOICE_DEEPFILTERNET` |
| `speexdsp` | noise | BSD-3-Clause | yes | `VOICE_SPEEXDSP` |
| `webrtc-ns` | noise | BSD-3-Clause | yes | `VOICE_WEBRTC_NS` |
| `resemble-enhance` | noise | MIT | yes | `VOICE_RESEMBLE_ENHANCE` |
| `pyannote-audio` | diarization | MIT | yes | `VOICE_PYANNOTE_AUDIO` |
| `nemo-diarization` | diarization | Apache-2.0 | yes | `VOICE_NEMO_DIARIZATION` |
| `openai` | stt, tts | commercial | unknown | `VOICE_OPENAI` |
| `deepgram` | stt, tts | commercial | yes | `VOICE_DEEPGRAM` |
| `elevenlabs` | tts, sts | commercial | yes | `VOICE_ELEVENLABS` |
| `azure-speech` | stt, tts | commercial | yes | `VOICE_AZURE_SPEECH` |
| `google-cloud-speech` | stt, tts | commercial | yes | `VOICE_GOOGLE_CLOUD_SPEECH` |
| `amazon-polly-transcribe` | stt, tts | commercial | yes | `VOICE_AMAZON_POLLY_TRANSCRIBE` |
| `playht` | tts, sts | commercial | yes | `VOICE_PLAYHT` |
| `cartesia` | tts, sts | commercial | yes | `VOICE_CARTESIA` |
| `rime` | tts | commercial | yes | `VOICE_RIME` |
| `lmnt` | tts | commercial | yes | `VOICE_LMNT` |
| `hume` | tts, stt | commercial | yes | `VOICE_HUME` |
| `unreal-speech` | tts | commercial | yes | `VOICE_UNREAL_SPEECH` |
| `neuphonic` | tts | commercial | yes | `VOICE_NEUPHONIC` |
| `smallest-ai` | tts | commercial | yes | `VOICE_SMALLEST_AI` |
| `speechify` | tts | commercial | unknown | `VOICE_SPEECHIFY` |
| `murf` | tts | commercial | unknown | `VOICE_MURF` |
| `wellsaid` | tts | commercial | unknown | `VOICE_WELLSAID` |
| `resemble-ai` | tts, sts | commercial | yes | `VOICE_RESEMBLE_AI` |
| `respeecher` | sts | commercial | unknown | `VOICE_RESPEECHER` |
| `assemblyai` | stt | commercial | yes | `VOICE_ASSEMBLYAI` |
| `revai` | stt | commercial | yes | `VOICE_REVAI` |
| `soniox` | stt | commercial | yes | `VOICE_SONIOX` |
| `gladia` | stt | commercial | yes | `VOICE_GLADIA` |
| `speechmatics` | stt | commercial | yes | `VOICE_SPEECHMATICS` |
| `picovoice` | stt, vad, wakeword | commercial | yes | `VOICE_PICOVOICE` |
| `vapi` | stt, tts | commercial | yes | `VOICE_VAPI` |
| `retell-ai` | stt, tts | commercial | yes | `VOICE_RETELL_AI` |
| `bland-ai` | stt, tts | commercial | yes | `VOICE_BLAND_AI` |
| `telnyx` | stt, tts | commercial | yes | `VOICE_TELNYX` |
| `groq-whisper` | stt | commercial | yes | `VOICE_GROQ_WHISPER` |
| `fireworks-ai` | stt, tts | commercial | yes | `VOICE_FIREWORKS_AI` |
| `together-ai` | stt, tts | commercial | yes | `VOICE_TOGETHER_AI` |
| `replicate` | stt, tts | commercial | unknown | `VOICE_REPLICATE` |
| `huggingface-inference` | stt, tts | commercial | yes | `VOICE_HUGGINGFACE_INFERENCE` |
| `modal` | stt, tts | commercial | yes | `VOICE_MODAL` |
| `baseten` | stt, tts | commercial | yes | `VOICE_BASETEN` |
| `fal-ai` | stt, tts | commercial | yes | `VOICE_FAL_AI` |
| `cerebrium` | stt, tts | commercial | yes | `VOICE_CEREBRIUM` |
| `beam-cloud` | stt, tts | commercial | yes | `VOICE_BEAM_CLOUD` |
| `runpod` | stt, tts | commercial | yes | `VOICE_RUNPOD` |
| `nvidia-riva` | stt, tts | commercial | yes | `VOICE_NVIDIA_RIVA` |
| `ibm-watson-stt` | stt, tts | commercial | yes | `VOICE_IBM_WATSON_STT` |
| `alibaba-cloud` | stt, tts | commercial | yes | `VOICE_ALIBABA_CLOUD` |
| `baidu-speech` | stt, tts | commercial | yes | `VOICE_BAIDU_SPEECH` |
| `tencent-cloud` | stt, tts | commercial | yes | `VOICE_TENCENT_CLOUD` |
| `iflytek` | stt, tts | commercial | yes | `VOICE_IFLYTEK` |
| `yandex-speech` | stt, tts | commercial | yes | `VOICE_YANDEX_SPEECH` |
| `sber-salute-speech` | stt, tts | commercial | unknown | `VOICE_SBER_SALUTE_SPEECH` |
| `naver-clova` | stt, tts | commercial | unknown | `VOICE_NAVER_CLOVA` |
| `voicegain` | stt | commercial | yes | `VOICE_VOICEGAIN` |
| `verbio` | stt, tts | commercial | unknown | `VOICE_VERBIO` |
| `wit-ai` | stt | commercial | unknown | `VOICE_WIT_AI` |
| `dialogflow` | stt, tts | commercial | yes | `VOICE_DIALOGFLOW` |
| `amazon-lex` | stt, tts | commercial | yes | `VOICE_AMAZON_LEX` |

## Rules

* `voice.env.example` contains one empty `VOICE_*=` line per provider. It is
  a server-side template, never bundled into the client.
* The client source must not contain a key, token or `VOICE_*` secret; tests
  enforce this.
* Licence cells marked "see upstream" are unverified and must be checked
  before use. Placeholders do not imply production readiness.
* The Settings > Voice model placeholder (pass 309) has its own two empty
  server-side placeholders, documented in README: `VOICE_MODEL_API_KEY` and
  `VOICE_MODEL_ID`. They are not provider entries in the catalog above, and
  no client source reads them.
