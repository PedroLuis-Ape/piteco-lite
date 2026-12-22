# Third-party notices

Piteco Lite includes and depends on third-party software and data. This file lists them and their licences. Each component stays under
its own licence; nothing here changes those terms. The application code of Piteco Lite itself is licensed under the Apache License 2.0
(see [LICENSE](LICENSE) and [NOTICE](NOTICE)).

The full list of components of this version, each with its licence text and copyright notice, is in
[LICENCAS-DE-TERCEIROS.txt](src/editions/lite/legal/LICENCAS-DE-TERCEIROS.txt). The same file is inside the app, under
**Ajustes > Privacidade e licenças**. Every release also publishes its own SBOM (CycloneDX 1.5).

## 1. Supertonic 3 voice

| | |
| --- | --- |
| Model | Supertonic 3 (`supertonic-3`) |
| Source | https://huggingface.co/supertone-oss-archive/supertonic-3 |
| Revision | `aafc6e32416a594460b32413efc49d7fe4ce6d46` |
| Licence | **BigScience OpenRAIL-M** (Responsible AI License) |
| Copyright | Copyright (c) 2026 Supertone Inc. |

The model is **not** covered by the Apache License of the application code. It is distributed with the app under its own licence, which
includes **use restrictions** (its Attachment A) that apply to everyone who uses the model or the voice it produces, and which must be passed on to users.
The full licence text is shipped with the app (`LICENSE-supertonic-3.txt`) and is shown in the app under **Ajustes > Privacidade e licenças**,
together with the terms of use that repeat the restrictions in Portuguese. In short, you must not use the model or its output to break the law, to harm
minors, to spread knowingly false information to harm others, to expose personal data, to pass machine-generated content as human-made, to defame or
harass, to impersonate people without consent (including deepfakes), for fully automated decisions that affect legal rights, to discriminate,
to exploit vulnerable groups, to give medical advice, or in the administration of justice, law enforcement, migration or asylum. The licence text
is the reference if there is any doubt.

The code that runs the model (`src/features/study/lib/supertonicWebRuntime.ts`) is adapted from the examples of
https://github.com/supertone-inc/supertonic, MIT licence, Copyright (c) 2025 Supertone Inc.

The model runs on ONNX Runtime (`onnxruntime-web`), MIT licence, Copyright (c) Microsoft Corporation.

## 2. Fonts

| Font | Licence | Copyright |
| --- | --- | --- |
| Baloo 2 | SIL Open Font License 1.1 | Copyright 2019 The Baloo 2 Project Authors (https://github.com/EkType/Baloo2) |
| Nunito | SIL Open Font License 1.1 | Copyright 2014 The Nunito Project Authors (https://github.com/googlefonts/nunito) |

The font files are included in the app with their `OFL.txt` licence files (`src/assets/fonts/`).

## 3. Icons and interface components

- **Lucide** icons (`lucide-react`), ISC licence.
- **Radix UI** primitives, MIT licence, Copyright (c) 2022 WorkOS.
- **shadcn/ui** component patterns are copied into the source (`src/components/ui/`), MIT licence, Copyright (c) 2023 shadcn.

- **Sound effects:** the games synthesize their sounds in code; no audio files are distributed.
- **Piteco name, logo, mascot and artwork:** © APE Education, not licensed under Apache-2.0 (see [NOTICE](NOTICE)).

## 4. Notes on licences

- **MIT, Apache-2.0, BSD, ISC, Zlib, Unicode-3.0, 0BSD, CC0, Unlicense, BSL-1.0:** permissive licences. They require keeping the copyright notice and licence
  text in every copy, which is what `LICENCAS-DE-TERCEIROS.txt` does.
- **MPL-2.0** (5 Rust crates): weak copyleft at file level. The source of those crates is available from their official
  repositories (crates.io, by the name and version in the list).
- **Dual or multiple licences** ("A OR B"): the project uses each component under whichever of the listed licences it can comply with.
- Licence texts: https://spdx.org/licenses/
