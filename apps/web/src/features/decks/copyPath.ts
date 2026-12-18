export const copyPath = (id: string) =>
  id.startsWith("community:")
    ? `/api/public-decks/${encodeURIComponent(id.slice("community:".length))}/copy`
    : `/api/base-decks/${encodeURIComponent(id)}/copy`;
