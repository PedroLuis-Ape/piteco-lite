# Guia de áudio

Português | [English](../AUDIO_GUIDE.md)

O Piteco Lite lê seus cards em voz alta com o **Supertonic 3**, um modelo neural de síntese de voz que roda **no seu aparelho**. O modelo vai
dentro do instalador: sem download, sem internet, sem conta, e nada do que você ouve é gerado num servidor.

## Idiomas e vozes

A voz lê 31 idiomas: inglês, coreano, japonês, árabe, búlgaro, tcheco, dinamarquês, alemão, grego, espanhol, estoniano, finlandês, francês,
hindi, croata, húngaro, indonésio, italiano, lituano, letão, holandês, polonês, português, romeno, russo, eslovaco, esloveno, sueco, turco,
ucraniano e vietnamita.

São dez vozes: **M1** a **M5** e **F1** a **F5**. A padrão é a **M1**. Você escolhe uma voz por idioma.

O chinês pode ser escolhido como idioma de card, mas não está entre os idiomas do modelo de voz, então não espere áudio para cards em chinês.

O app lê cada lado no idioma que você definiu para ele na lista (idioma da frente, idioma do verso). Se o idioma de uma lista estiver errado, a
voz errada lê o card: corrija em **Mais ações da lista > Configurações da lista**.

## Ouvindo

- **Alto-falante** no card: lê agora. Você pode apertar quantas vezes quiser.
- **Velocidade**: durante o estudo, um botão alterna entre mais devagar, natural e mais rápido.
- Ouvir nunca conta como resposta.

## Ajustes > Voz

| Ajuste | O que faz |
| --- | --- |
| **Som ao trocar de card** | **Normal:** o som só toca quando você aperta o botão. **Automático:** o card é lido sozinho quando aparece, com uma pausa curta para as vozes não se sobreporem. Lê o lado que está aparecendo, nunca a resposta. Vale para todos os jogos. |
| **Passos de geração** | Qualidade da voz. Mais passos soam melhor e demoram mais para ficar prontos. Opções: 2, 3, 4, 5, 6, 8, 10, 12, 16, 20. Padrão 8. |
| **Idioma** e **Voz para este idioma** | Escolha um idioma e depois qual das dez vozes o lê. |
| Contador de áudios | Mostra `Áudios: feitos/total` do áudio em preparo, e um botão de pausa para esse trabalho em segundo plano. |

Ao mudar a qualidade ou uma voz, os áudios são preparados de novo em segundo plano.

## Como funciona (para a espera fazer sentido)

Na primeira vez que uma frase é necessária, o app gera o áudio no seu aparelho e o guarda. Nas próximas, toca na hora. Enquanto o áudio está sendo
preparado, você pode ver **"Preparando a voz neural… você pode continuar estudando."** Pode seguir estudando; o áudio toca quando ficar pronto.
Em celulares mais lentos, listas grandes demoram mais para ficar prontas.

O áudio não entra na cópia de segurança: o app cria de novo quando precisar. Atualizar o app não o apaga.

## Mensagens que você pode ver

| Mensagem | Significado |
| --- | --- |
| `Preparando a voz neural… você pode continuar estudando.` | O áudio deste card está sendo gerado. Continue estudando. |
| `o motor de voz falhou; tentando de novo em instantes` | O motor de voz teve um erro e está tentando de novo sozinho. |
| `o motor de voz não carregou; reinicie o app` | O motor de voz não iniciou. Feche e abra o app de novo. Se continuar, veja [Solução de problemas](TROUBLESHOOTING.md). |

## Licença da voz e uso responsável

O modelo Supertonic 3 é distribuído sob a licença **BigScience OpenRAIL-M** (Copyright (c) 2026 Supertone Inc.). Ela traz restrições de uso, e ao usar
o Piteco Lite você concorda em não usar a voz, por exemplo, para violar a lei, prejudicar menores, espalhar informação falsa para
machucar pessoas, se passar por alguém sem consentimento ou dar conselho médico. A lista completa está em
**Ajustes > Privacidade e licenças**, e o texto integral da licença está no app e em [THIRD_PARTY_NOTICES.md](../../THIRD_PARTY_NOTICES.md).
