/*
 * Known values that the ROM listing (words.js) does not contain.
 *
 * words.js gives every word's effect as a ROOT (MP, element, target).
 * What a word does as a PREFIX, and a root's exact power, are only known for
 * the words below. Everything else is filled in as you measure it in the Lab tab
 * (saved in your browser), or by editing this file.
 *
 * prefix fields
 *   mp       MP added to the mantra (negative lowers it)
 *   power    power added (before element interference)
 *   element  "fire" | "water" | "wind" | "lightning" | "light" | "dark" | "none"
 *   grant    true if the prefix changes the spell's element to its own
 *   range    "single" | "multi" | null (no change)
 *   effect   "lethal" if it turns the spell into instant death
 *   src      key into sources below
 */
window.RUDRA_KNOWN = {
  sources: {
    gb:     "God Bird (Japanese analysis of the original game data)",
    gbz:    "God Bird, matched to the English spelling via Zajin's MP figures",
    zajin:  "Zajin's English Mantra Guide (MP of prefix + IG, minus IG's 1 MP)",
    combo:  "Derived from Zajin's combination table",
    reonis: "Derived from Reonis' listing (e.g. CONTAQU = 2 MP, AQU = 1)",
    user:   "Your in-game tests",
    boards: "GameFAQs boards / Trunkz0r FAQ"
  },

  prefix: {
    IG:    { mp: 1,  power: 8,   element: "fire", grant: true, range: "single", src: "gb" },
    O:     { mp: 5,  power: 13,  element: "none", grant: false, range: "multi", src: "gbz" },
    PE:    { mp: -1, power: 10,  element: "none", grant: false, range: null, src: "gb" },
    DEATH: { mp: 1,  power: 8,   element: "none", grant: false, range: "single", effect: "lethal", src: "gb" },
    TE:    { mp: -6, power: -40, element: "none", grant: false, range: null, src: "gbz",
             note: "Japanese ティ: big MP cut, lowers power. Power value taken from its synonym イヤ." },
    BE:    { mp: -1, element: "none", grant: false, range: null, src: "boards" },
    VU:    { mp: 1,  element: "none", grant: false, src: "user" },
    YOU:   { mp: 1,  element: "none", grant: false, src: "user" },
    CONT:  { mp: 1,  element: "none", grant: false, src: "reonis" },
    LUC:   { mp: 2,  element: "none", grant: false, src: "zajin" },
    ON:    { mp: 2,  element: "none", grant: false, src: "zajin" },
    KAA:   { mp: 3,  element: "none", grant: false, src: "zajin" },
    HOR:   { mp: 3,  element: "none", grant: false, src: "zajin" },
    KI:    { mp: 5,  element: "none", grant: false, src: "zajin" },
    META:  { mp: 5,  element: "none", grant: false, src: "zajin" },
    MOR:   { mp: 7,  element: "none", grant: false, src: "zajin" },
    GIGA:  { mp: 4,  element: "none", grant: false, src: "combo" },
    X:     { mp: 1,  element: "none", grant: false, src: "combo" }
  },

  root: {
    IG: { power: 10, src: "gb" },
    MA: { power: 9,  src: "gb" }
  }
};
