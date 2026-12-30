// Tells Spanish from English by common words, because feeds do not mark the language of each article.

/** A pattern for whole words. Unlike \b, it treats accented letters as letters. */
export const wholeWords = (words, flags = 'i') => new RegExp(`(?<![\\p{L}\\d])(?:${words})(?![\\p{L}\\d])`, `${flags}u`);

// Lower case only. "El Salvador", "Los Angeles" and "De la Rosa" are names, not Spanish text.
const SPANISH = wholeWords(`el|la|los|las|del|de|en|una?|unos|por|para|con|que|y|se|su|sus|al|más|sin|entre|sobre|tras|contra|según|desde|hasta|pero|es|son|qué|cómo|años?|personas?|país(?:es)?
  |deja|dice|dijo|muert[oa]s?|heridos?|gobierno|presidente|ataques?|guerra|protestas?|policía|ministro|\\p{L}+ci(?:ón|ones)|[Tt]erremoto|[Ss]anciones|[Ee]lecciones|[Pp]rotestas|[Gg]uerra`.replace(/\s+/g, ''), 'g');
const ENGLISH = wholeWords('the|of|in|to|and|an?|on|for|as|is|are|was|after|with|at|by|from|over|its?|says?|said|has|have', 'gi');
// Portuguese, French and Italian share many short words with Spanish. These they do not share.
const OTHER = wholeWords('não|uma|em|pelo|pela|foi|ao|les|des|du|une|et|est|dans|pour|sur|avec|aux?|il|di|che|gli|della|nel|sono');

export function isSpanish(text) {
  const start = text.slice(0, 400);
  if (OTHER.test(start)) return false;
  const spanish = start.match(SPANISH)?.length ?? 0;
  return /[¿¡]/.test(start) || (spanish >= 2 && spanish > (start.match(ENGLISH)?.length ?? 0));
}
