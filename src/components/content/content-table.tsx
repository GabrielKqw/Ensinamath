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
      <table className="w-max min-w-full border-collapse text-left text-sm tabular-nums">
        <thead className="bg-muted">
          <tr>
            {headers.map((header, index) => (
              <th key={index} scope="col" className="border-b px-3 py-2 font-medium">
                <MathText text={header} />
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
                  <td key={cellIndex} className="px-3 py-2">
                    <MathText text={cell} />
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
