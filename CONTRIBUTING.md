# Contributing to Piteco Lite

English | [Português (resumo no fim)](#contribuindo-resumo-em-português)

Thank you for helping. Piteco Lite is a free, offline flashcard app for language students. Contributions of every size are welcome:
a clearer sentence in the docs, a bug report, a fix, a new idea.

By taking part you agree to the [Code of Conduct](CODE_OF_CONDUCT.md). For security problems, do **not** open an issue: see [SECURITY.md](SECURITY.md).

## The principles that every change must respect

- **Offline and private.** No accounts, no tracking, no ads, no telemetry. A change must not add a network call, except the update check that already exists.
  If you think a new connection is justified, open an issue and talk first.
- **Free.** No subscriptions, no paid services, no feature gates.
- **The documentation must never teach something that does not exist.** If your change alters behaviour (a screen, a button label, an importer rule, a
  message, a default), update the affected documents **in the same pull request**, in English **and** in Portuguese.
- **No secrets.** Never commit signing keys, keystores, passwords or tokens. Never commit the voice model files.
- **The screens are in Portuguese (Brazil).** Keep new texts in plain, friendly Portuguese, and make them fit 320 to 430 px wide screens, in the light and
  dark themes.

## Reporting a bug or asking for a feature

Open an issue and fill in the form. For a bug, tell us the app version (**Ajustes > Atualizações**), the system (Windows or Android and its version), what
you did, what you expected and what happened. A screenshot helps. Do not paste private data.

## Making a change

1. Fork the repository and create a branch from `main`.
2. Make the smallest change that solves one problem. One pull request, one purpose.
3. Run the checks (see below).
4. Open a pull request using the template. Explain what changed and why, and how you tested it.

`main` is a **protected branch**: nobody pushes to it directly. Every change arrives through a pull request, needs a review by a maintainer and
passing checks before it is merged.

## Checks and tests

To build and run the app, see [docs/BUILDING.md](docs/BUILDING.md). Before you open a pull request:

```bash
npx vitest run src/editions
npx tsc --noEmit -p tsconfig.app.json
```

Both must pass. Add or update tests for what you change.

If you touch the importer or the documentation, remember that `src/editions/lite/help/docsExamples.test.ts` runs every example marked
`text import-valid` or `text import-invalid` in the documents through the real importer. To add an example, write it as a fenced block like this:

````text
```text import-valid
Good morning / Bom dia
```
````

An optional HTML comment right above the fence states what is expected: a comment whose first line is `expect`, followed by lines of `front | back`,
or whose first line is `errors`, followed by the exact message for each line. Copy the shape from the examples in `docs/IMPORT_FORMAT.md`.
The English document and its Portuguese twin must have the same number of checked blocks.

## Documentation

- English is the main language; every document in `docs/` has a Portuguese twin in `docs/pt-BR/`, and `README.md` has `README.pt-BR.md`. They link to each other.
- Write for non-technical students: short sentences, the exact names of buttons as they appear in the app.
- Do not document something you have not seen working in the code.

## Releases and keys

Only the maintainer builds and publishes official releases. Official installers and APKs are signed with the maintainer's keys, which are **never** in
this repository and are **never** given to contributors. If you want to publish your own build, use your own keys and a different app name (see
[docs/BUILDING.md](docs/BUILDING.md#official-binaries-and-your-own-builds)).

## Licence of your contribution

The project's code is licensed under the Apache License 2.0; contributions are accepted under the same licence. The voice model is **not** part of the code licence and is not accepted in pull requests.

---

## Contribuindo (resumo em português)

Obrigado por ajudar! Relate erros e peça recursos por **issues** (use o formulário; não cole dados particulares). Problemas de segurança **não** vão em issue:
veja [SECURITY.md](SECURITY.md).

Toda mudança precisa respeitar: **offline e privado** (sem conta, rastreamento, anúncios nem novas conexões), **gratuito** e **documentação que nunca ensine algo que
não existe**: se mudar o comportamento, atualize os documentos em inglês **e** em português no mesmo pull request. Nunca envie chaves, senhas nem os arquivos do modelo de voz.
Os textos das telas são em português do Brasil e devem caber em telas de 320 a 430 px, nos temas claro e escuro.

Fluxo: faça um fork, crie uma branch a partir de `main`, faça a menor mudança que resolva um problema, rode `npx vitest run src/editions` e
`npx tsc --noEmit -p tsconfig.app.json`, e abra um pull request com o modelo. A `main` é protegida: nada é enviado direto; tudo passa por pull request, revisão e
verificações. Só o mantenedor publica versões oficiais, assinadas com chaves que nunca estão no repositório e nunca são dadas a colaboradores.
