# Kotodama Workshop

A mantra calculator for *Treasure of the Rudras* (Rudra no Hihou, SNES), using the Aeon Genesis English translation (12-letter mantras).

## What it does

- **Builder**: type a mantra (or add words from a searchable list). The tool reads it the way the game does: from the end, taking the longest dictionary word each time. It shows the root, each prefix, the MP, element, targets, and power step by step.
- **Grimoire**: 4 pages × 8 slots, like the in-game book.
- **Dictionary**: all ~2,200 words from the English ROM's word list, with their root MP, element and targets. Tick the ones you've discovered to build your pool.
- **Lab**: measure a word's prefix effect in the game (MP from the enscribe menu, power from a healing test) and the calculator uses your numbers.
- **How it works**: the rules, with sources.

Your data is saved in the browser. Use **Export / Import backup** to move it between devices.

## Files to publish

| File | What it is |
|---|---|
| `index.html` | Page layout |
| `style.css` | Styles |
| `app.js` | Parser, calculator and UI |
| `words.js` | Word list (generated, see below) |
| `known.js` | Prefix effects and root powers known from guides, with sources. Edit to add more. |

`tools/build_words.py` regenerates `words.js` from Reonis' listing:

    python tools/build_words.py reonis.txt words.js

Don't publish the source texts (`reonis.txt`, `zajin.txt`, `rnhmanual.txt`, etc.): they're other people's copyrighted guides.

## Publish on GitHub Pages

1. Create a repository and upload the five files above (and this README).
2. **Settings → Pages → Deploy from a branch**, branch `main`, folder `/ (root)`.
3. The site appears at `https://<your-user>.github.io/<repo-name>/`.

## Sources and credits

- God Bird: ルドラ言霊完全調査 and the 言霊講座 series (rules, formulas, original prefix values).
- Kurt Reonis: Treasure of the Rudras Mantra Listing (word list ripped from the English ROM). His FAQ asks to be contacted for uses other than viewing.
- Zajin: English Mantra Guide (MP measurements).
- Aeon Genesis: English translation v2.10.
