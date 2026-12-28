/*
 * A soundtrack, as its title says: "Interstellar (Original Motion Picture Soundtrack)", "Arrival (Original Score)",
 * "Inception (Music from the Motion Picture)", "Yae no Sakura: Original Soundtrack II". Its page shows the trailer of
 * its film, from the film's studio's own channel on YouTube (lib/data/trailers.ts): the film is named by the title
 * without those words, and the studio by the record's label and copyright lines, which a soundtrack shares with
 * its film more often than not ("℗ 2014 WaterTower Music", "© 2014 Warner Bros. Entertainment Inc.").
 */

/** What makes a title a soundtrack's. */
const SOUNDTRACK = [
  /\boriginal\s+(?:[\p{L}\p{N}'’.&-]+\s+){0,4}?(?:soundtrack|score)\b/iu,
  /\bmotion\s+picture\s+soundtrack\b/i,
  /\bsoundtrack\s+from\s+the\s+(?:original\s+)?motion\s+picture\b/i,
  /\bmusic\s+from\s+(?:and\s+inspired\s+by\s+)?the\s+(?:original\s+)?motion\s+picture\b/i,
  /\bOST\b/,
];

/** A bracketed part at a title's end: "(Original Motion Picture Soundtrack)", "[Deluxe Edition]". */
const LAST_BRACKETS = /\s*[([][^()[\]]*[)\]]\s*$/;
/** What may stand between a film's name and the words that follow it. */
const SEPARATED = /[\s:\-–—|/,]+$/;
const NAME_AT_MOST = 120;

export interface Film {
  /** The film's name, as the title gives it: "Dune: Part Two". */
  name: string;
  /** Its part before a colon or a dash, for a trailer titled without the rest ("Guardians of the Galaxy"). */
  short: string;
}

/** The film a soundtrack is of, by its title; null for a title that isn't a soundtrack's. */
export function filmOf(title: string): Film | null {
  const whole = title.replace(/\s+/g, " ").trim();
  if (!SOUNDTRACK.some((words) => words.test(whole))) return null;
  // The brackets at the end go first ("(Original Motion Picture Soundtrack)", "[Deluxe Version]"), then the words
  // where they stand without them ("Interstellar: Original Motion Picture Soundtrack").
  let name = whole;
  while (LAST_BRACKETS.test(name) && name.replace(LAST_BRACKETS, "").trim()) name = name.replace(LAST_BRACKETS, "");
  for (const words of SOUNDTRACK) {
    const at = name.search(words);
    if (at < 0) continue;
    const before = name.slice(0, at).replace(SEPARATED, "").trim();
    // Words that come first ("Original Soundtrack: Blade Runner"): the name is what follows them.
    name = before || name.slice(at).replace(words, "").replace(/^[\s:\-–—|/,]+/, "").trim();
  }
  // Nothing left to search by: a record called "The Original Soundtrack" is not a film's.
  if (!/\p{L}.*\p{L}/u.test(name) || /^(?:the|a|an)$/i.test(name) || name.length > NAME_AT_MOST) return null;
  const short = name.split(/\s*(?::|\s[-–—]\s)\s*/)[0].trim();
  return { name, short: short.length >= 3 ? short : name };
}

export interface Studio {
  /** Its own word, by which the server keeps what was found. */
  key: string;
  /** How a label or a copyright line names it. */
  credit: RegExp;
  /** Its own main channels on YouTube, by their whole titles: a film's first trailer is theirs. */
  channels: RegExp;
  /** Any of its channels, its regional ones too ("Warner Bros. UK & Ireland"), looked at after the main ones. */
  family: RegExp;
}

/**
 * The studios whose trailers are taken, and their channels. A trailer from any other channel (a fan's, a trailer
 * site's, a cinema chain's) is never shown: better none than somebody's cut of it.
 */
export const STUDIOS: readonly Studio[] = [
  {
    key: "warner",
    credit: /\bwarner\s*bros\b|\bwatertower\b|\bnew line (?:cinema|productions)\b|\bdc (?:comics|entertainment|films|studios)\b/i,
    channels: /^warner bros\.?(?: pictures| entertainment| pictures animation)?$/i,
    family: /^(?:warner bros\b|new line cinema\b|dc$)/i,
  },
  { key: "paramount", credit: /\bparamount\b/i, channels: /^paramount pictures$/i, family: /^paramount\b/i },
  {
    key: "universal",
    credit: /\buniversal (?:pictures|studios|city studios)\b|\bback lot music\b|\billumination\b|\bdreamworks\b|\bfocus features\b/i,
    channels: /^(?:universal pictures|illumination|dreamworks animation|focus features)$/i,
    family: /^(?:universal pictures|illumination|dreamworks|focus features)\b/i,
  },
  {
    key: "sony",
    credit: /\bcolumbia pictures\b|\bsony pictures\b|\bscreen gems\b|\btri-?star pictures\b|\bmadison gate records\b/i,
    channels: /^(?:sony pictures entertainment|sony pictures classics|sony pictures animation|columbia pictures)$/i,
    family: /^(?:sony pictures|columbia pictures)\b/i,
  },
  {
    key: "disney",
    credit: /\bdisney\b|\bmarvel\b|\bpixar\b|\blucasfilm\b|\b(?:20th|twentieth) century\b|\bsearchlight\b|\bhollywood records\b/i,
    channels: /^(?:disney|walt disney studios|disney movie trailers|marvel entertainment|pixar|star wars|20th century studios|searchlight pictures)$/i,
    family: /^(?:disney|walt disney|marvel|pixar|star wars|20th century|searchlight)\b/i,
  },
  { key: "lionsgate", credit: /\blions\s*gate\b|\bsummit entertainment\b/i, channels: /^lionsgate(?: movies)?$/i, family: /^lionsgate\b/i },
  { key: "a24", credit: /\ba24\b/i, channels: /^a24$/i, family: /^a24\b/i },
  { key: "netflix", credit: /\bnetflix\b/i, channels: /^netflix$/i, family: /^netflix\b/i },
  {
    key: "amazon",
    credit: /\bmetro-goldwyn-mayer\b|\bmgm\b|\bamazon (?:content services|studios|mgm)\b|\bprime video\b/i,
    channels: /^(?:prime video|amazon mgm studios|mgm)$/i,
    family: /^(?:prime video|amazon mgm|mgm)\b/i,
  },
  { key: "apple", credit: /\bapple (?:original films|tv|studios|video programming)\b/i, channels: /^apple tv\+?$/i, family: /^apple tv\b/i },
  { key: "hbo", credit: /\bhbo\b|\bhome box office\b/i, channels: /^(?:hbo|hbo max)$/i, family: /^hbo\b/i },
  { key: "neon", credit: /\bneon rated\b|\bneon films\b/i, channels: /^neon$/i, family: /^neon$/i },
  { key: "legendary", credit: /\blegendary (?:pictures|entertainment)\b/i, channels: /^legendary$/i, family: /^legendary\b/i },
  { key: "blumhouse", credit: /\bblumhouse\b/i, channels: /^blumhouse$/i, family: /^blumhouse\b/i },
];

/**
 * The studios a soundtrack's label and copyright lines name, the likeliest first: its copyright lines (whoever
 * holds the film's music holds the film, as a rule), then its label (a studio's own label, as WaterTower Music is
 * Warner Bros.'). Their keys, each once.
 */
export function studiosOf(label: string, rights: readonly string[]): string[] {
  const keys: string[] = [];
  for (const text of [...rights, label]) {
    for (const studio of STUDIOS) if (studio.credit.test(text) && !keys.includes(studio.key)) keys.push(studio.key);
  }
  return keys;
}
