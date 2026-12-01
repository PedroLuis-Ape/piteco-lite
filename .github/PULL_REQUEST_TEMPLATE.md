## What changes and why / O que muda e por quê

<!-- One purpose per pull request. / Uma finalidade por pull request. -->

## How I tested / Como testei

<!-- Commands run, devices tried (Windows / Android). / Comandos e aparelhos (Windows / Android). -->

## Checklist

- [ ] `npx vitest run src/editions` passes. / passa.
- [ ] `npx tsc --noEmit -p tsconfig.app.json` passes. / passa.
- [ ] If behaviour changed (screen, button name, importer rule, message, default), I updated the documentation in **English and Portuguese** in this pull request. The documentation must never teach something that does not exist. / Se o comportamento mudou, atualizei a documentação em **inglês e português** neste pull request.
- [ ] If I added an example to the docs, it is marked `text import-valid` or `text import-invalid` and the docs test passes. / Se acrescentei exemplo, marquei como `text import-valid` ou `text import-invalid`.
- [ ] No network call, tracking or account feature was added. / Não acrescentei chamada de rede, rastreamento nem conta.
- [ ] No keys, passwords, tokens or voice model files are included. / Nenhuma chave, senha, token ou arquivo do modelo de voz foi incluído.
- [ ] New screen texts are in Portuguese (Brazil) and fit 320 to 430 px, light and dark themes. / Textos novos em português do Brasil, cabem em 320 a 430 px, nos temas claro e escuro.
