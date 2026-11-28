export function hasTableShape(headers: unknown, rows: unknown): boolean {
  return (
    Array.isArray(headers) &&
    headers.length > 0 &&
    headers.every((header) => typeof header === "string") &&
    Array.isArray(rows) &&
    rows.every(
      (row) =>
        Array.isArray(row) &&
        row.length === headers.length &&
        row.every((cell) => typeof cell === "string"),
    )
  );
}
