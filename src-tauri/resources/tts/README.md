# Piteco offline neural TTS resources

The repository keeps the Supertonic 3 model weights out of Git. The optional
resource package is staged at build time by `scripts/prepare-offline-tts.mjs`
when `PITECO_TTS_MODEL_DIR` points to a locally verified model directory.

Expected layout:

```text
supertonic-3/
  onnx/{duration_predictor,text_encoder,tts,unicode_indexer,vector_estimator,vocoder}.*
  voice_styles/M1.json .. M5.json, F1.json .. F5.json
```

The package is pinned to the archived Supertonic 3 revision recorded in the
manifest. The Windows desktop application is neural-only: if the local
resource is absent or invalid, it reports neural TTS unavailability instead of
silently falling back to the Windows system voice. It never fetches model
files during study or at first launch.
