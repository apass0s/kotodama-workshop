# 言霊工房 · Kotodama Workshop

A mantra calculator for the English patch of *Treasure of the Rudras* (ルドラの秘宝, Square, SNES, 1996).

**[Open the workshop](https://apass0s.github.io/kotodama-workshop/)**. It runs in the browser, on desktop and mobile, with nothing to install.

![The Builder and the Grimoire](docs/screenshot.png)

In *Treasure of the Rudras* you cast magic by writing words. Almost any combination of letters does something, and the game never tells you why. This tool does: type a mantra and see what it will do before you spend a grimoire slot on it.

## Features

- **Builder**: type a mantra, or assemble it from cores, prefixes, suffixes and pairs. You see its MP, power, targets and effect, plus a step-by-step breakdown of how the game reads it.
- **Component pool**: tick the components you've discovered and build only with those, or browse the game's full dictionary of 1,968 words.
- **Grimoire**: plan your 32 mantras on 4 pages of 8, as in the game.
- **Rules**: how mantras are read, the damage and healing formulas, and each character's hidden healing stat.

Your pool and grimoire are saved in your browser. Export and import a backup to move them to another device.

## Compatibility

The tool matches the **Aeon Genesis English translation v2.10**, which allows mantras of up to 12 letters. The Japanese original uses a different word list, so the results don't apply to it.

## Accuracy

The results come from the game itself:

- The word list and effect numbers are extracted from the patched ROM.
- `engine.js` is a JavaScript port of the game's own mantra routine. It was compared with the original code, run in an emulator, on 17,952 mantras, with no differences.
- The damage and healing formulas were read from the battle code and checked the same way, on 6,700 simulated casts.

Found a mantra that behaves differently in the game? [Open an issue](https://github.com/apass0s/kotodama-workshop/issues) with the mantra, what the tool says and what happened.

## Development

It's plain HTML, CSS and JavaScript, with no dependencies and no build step. Clone the repository and open `index.html`.

| File | Purpose |
|---|---|
| `index.html`, `style.css` | Page and styles |
| `app.js` | Interface |
| `engine.js` | Mantra routine |
| `data.js` | Word list and effect numbers, generated from the ROM |
| `tools/extract_rom.py` | Generates `data.js` |

To regenerate `data.js`, you need Python 3 and your own patched ROM:

```
python tools/extract_rom.py "path/to/patched-rom.sfc" data.js
```

No ROM is included in this repository.

## Credits

Created by [apass0s](https://github.com/apass0s), with these sources:

- **Aeon Genesis**: the English translation.
- **[God Bird](https://god-bird.net/data/rudra/kotolecz.html)**: research on the Japanese version's mantras, used for the support effects and to cross-check the formulas.
- **Kurt Reonis**, *Treasure of the Rudras Mantra Listing*: effect names.
- **Zajin**, *English Mantra Guide*: MP measurements, used as a check.

This is a fan-made project, not affiliated with Square Enix. *Treasure of the Rudras* and its contents belong to their respective owners.
