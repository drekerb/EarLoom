// Exact leaf predicate from upstream parserCore. MineLink has already parsed the lyric data.
export const INTERLUDE_FULL_TEXT='......';
export const isInterludeLine=(line)=>line.fullText===INTERLUDE_FULL_TEXT;
