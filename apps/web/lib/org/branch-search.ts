/** Branch search by code or name (002 T192, FR-078a): case- and accent-insensitive substring. */
const fold = (s: string) =>
  s
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/đ/g, "d")
    .replace(/Đ/g, "D")
    .toLowerCase();

export function filterBranches<T extends { code: string; name: string }>(items: T[], query: string): T[] {
  const q = fold(query.trim());
  if (!q) return items;
  return items.filter((b) => fold(b.code).includes(q) || fold(b.name).includes(q));
}
