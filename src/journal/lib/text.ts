export const countWords = (text: string) => text.split(/\s+/).filter(Boolean).length;

export const firstLine = (text: string) => text.trim().split("\n", 1)[0].trim();

const AROUND = 60;

/** The first line, or the words around the match when the match is further down. */
export function excerpt(text: string, query = ""): string {
  const line = firstLine(text);
  const flat = text.replace(/\s+/g, " ").trim();
  const at = query ? flat.toLowerCase().indexOf(query.toLowerCase()) : -1;
  if (at < 0 || line.toLowerCase().includes(query.toLowerCase())) return line;
  const start = at <= AROUND ? 0 : flat.indexOf(" ", at - AROUND) + 1;
  return `${start > 0 ? "…" : ""}${flat.slice(start, at + query.length + AROUND * 2)}`;
}
