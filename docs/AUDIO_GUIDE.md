# Audio guide

[Português](pt-BR/AUDIO_GUIDE.md) | English

Piteco Lite reads your cards aloud with **Supertonic 3**, a neural text-to-speech model that runs **on your device**. The model is
inside the installer: no download, no internet, no account, and nothing you hear is generated on a server.

## Languages and voices

The voice can read 31 languages: English, Korean, Japanese, Arabic, Bulgarian, Czech, Danish, German, Greek, Spanish, Estonian,
Finnish, French, Hindi, Croatian, Hungarian, Indonesian, Italian, Lithuanian, Latvian, Dutch, Polish, Portuguese, Romanian, Russian,
Slovak, Slovenian, Swedish, Turkish, Ukrainian and Vietnamese.

There are ten voices: **M1** to **M5** and **F1** to **F5**. The default is **M1**. You choose one voice per language.

Chinese can be chosen as a card language, but it is not among the voice model's languages, so do not expect audio for Chinese cards.

The app reads each side in the language you set for it on the list (front language, back language). If the language of a list is wrong, the
wrong voice reads the card: fix it in **Mais ações da lista > Configurações da lista**.

## Listening

- **Speaker** on a card: reads it now. You can press it as many times as you like.
- **Speed**: during study, a button cycles between slower, natural and faster.
- Listening never counts as an answer.

## Ajustes > Voz

| Setting | What it does |
| --- | --- |
| **Som ao trocar de card** | **Normal:** the sound plays only when you press the button. **Automático:** the card is read by itself when it appears, with a short pause so voices do not overlap. It reads the side that is showing, never the answer. Applies to every game. |
| **Passos de geração** | Quality of the voice. More steps sound better and take longer to prepare. Choices: 2, 3, 4, 5, 6, 8, 10, 12, 16, 20. Default 8. |
| **Idioma** and **Voz para este idioma** | Pick a language, then which of the ten voices reads it. |
| Audio counter | Shows `Áudios: done/total` for the audio being prepared, and a pause button for that background work. |

When you change the quality or a voice, the audio is prepared again in the background.

## How it works (so the waiting makes sense)

The first time a sentence is needed, the app generates its audio on your device and keeps it. Next times it plays immediately. While
audio is being prepared you may see **"Preparando a voz neural… você pode continuar estudando."** You can keep studying; the audio plays
when it is ready. On a slow phone, long lists take longer to prepare.

Audio is not part of the backup: the app creates it again when needed. Updating the app does not delete it.

## Messages you may see

| Message | Meaning |
| --- | --- |
| `Preparando a voz neural… você pode continuar estudando.` | The audio of this card is being generated. Keep studying. |
| `o motor de voz falhou; tentando de novo em instantes` | The voice engine hit an error and is trying again by itself. |
| `o motor de voz não carregou; reinicie o app` | The voice engine did not start. Close and open the app again. If it persists, see [Troubleshooting](TROUBLESHOOTING.md). |

## Voice licence and responsible use

The Supertonic 3 model is released under the **BigScience OpenRAIL-M** licence (Copyright (c) 2026 Supertone Inc.). It comes with use
restrictions, and by using Piteco Lite you agree not to use the voice, for example, to break the law, to harm minors, to spread
false information to hurt people, to impersonate someone without consent, or to give medical advice. The full list is in
**Ajustes > Privacidade e licenças**, and the full licence text is in the app and in [THIRD_PARTY_NOTICES.md](../THIRD_PARTY_NOTICES.md).
