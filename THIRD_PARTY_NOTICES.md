# Third-party notices

Piteco Lite includes and depends on third-party software and data. This file lists them and their licences. Each component stays under
its own licence; nothing here changes those terms. The application code of Piteco Lite itself is licensed under the Apache License 2.0
(see [LICENSE](LICENSE) and [NOTICE](NOTICE)).

The component list comes from the software bill of materials (SBOM, CycloneDX 1.5) generated for the 1.0.0 build: 395 components
(316 Rust crates and 79 npm packages) plus the voice model. Every release publishes its own SBOM, which is the authoritative
list for that release. Licence expressions are copied as the packages declare them.

## 1. Supertonic 3 voice model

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

The ONNX Runtime used to run the model is listed below with the other npm and Rust components.

## 2. Fonts

| Font | Licence | Copyright |
| --- | --- | --- |
| Baloo 2 | SIL Open Font License 1.1 | Copyright 2019 The Baloo 2 Project Authors (https://github.com/EkType/Baloo2) |
| Nunito | SIL Open Font License 1.1 | Copyright 2014 The Nunito Project Authors (https://github.com/googlefonts/nunito) |

The font files are included in the app with their `OFL.txt` licence files (`src/assets/fonts/`).

## 3. Icons and interface components

- **Lucide** icons (`lucide-react`), ISC licence.
- **Radix UI** primitives, MIT licence (listed below).
- **shadcn/ui** component patterns are copied into the source (`src/components/ui/`), MIT licence.

- **Sound effects:** the games synthesize their sounds in code; no audio files are distributed.
- **Piteco name, logo, mascot and artwork:** © APE Education, not licensed under Apache-2.0 (see [NOTICE](NOTICE)).

## 4. Software components by licence

### MIT OR Apache-2.0 (162)

`@tauri-apps/plugin-sql@2.5.0`, `@tauri-apps/plugin-updater@2.14.1`, `allocator-api2@0.2.21`, `anyhow@1.0.104`, `arrayvec@0.7.8`, `base64@0.22.1`, `base64@0.23.1`, `bitflags@2.13.2`, `block-buffer@0.10.4`, `camino@1.2.6`, `cargo-platform@0.1.9`, `cfg-if@1.0.5`, `cookie@0.18.3`, `cpufeatures@0.2.17`, `crc-catalog@2.5.0`, `crc@3.4.0`, `crc32fast@1.5.2`, `crossbeam-channel@0.5.17`, `crossbeam-queue@0.3.14`, `crossbeam-utils@0.8.23`, `crypto-common@0.1.7`, `deranged@0.5.8`, `digest@0.10.7`, `dirs-sys@0.5.0`, `dirs@7.0.0`, `displaydoc@0.2.7`, `dtoa@1.0.11`, `dyn-clone@1.0.20`, `either@1.19.0`, `erased-serde@0.4.10`, `fdeflate@0.3.7`, `flate2@1.1.10`, `form_urlencoded@1.2.3`, `futures-channel@0.3.34`, `futures-core@0.3.34`, `futures-executor@0.3.34`, `futures-intrusive@0.5.0`, `futures-io@0.3.34`, `futures-macro@0.3.34`, `futures-sink@0.3.34`, `futures-task@0.3.34`, `futures-util@0.3.34`, `getrandom@0.2.17`, `getrandom@0.3.4`, `getrandom@0.4.3`, `glob@0.3.4`, `hashbrown@0.12.3`, `hashbrown@0.15.5`, `hashbrown@0.17.1`, `hashlink@0.10.0`, `heck@0.5.0`, `hex@0.4.3`, `html5ever@0.39.0`, `http@1.5.0`, `httparse@1.10.1`, `idna@1.1.0`, `ipnet@2.12.2`, `itoa@1.0.18`, `jni-sys-macros@0.4.1`, `jni-sys@0.3.1`, `jni-sys@0.4.1`, `jsonptr@0.7.1`, `keyboard-types@0.8.3`, `libc@0.2.190`, `lock_api@0.4.14`, `log@0.4.34`, `markup5ever@0.39.0`, `mime@0.3.17`, `ndk-context@0.1.1`, `ndk-sys@0.6.0+11769913`, `ndk@0.9.0`, `num-conv@0.2.2`, `num-traits@0.2.19`, `once_cell@1.21.4`, `parking_lot_core@0.9.12`, `parking_lot@0.12.5`, `percent-encoding@2.3.2`, `png@0.17.16`, `png@0.18.1`, `powerfmt@0.2.1`, `proc-macro-crate@3.5.0`, `proc-macro2@1.0.107`, `quote@1.0.47`, `regex-automata@0.4.18`, `regex-syntax@0.8.11`, `regex@1.13.1`, `reqwest@0.13.5`, `rustls-pki-types@1.14.1`, `rustls-platform-verifier@0.7.0`, `rustversion@1.0.23`, `scopeguard@1.2.0`, `semver@1.0.28`, `serde_core@1.0.229`, `serde_derive_internals@0.29.1`, `serde_derive@1.0.229`, `serde_json@1.0.154`, `serde_repr@0.1.21`, `serde_spanned@1.1.2`, `serde_with_macros@3.24.0`, `serde_with@3.24.0`, `serde-untagged@0.1.9`, `serde@1.0.229`, `serialize-to-javascript-impl@0.1.2`, `serialize-to-javascript@0.1.2`, `servo_arc@0.4.3`, `sha2@0.10.9`, `siphasher@1.0.4`, `smallvec@1.16.3`, `socket2@0.6.5`, `softbuffer@0.4.8`, `sqlx-core@0.8.6`, `sqlx-macros-core@0.8.6`, `sqlx-macros@0.8.6`, `sqlx-sqlite@0.8.6`, `sqlx@0.8.6`, `stable_deref_trait@1.2.1`, `string_cache@0.9.0`, `syn@2.0.119`, `syn@3.0.9`, `tao-macros@0.1.4`, `tempfile@3.27.0`, `tendril@0.5.1`, `thiserror-impl@1.0.69`, `thiserror-impl@2.0.21`, `thiserror@1.0.69`, `thiserror@2.0.21`, `time-core@0.1.9`, `time-macros@0.2.32`, `time@0.3.55`, `tokio-rustls@0.26.4`, `toml_datetime@1.1.2+spec-1.1.0`, `toml_edit@0.25.17+spec-1.1.0`, `toml_parser@1.1.5+spec-1.1.0`, `toml_writer@1.1.3+spec-1.1.0`, `toml@1.1.8+spec-1.1.0`, `typed-path@0.13.0`, `typeid@1.0.3`, `typenum@1.20.1`, `unicode-segmentation@1.13.3`, `url@2.5.9`, `web_atoms@0.2.6`, `web-time@1.1.0`, `windows_x86_64_msvc@0.48.5`, `windows_x86_64_msvc@0.52.6`, `windows-collections@0.3.2`, `windows-core@0.62.2`, `windows-future@0.3.2`, `windows-implement@0.60.2`, `windows-interface@0.59.3`, `windows-link@0.2.1`, `windows-numerics@0.3.1`, `windows-registry@0.6.1`, `windows-result@0.4.1`, `windows-strings@0.5.1`, `windows-sys@0.48.0`, `windows-sys@0.52.0`, `windows-sys@0.61.2`, `windows-targets@0.48.5`, `windows-targets@0.52.6`, `windows-threading@0.2.1`, `windows-version@0.1.7`, `windows@0.62.2`

### MIT (134)

`@floating-ui/core@1.7.2`, `@floating-ui/dom@1.7.2`, `@floating-ui/react-dom@2.1.4`, `@floating-ui/utils@0.2.10`, `@radix-ui/number@1.1.1`, `@radix-ui/primitive@1.1.2`, `@radix-ui/react-alert-dialog@1.1.14`, `@radix-ui/react-arrow@1.1.7`, `@radix-ui/react-avatar@1.1.10`, `@radix-ui/react-checkbox@1.3.2`, `@radix-ui/react-collection@1.1.7`, `@radix-ui/react-compose-refs@1.1.2`, `@radix-ui/react-context@1.1.2`, `@radix-ui/react-dialog@1.1.14`, `@radix-ui/react-direction@1.1.1`, `@radix-ui/react-dismissable-layer@1.1.10`, `@radix-ui/react-dropdown-menu@2.1.15`, `@radix-ui/react-focus-guards@1.1.2`, `@radix-ui/react-focus-scope@1.1.7`, `@radix-ui/react-id@1.1.1`, `@radix-ui/react-label@2.1.7`, `@radix-ui/react-menu@2.1.15`, `@radix-ui/react-popover@1.1.14`, `@radix-ui/react-popper@1.2.7`, `@radix-ui/react-portal@1.1.9`, `@radix-ui/react-presence@1.1.4`, `@radix-ui/react-primitive@2.1.3`, `@radix-ui/react-progress@1.1.7`, `@radix-ui/react-roving-focus@1.1.10`, `@radix-ui/react-scroll-area@1.2.9`, `@radix-ui/react-select@2.2.5`, `@radix-ui/react-separator@1.1.7`, `@radix-ui/react-slider@1.3.5`, `@radix-ui/react-slot@1.2.3`, `@radix-ui/react-switch@1.2.5`, `@radix-ui/react-tabs@1.1.12`, `@radix-ui/react-toast@1.2.14`, `@radix-ui/react-tooltip@1.2.7`, `@radix-ui/react-use-callback-ref@1.1.1`, `@radix-ui/react-use-controllable-state@1.2.2`, `@radix-ui/react-use-escape-keydown@1.1.1`, `@radix-ui/react-use-is-hydrated@0.1.0`, `@radix-ui/react-use-layout-effect@1.1.1`, `@radix-ui/react-use-previous@1.1.1`, `@radix-ui/react-use-size@1.1.1`, `@radix-ui/react-visually-hidden@1.2.3`, `@remix-run/router@1.23.4`, `@tanstack/query-core@5.83.0`, `@tanstack/react-query@5.83.0`, `aria-hidden@1.2.4`, `atoi@2.0.0`, `bytes@1.12.1`, `cargo_metadata@0.19.2`, `cfb@0.14.0`, `clsx@2.1.1`, `combine@4.6.8`, `darling_core@0.24.1`, `darling_macro@0.24.1`, `darling@0.24.1`, `date-fns@3.6.0`, `derive_more-impl@2.1.1`, `derive_more@2.1.1`, `dom_query@0.28.0`, `dotenvy@0.15.7`, `fflate@0.8.3`, `generic-array@0.14.7`, `get-nonce@1.0.1`, `http-body-util@0.1.5`, `http-body@1.1.0`, `http-range@0.1.5`, `hyper-util@0.1.21`, `hyper@1.12.0`, `i18next@25.7.1`, `ico@0.5.0`, `infer@0.22.0`, `is-docker@0.2.0`, `is-wsl@0.4.0`, `libsqlite3-sys@0.30.1`, `minisign-verify@0.3.0`, `mio@1.2.4`, `new_debug_unreachable@1.0.6`, `next-themes@0.3.0`, `onnxruntime-web@1.30.0`, `open@5.4.5`, `phf_generator@0.13.1`, `phf_macros@0.13.1`, `phf_shared@0.13.1`, `phf@0.13.1`, `plist@1.10.1`, `precomputed-hash@0.1.1`, `quick-xml@0.42.0`, `react-dom@18.3.1`, `react-i18next@16.3.5`, `react-remove-scroll-bar@2.3.8`, `react-remove-scroll@2.7.1`, `react-router-dom@6.30.6`, `react-router@6.30.6`, `react-style-singleton@2.2.3`, `react@18.3.1`, `rfd@0.17.2`, `rust_decimal@1.43.0`, `scheduler@0.23.2`, `schemars_derive@0.8.22`, `schemars@0.8.22`, `simd-adler32@0.3.10`, `slab@0.4.12`, `sonner@1.7.4`, `spin@0.9.9`, `strsim@0.11.1`, `synstructure@0.14.0`, `tailwind-merge@2.6.0`, `tokio-stream@0.1.19`, `tokio-util@0.7.20`, `tokio@1.54.1`, `tower-http@0.6.11`, `tower-layer@0.3.3`, `tower-service@0.3.3`, `tower@0.5.3`, `tracing-attributes@0.1.31`, `tracing-core@0.1.36`, `tracing@0.1.44`, `try-lock@0.2.5`, `urlpattern@0.6.0`, `use-callback-ref@1.3.3`, `use-sidecar@1.1.3`, `use-sync-external-store@1.6.0`, `want@0.3.2`, `webview2-com-macros@0.8.1`, `webview2-com-sys@0.39.1`, `webview2-com@0.39.1`, `winnow@1.0.4`, `zip@9.6.1`, `zmij@1.0.23`, `zod@3.25.76`

### Apache-2.0 OR MIT (33)

`@tauri-apps/api@2.12.3`, `atomic-waker@1.1.2`, `bit-set@0.8.0`, `bit-vec@0.8.0`, `ctor@1.0.13`, `equivalent@1.0.2`, `event-listener@5.4.2`, `fastrand@2.5.0`, `idna_adapter@1.2.2`, `indexmap@1.9.3`, `indexmap@2.14.2`, `muda@0.20.0`, `parking@2.2.1`, `pin-project-lite@0.2.17`, `rustc-hash@2.1.3`, `tauri-codegen@2.7.2`, `tauri-macros@2.7.2`, `tauri-plugin-dialog@2.8.4`, `tauri-plugin-fs@2.7.1`, `tauri-plugin-opener@2.7.3`, `tauri-plugin-single-instance@2.5.5`, `tauri-plugin-sql@2.5.0`, `tauri-plugin-updater@2.14.1`, `tauri-runtime-wry@2.12.1`, `tauri-runtime@2.12.1`, `tauri-utils@2.10.1`, `tauri@2.12.3`, `utf8_iter@1.0.4`, `uuid@1.28.0`, `window-vibrancy@0.8.1`, `wry@0.57.0`, `zeroize_derive@1.5.0`, `zeroize@1.9.1`

### Unicode-3.0 (18)

`icu_collections@2.3.0`, `icu_locale_core@2.3.0`, `icu_normalizer_data@2.3.0`, `icu_normalizer@2.3.0`, `icu_properties_data@2.3.0`, `icu_properties@2.3.0`, `icu_provider@2.3.1`, `litemap@0.8.3`, `potential_utf@0.1.6`, `tinystr@0.8.4`, `writeable@0.6.4`, `yoke-derive@0.8.4`, `yoke@0.8.3`, `zerofrom-derive@0.1.8`, `zerofrom@0.1.8`, `zerotrie@0.2.5`, `zerovec-derive@0.11.6`, `zerovec@0.11.8`

### MIT/Apache-2.0 (5)

`bitflags@1.3.2`, `ident_case@1.0.1`, `jni@0.21.1`, `json-patch@4.2.0`, `serde_urlencoded@0.7.1`

### MPL-2.0 (5)

`cssparser-macros@0.7.1`, `cssparser@0.37.0`, `dtoa-short@0.3.5`, `option-ext@0.2.0`, `selectors@0.38.0`

### Apache-2.0 (4)

`class-variance-authority@0.7.1`, `react-helmet-async@3.0.0`, `sync_wrapper@1.0.2`, `tao@0.37.1`

### Unlicense OR MIT (4)

`aho-corasick@1.1.5`, `byteorder@1.5.0`, `memchr@2.8.3`, `winapi-util@0.1.11`

### BSD-3-Clause (3)

`alloc-no-stdlib@3.0.0`, `alloc-stdlib@0.3.0`, `subtle@2.6.1`

### ISC (3)

`lucide-react@0.462.0`, `rustls-webpki@0.103.17`, `untrusted@0.9.0`

### Apache-2.0 OR ISC OR MIT (2)

`hyper-rustls@0.27.9`, `rustls@0.23.46`

### Apache-2.0/MIT (2)

`cesu8@1.1.0`, `flume@0.11.1`

### BSD-3-Clause OR MIT OR Apache-2.0 (2)

`num_enum_derive@0.7.6`, `num_enum@0.7.6`

### CC0-1.0 OR MIT-0 OR Apache-2.0 (2)

`constant_time_eq@0.6.2`, `dunce@1.0.5`

### MIT OR Zlib OR Apache-2.0 (2)

`miniz_oxide@0.8.9`, `miniz_oxide@0.9.1`

### Unlicense/MIT (2)

`same-file@1.0.6`, `walkdir@2.5.0`

### Zlib (2)

`foldhash@0.1.5`, `foldhash@0.2.0`

### (MIT OR Apache-2.0) AND Unicode-3.0 (1)

`unicode-ident@1.0.27`

### 0BSD (1)

`tslib@2.8.1`

### 0BSD OR MIT OR Apache-2.0 (1)

`adler2@2.0.1`

### Apache-2.0 / MIT (1)

`fnv@1.0.7`

### Apache-2.0 AND ISC (1)

`ring@0.17.14`

### Apache-2.0 AND MIT (1)

`dpi@0.1.2`

### Apache-2.0 OR BSL-1.0 (1)

`ryu@1.0.23`

### BSD-3-Clause AND MIT (1)

`brotli@9.0.0`

### BSD-3-Clause/MIT (1)

`brotli-decompressor@6.0.1`

### MIT OR Apache-2.0 OR Zlib (1)

`raw-window-handle@0.6.2`

## 5. Notes on licences

- **MIT, Apache-2.0, BSD, ISC, Zlib, Unicode-3.0, 0BSD, CC0, Unlicense, BSL-1.0:** permissive licences. They require keeping the copyright notice and licence
  text, which are published with each component's source and in the SBOM references.
- **MPL-2.0** (5 Rust crates): weak copyleft at file level. The source of those crates is available from their official
  repositories (see the `purl` of each in the SBOM).
- **Dual or multiple licences** ("A OR B"): the project uses each component under whichever of the listed licences it can comply with.
- Licence texts: https://spdx.org/licenses/
