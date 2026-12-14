/**
 * Static element names for the chemistry lexicon.
 *
 * F137-1 (feature discovery, pass 236): a blind chemistry author who types an
 * element symbol had no way to hear which element it names. The reaction
 * checker already knows the 118 symbols, but only as a set; this table adds the
 * spoken name and nothing else (no atomic mass, categories or external data).
 *
 * This is deliberately a local, frozen table. STAVE is offline-first: element
 * lookup must not need a network request, a runtime model or a dependency.
 * Spellings follow IUPAC English ("aluminium", "caesium", "sulfur").
 */

/** Element symbol (exact case) -> lower-case spoken name. */
export const ELEMENT_NAMES: Readonly<Record<string, string>> = Object.freeze({
  H: "hydrogen",
  He: "helium",
  Li: "lithium",
  Be: "beryllium",
  B: "boron",
  C: "carbon",
  N: "nitrogen",
  O: "oxygen",
  F: "fluorine",
  Ne: "neon",
  Na: "sodium",
  Mg: "magnesium",
  Al: "aluminium",
  Si: "silicon",
  P: "phosphorus",
  S: "sulfur",
  Cl: "chlorine",
  Ar: "argon",
  K: "potassium",
  Ca: "calcium",
  Sc: "scandium",
  Ti: "titanium",
  V: "vanadium",
  Cr: "chromium",
  Mn: "manganese",
  Fe: "iron",
  Co: "cobalt",
  Ni: "nickel",
  Cu: "copper",
  Zn: "zinc",
  Ga: "gallium",
  Ge: "germanium",
  As: "arsenic",
  Se: "selenium",
  Br: "bromine",
  Kr: "krypton",
  Rb: "rubidium",
  Sr: "strontium",
  Y: "yttrium",
  Zr: "zirconium",
  Nb: "niobium",
  Mo: "molybdenum",
  Tc: "technetium",
  Ru: "ruthenium",
  Rh: "rhodium",
  Pd: "palladium",
  Ag: "silver",
  Cd: "cadmium",
  In: "indium",
  Sn: "tin",
  Sb: "antimony",
  Te: "tellurium",
  I: "iodine",
  Xe: "xenon",
  Cs: "caesium",
  Ba: "barium",
  La: "lanthanum",
  Ce: "cerium",
  Pr: "praseodymium",
  Nd: "neodymium",
  Pm: "promethium",
  Sm: "samarium",
  Eu: "europium",
  Gd: "gadolinium",
  Tb: "terbium",
  Dy: "dysprosium",
  Ho: "holmium",
  Er: "erbium",
  Tm: "thulium",
  Yb: "ytterbium",
  Lu: "lutetium",
  Hf: "hafnium",
  Ta: "tantalum",
  W: "tungsten",
  Re: "rhenium",
  Os: "osmium",
  Ir: "iridium",
  Pt: "platinum",
  Au: "gold",
  Hg: "mercury",
  Tl: "thallium",
  Pb: "lead",
  Bi: "bismuth",
  Po: "polonium",
  At: "astatine",
  Rn: "radon",
  Fr: "francium",
  Ra: "radium",
  Ac: "actinium",
  Th: "thorium",
  Pa: "protactinium",
  U: "uranium",
  Np: "neptunium",
  Pu: "plutonium",
  Am: "americium",
  Cm: "curium",
  Bk: "berkelium",
  Cf: "californium",
  Es: "einsteinium",
  Fm: "fermium",
  Md: "mendelevium",
  No: "nobelium",
  Lr: "lawrencium",
  Rf: "rutherfordium",
  Db: "dubnium",
  Sg: "seaborgium",
  Bh: "bohrium",
  Hs: "hassium",
  Mt: "meitnerium",
  Ds: "darmstadtium",
  Rg: "roentgenium",
  Cn: "copernicium",
  Nh: "nihonium",
  Fl: "flerovium",
  Mc: "moscovium",
  Lv: "livermorium",
  Ts: "tennessine",
  Og: "oganesson",
});

/** Atomic-number order, matching the reaction checker's symbol set. */
export const ELEMENT_ENTRIES: readonly { symbol: string; name: string }[] = Object.freeze(
  Object.entries(ELEMENT_NAMES).map(([symbol, name]) => Object.freeze({ symbol, name })),
);

export const ELEMENT_SYMBOLS: readonly string[] = Object.freeze(
  ELEMENT_ENTRIES.map((entry) => entry.symbol),
);

/**
 * The spoken name for an exact element symbol, or null for anything else.
 *
 * Exact case matters: `Co` is cobalt while `CO` is carbon monoxide, so a
 * lower-cased lookup would turn a formula into a different element.
 */
export function elementNameFor(symbol: string): string | null {
  if (!Object.hasOwn(ELEMENT_NAMES, symbol)) return null;
  return ELEMENT_NAMES[symbol] ?? null;
}
