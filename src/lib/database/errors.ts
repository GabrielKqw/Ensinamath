const messages = {
  configuration: "Configuração PostgreSQL inválida.",
  connection: "Não foi possível obter uma conexão PostgreSQL.",
  idle_connection: "Uma conexão PostgreSQL ociosa foi descartada.",
  query: "Falha ao executar a consulta PostgreSQL.",
  closing: "Os pools PostgreSQL estão indisponíveis durante o encerramento.",
  shutdown: "Falha ao encerrar os pools PostgreSQL.",
  transaction_begin: "Falha ao iniciar a transação PostgreSQL.",
  transaction_closed: "A consulta está fora do escopo da transação PostgreSQL.",
  transaction_commit: "Falha ao confirmar a transação PostgreSQL.",
  transaction_rolled_back: "O PostgreSQL reverteu a transação ao tentar confirmá-la.",
} as const;

export class DatabaseError extends Error {
  readonly code: keyof typeof messages;

  constructor(code: keyof typeof messages, message: string = messages[code]) {
    super(message);
    this.name = "DatabaseError";
    this.code = code;
  }
}
