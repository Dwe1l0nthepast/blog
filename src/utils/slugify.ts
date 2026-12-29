import kebabcase from "lodash.kebabcase";
import slugify from "slugify";

const hasNonLatin = (str: string): boolean => /[^\x00-\x7F]/.test(str);

/**
 * Normalize special tech tokens so they produce clean, collision-free URL slugs:
 * - "C#" / "F#" → "csharp" / "fsharp" (avoids stripping "#" and colliding with "C")
 * - standalone ".NET" → "dotnet" (avoids hidden dot-prefixed route segments like "/.net/")
 */
const normalizeTechTokens = (str: string): string =>
  str
    .replace(
      /(^|[\s/(-])([cf])#(?=$|[\s/),.!?:;-]|[^\x00-\x7F])/gi,
      "$1$2sharp"
    )
    .replace(/(^|[\s/(-])\.net(?=$|[\s/),.!?:;-]|[^\x00-\x7F])/gi, "$1dotnet");

/**
 * Slugify a string using a hybrid approach:
 * - Latin strings: slugify (e.g. "E2E Testing" → "e2e-testing")
 * - Strings with non-Latin chars: lodash.kebabcase (preserves non-Latin chars)
 */
export const slugifyStr = (str: string): string => {
  const normalized = normalizeTechTokens(str);
  if (hasNonLatin(normalized)) {
    return kebabcase(normalized);
  }
  return slugify(normalized, { lower: true });
};

export const slugifyAll = (arr: string[]) => arr.map(str => slugifyStr(str));
