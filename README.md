# Kotodama Workshop

A mantra builder for *Treasure of the Rudras* (Rudra no Hihou, SNES) with the Aeon Genesis English translation v2.10 (12-letter mantras).

Created by [apass0s](https://github.com/apass0s).

## What it does

- **Builder**: type a mantra or assemble it from cores, prefixes, suffixes and pairs. Shows MP, power, targets and effect, calculated with the game's own rules and numbers. Below it, every core, prefix, suffix, pair and dictionary word, with what it changes: tick what you've discovered to build your pool, and tap one to see it on all nine cores. The list opens on your pool.
- **Grimoire**: 4 pages × 8 slots, like the in-game book.
- **Rules**: how the game reads and calculates mantras.

Your data is saved in the browser. Use **Export / Import backup** to move it between devices.

## Files to publish

| File | What it is |
|---|---|
| `index.html`, `style.css` | Page and styles |
| `app.js` | The interface |
| `engine.js` | The game's mantra routine, rewritten in JavaScript |
| `data.js` | Word list and effect numbers (generated, see below) |

**Don't publish** the `rudra-e` folder (ROMs and patch) or the guides (`reonis.txt`, `zajin.txt`, `rnhmanual.txt`, `rudra_notes_utf8.txt`, `Rudra-ReadMe.txt`): they're other people's copyrighted work. The site doesn't need them.

`tools/extract_rom.py` regenerates `data.js` from your own patched ROM:

    python tools/extract_rom.py "rudra-e/Rudra no Hihou (Japan) (patched).sfc" data.js

## Publish on GitHub Pages

1. Create a repository and upload the five files above (and this README).
2. **Settings → Pages → Deploy from a branch**, branch `main`, folder `/ (root)`.
3. The site appears at `https://<your-user>.github.io/<repo-name>/`.

## Sources and credits

- Aeon Genesis: English translation v2.10. Word list, effects, rules and the damage and healing formulas were read from the patched game.
- God Bird: ルドラ言霊完全調査 and the 言霊講座 series (descriptions of support effects; formulas used as a cross-check).
- Kurt Reonis: Treasure of the Rudras Mantra Listing (effect names, used to check the extracted data).
- Zajin: English Mantra Guide (MP measurements, used as a check).
