import { MathText } from "@/components/math/math-text";
import type { TableBlock } from "@/features/daily-challenge/question";
import { hasTableShape } from "./table-shape";

export function ContentTable({ headers, rows }: Omit<TableBlock, "kind">) {
  if (!hasTableShape(headers, rows)) {
    return <p className="text-sm text-muted-foreground">Tabela indisponível.</p>;
  }

  return (
    <div
      role="region"
      aria-label="Tabela de dados"
      tabIndex={0}
      className="max-w-full overflow-x-auto focus-visible:outline-2 focus-visible:-outline-offset-2"
    >
      <table className="w-full border-collapse text-left text-sm tabular-nums">
        <thead className="bg-muted">
          <tr>
            {headers.map((header, index) => (
              <th key={index} scope="col" className="min-w-16 border-b px-2 py-2 font-medium sm:px-3">
                <MathText text={header} wrapSlashes />
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.length === 0 ? (
            <tr>
              <td colSpan={headers.length} className="px-3 py-2 text-muted-foreground">
                Nenhum dado disponível.
              </td>
            </tr>
          ) : (
            rows.map((row, rowIndex) => (
              <tr key={rowIndex} className="border-b">
                {row.map((cell, cellIndex) => (
                  <td key={cellIndex} className="px-2 py-2 sm:px-3">
                    <MathText text={cell} wrapSlashes />
                  </td>
                ))}
              </tr>
            ))
          )}
        </tbody>
      </table>
    </div>
  );
}
