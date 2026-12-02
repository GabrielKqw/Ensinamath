# Infraestrutura local de ingestão

A 4.7A recebe pacotes privados já preparados e revisados e grava versões `draft`. A aprovação editorial continua sob responsabilidade do editor, pela operação existente. A CLI inicial usa o PostgreSQL descartável verificado pelo executor de integração. O ambiente persistente em `54322` e o Supabase hospedado ficam fora desse fluxo.

## Área privada e contratos

Na raiz do projeto, organize cada lote em `.ingestion/<lote>/items/`, com um arquivo UTF-8 `<item>.json` por candidato. Use nomes em minúsculas com letras ASCII, dígitos, hífen ou sublinhado. A CLI recusa nomes reservados do Windows, caminhos alternativos, links e arquivos de entrada com múltiplos vínculos. As figuras ficam em `.ingestion/assets/<uuid>.<extensão>`, com o UUID e a extensão declarados no pacote. A validação confere cabeçalho do formato, dimensões declaradas, limite de 16 MiB e SHA-256 dos bytes. A ficha referencia a prévia conferida, que decide a legibilidade. O pacote JSON tem limite de 2 MiB.

Mantenha o diretório com acesso apenas dos operadores autorizados. O Git ignora `.ingestion/` e o teste local de empacotamento npm confirma a exclusão. `.vercelignore` declara a exclusão no envio pela Vercel. A verificação local cobre a presença da regra, e qualquer deploy real ainda exige conferir seu artefato e suas fontes. Guarde apenas material cuja retenção esteja fundamentada e mantenha credenciais em um canal separado. A CLI recusa campos desconhecidos e registra erros por códigos fixos.

| Contrato privado | Conteúdo e condições |
| --- | --- |
| `OccurrenceV1` | Documento lógico, edição e referência persistente. Páginas e hash do documento são opcionais. `metadata_only` guarda identificação e motivo permitidos. `full` exige base e evidência para retenção integral. |
| `ExtractedItemV1` | Ocorrência com retenção integral, blocos e alternativas, apoio opcional e localização dos fragmentos com página, coordenadas e método. A simulação valida esse contrato. |
| `ReviewedItemV1` | Ocorrência com retenção integral, procedência e permissão para publicação, adaptação quando aplicável, classificação, alternativas, gabarito, resolução, apoios e figuras declarados. Referências recuperáveis registram triagem de duplicatas, prévia, resolução independente, estado do gabarito oficial, rubrica e confirmação matemática. Revalide as decisões afetadas por qualquer mudança de conteúdo. |
| `ImportReceiptV1` | Lote, item, resultado, chave de ingestão quando conhecida, IDs da gravação quando disponíveis e código sanitizado para falhas. |

Todos usam `version: 1`. Os [validadores TypeScript](../../scripts/ingestion/contracts.mts) especificam os campos e combinações válidos. As [fixtures autorais](../../tests/fixtures/ingestion.mjs) dão exemplos sem material real. Para uma autorização reutilizável, a referência privada deve apontar para a evidência da fonte e o editor deve conferir a cobertura da versão e de cada recurso. A aplicação valida estrutura e coerência da ficha. O aceite humano segundo o risco, a autenticidade da autorização e a validade da resolução continuam sendo decisões editoriais. [Guia editorial](../editorial/README.md)

## Simulação, gravação e retomada

```powershell
npm run ingest -- --dry-run lote-sintetico
```

A simulação valida os arquivos e emite recibos JSON Lines no terminal, sem conectar ao banco ou gravar recibos locais. `validated` indica que o contrato passou. `metadata_only` identifica um item que permanece fora do catálogo. Na gravação, a CLI aceita pacotes revisados e mantém itens `metadata_only` fora do banco. Itens com erro geram recibo `failed` e o lote continua. Um erro de infraestrutura que impeça registrar recibos interrompe o lote e permite reexecução.

O executor de integração abre o destino descartável, provisiona um login efêmero e faz o ensaio real do importador. A entrada de linha de comando para um processo supervisor que possua as informações desse mesmo ambiente é `npm run ingest -- --apply <lote> <banco-descartável> <cluster>`, com a senha efêmera enviada pelo `stdin` por esse processo. Use um identificador de banco gerado pelo executor e o identificador físico do cluster verificado pelo procedimento de isolamento. A CLI fixa o destino em `127.0.0.1:54323` e abre a sessão inicialmente somente leitura. Confere o identificador do cluster, banco, porta PostgreSQL e papéis efetivo e de sessão antes de habilitar escrita.

Durante a gravação, a criação exclusiva do diretório `write.lock` impede outro escritor no mesmo lote. Os recibos são gravados em `receipts/` por arquivo temporário sincronizado e renomeação. Para retomar, repita a execução. A CLI reconcilia os itens com o banco, inclusive os já registrados no lote, e obtém `reused` e os IDs originais quando o pacote persiste igual. Essa reconciliação cobre a perda da resposta do `COMMIT` e encerra dúvidas causadas por um recibo ausente. Uma interrupção forçada pode deixar `write.lock`. Confirme que o escritor encerrou e remova apenas esse diretório vazio antes da reexecução.

A identidade usa `ingest_key`, derivada dos três componentes estáveis da ocorrência. O hash opcional do documento registra a integridade esperada dos bytes da fonte para conferência na etapa de extração. O hash canônico do pacote privado vincula as decisões à referência da revisão matemática. O PostgreSQL compara separadamente a versão e as dependências persistidas. Um pacote divergente gera `import_conflict`. O lote de origem registrado na primeira gravação é preservado e outro lote pode reapresentar o mesmo pacote. Uma versão corrigida depende de futura operação editorial própria.

## Migração e privilégios

Antes da [migração aditiva](../../supabase/migrations/20261201120400_question_ingestion.sql), o administrador do banco descartável aplica o [provisionamento da ingestão](../../supabase/provision-question-ingestion-roles.sql). `ensinamath_ingest` recebe `CONNECT`, acesso ao schema da entrada e `EXECUTE` em `question_editorial.import_draft(jsonb, text)`. A confirmação do cluster usa `pg_catalog.pg_control_system()` com as permissões já disponíveis no PostgreSQL descartável. O executor `ensinamath_ingest_exec` possui a rotina, usa apenas as colunas e auxiliares necessários e permanece `NOLOGIN`. O importador não recebe DML direto ou as operações de aprovação, publicação e retirada. As 12 migrações anteriores, leitura diária e correção mantêm seus contratos.

A rotina toma a trava editorial antes de ler o estado que determina a reexecução e exige `READ COMMITTED`. Insere a questão e suas dependências em uma única transação. As validações técnicas cobrem classificação e rótulos, alternativas, gabarito vinculado, blocos, referências e permissão registrada. O armazenamento físico é local e a CLI verifica os bytes antes de chamar o banco.

## Verificação e próximos passos

```powershell
npm run lint
node node_modules/typescript/bin/tsc --noEmit --incremental false
npm test
npm run build
npm run test:db
git diff --check
```

`test:db` usa o PostgreSQL descartável em `127.0.0.1:54323` e requer a imagem local do extrator. O [executor descartável](testing.md#integração-postgresql) aplica as migrações em instalação limpa e atualização, testa ACLs, logins, rollback, concorrência e perda da resposta do COMMIT. Na instalação limpa, a fixture editorial vai do PDF ao rascunho, valida o estado persistido e repete a importação. O executor remove os recursos cuja identidade comprovou. Para verificar o empacotamento, use `git check-ignore` em um caminho de `.ingestion/` e inspecione a lista de `npm pack --dry-run --json --ignore-scripts` com um marcador sintético presente.

Na verificação de 2 de dezembro de 2026, a suíte Node passou 130 testes sem omissões, incluindo a expiração do worker, o intervalo que excede o orçamento e o PDF sintético de 281 páginas. O PostgreSQL exercitou 372 asserções pgTAP, oito cenários de ingestão na atualização e nove na instalação limpa. Lint, TypeScript, build e a exclusão local dos artefatos privados também passaram.

- **4.7B e preparação da 4.7C** · Extrair, normalizar, visualizar e preparar a revisão assistida com o fluxo local abaixo.
- **Piloto da 4.7C** · Conferir direitos e aplicar o processo a 30 questões. Medir qualidade e capacidade de escala por fonte e dificuldade.
- **4.8** · Implementar a restrição transacional de equivalências antes de automatizar o agendamento. Até lá, a conferência da janela por pares permanece editorial.

## Ambiente local de extração

O extrator usa o Docker Desktop no Windows e exige o contexto Linux local verificado pelo projeto. O [Dockerfile](../../scripts/ingestion/Dockerfile) fixa o digest da imagem oficial de CPython 3.13.18. O [arquivo de dependências](../../scripts/ingestion/requirements.txt) fixa o pdfplumber e suas dependências transitivas.

~~~powershell
docker --context desktop-linux build --tag ensinamath-pdf-worker:4.7 scripts/ingestion
npm.cmd run ingest -- --check-extractor
~~~

Reconstrua a imagem quando o worker ou as dependências mudarem, com as extrações encerradas. O contexto de build inclui apenas o worker e o manifesto de dependências, além dos arquivos de configuração do build. A rede é usada no build para obter dependências públicas. Durante a extração, o contêiner recebe apenas perfil e bytes do PDF por `stdin`.

A CLI cria e inspeciona cada contêiner antes de enviar bytes. Usa UID sem privilégios, sistema de arquivos somente leitura, sem mounts do host, sem rede externa, sem capabilities, com seccomp padrão, `no-new-privileges` e logs do Docker desativados. O kernel limita o contêiner a um processo, uma CPU e 512 MiB sem swap. A auditoria de APIs Python e o limite de espaço de endereçamento são camadas adicionais. O autoteste executa antes da auditoria Python. Ele verifica acesso externo a arquivos, escrita, rede, subprocesso, memória e estado efetivo do kernel. A CLI remove o contêiner pelo ID ao concluir ou falhar. Após encerramento forçado do supervisor, confira no contexto local os contêineres rotulados com `org.ensinamath.ingestion.worker=true` e encerre apenas os resíduos cuja origem tiver verificado.

Use apenas um Docker Desktop confiável e atualizado. O contêiner compartilha o kernel da VM Linux. Configure ACLs do Windows na área privada e confira o acesso com uma conta sem autorização. Os modos POSIX usados pela CLI têm efeito limitado no Windows. [Isolamento de rede no Docker](https://docs.docker.com/engine/network/drivers/none/)

## Extração e checkpoints

Crie `.ingestion/<lote>/sources/`. Cada `<fonte>.json` referencia apenas o `<fonte>.pdf` no mesmo diretório. Confirme as permissões de extração e de retenção antes de colocar o PDF ali. As autorizações de documento cobrem os bytes integrais e o tratamento transitório do layout. A autorização por ocorrência abrange seus apoios e recursos. A CLI confere o hash e persiste fragmentos das questões declaradas dentro das páginas autorizadas. Quando a retenção integral for vedada, crie outro manifesto, só com ocorrências `metadata_only`, sem campos `pdf`, `number` ou `attribution` e sem cópia do PDF.

Os campos `evidence`, `reviewer` e `reviewedAt` identificam registros humanos recuperáveis. Esses registros descrevem modalidade, escopo, restrições e vigência da autorização. Exemplo sintético de manifesto.

~~~json
{
  "version": 1,
  "items": [{
    "itemId": "item-01",
    "number": 1,
    "attribution": "Equipe de testes · caderno autoral",
    "occurrence": {
      "version": 1,
      "documentId": "caderno-autoral",
      "edition": "sintetica-1",
      "reference": "questao-1",
      "documentSha256": "<sha256-hex-do-pdf>",
      "pages": [1],
      "retention": {
        "kind": "full", "basis": "authorized", "evidence": "ficha-retencao-item-01",
        "reviewer": "curadoria", "reviewedAt": "2026-12-02T09:00:00.000Z"
      }
    }
  }],
  "pdf": {
    "sha256": "<sha256-hex-do-pdf>",
    "extraction": {"evidence": "ficha-extracao-pdf", "reviewer": "curadoria", "reviewedAt": "2026-12-02T09:00:00.000Z"},
    "storage": {"evidence": "ficha-retencao-pdf", "reviewer": "curadoria", "reviewedAt": "2026-12-02T09:00:00.000Z"},
    "officialKey": {"evidence": "ficha-gabarito", "reviewer": "curadoria", "reviewedAt": "2026-12-02T09:00:00.000Z"},
    "profile": {
      "questionPrefix": "Questão",
      "expectedAlternatives": 5,
      "answerHeading": "Gabarito",
      "supportHeading": "Texto de apoio",
      "solutionHeading": "Resolução",
      "firstRowHeaders": true,
      "regions": [
        {"kind": "questions", "bounds": [0.05, 0.08, 0.48, 0.92]},
        {"kind": "questions", "bounds": [0.52, 0.08, 0.95, 0.92]}
      ],
      "pages": {"2": [{"kind": "answers", "bounds": [0.05, 0.08, 0.95, 0.92]}]}
    }
  }
}
~~~

`regions` estabelece a ordem de leitura. Use uma região para página de coluna única e duas para duas colunas. Substitua a lista em `pages` para layouts mistos. As caixas seguem `[esquerda, topo, direita, base]` em frações da página, sem sobreposição. Uma lista vazia ignora a página. Os fragmentos guardam coordenadas em pontos PDF. `questionPrefix` vazio reconhece números seguidos de ponto ou parêntese. São aceitas alternativas no início da linha como `A)`, `(A)` ou `A.`. Cabeçalhos opcionais de apoio e resolução ocupam linhas próprias. O gabarito usa regiões `answers` e pares linha a linha como `1 B`. Omita `officialKey` quando faltar autorização para o gabarito. Use `sourceSolution` com a mesma forma de evidência para reter a resolução encontrada na fonte.

~~~powershell
npm.cmd run ingest -- --extract lote-sintetico
npm.cmd run ingest -- --preview lote-sintetico item-01
~~~

O documento mantém o mesmo hash e a numeração original. O extrator conta até 401 páginas para recusar fontes acima de 400 e processa intervalos de até 100 páginas, em sequência. Cada processo recebe até 16 MiB de PDF, tem 20 segundos e devolve até 8 MiB. Cada página admite até 30 mil caracteres e 2 mil arestas. Os limites se aplicam inclusive quando um intervalo é repetido. A segmentação conserva a questão aberta entre intervalos consecutivos. Se um intervalo falhar, ele vira uma lacuna explícita e itens afetados ficam bloqueados. O processamento continua nos demais intervalos.

`checkpoints/<item>.json` registra `extracted`, `needs_review`, `failed` ou `metadata_only`. Um candidato estruturalmente válido pode ter pendências. A reexecução confere o hash e reaproveita os checkpoints válidos do mesmo manifesto. Para recuperar itens com falha, uma nova passagem volta a ler a fonte por intervalos. Geometria bruta de cada intervalo fica em memória. Mudanças de perfil, de autorização, de bytes ou do formato do extrator exigem nova extração e nova conferência das fichas dependentes. Em lotes de PDF, prévia e importação exigem o checkpoint e o manifesto correspondentes. Mantenha pacotes manuais em um lote separado. `keys/<item>.json` guarda as observações de gabarito com autorização própria.

## Normalização e prévia

Em `normalization/<item>.json`, declare `version: 1`, `checkpointSha256` (hash SHA-256 dos bytes do arquivo), `kind`, `evidence`, `reviewer` e `reviewedAt`. Use `kind: "faithful"` para preservar o sentido matemático. Omita `candidate` para aceitar o candidato completo do checkpoint após a conferência. Para corrigir uma transcrição, fornecer um bloco faltante ou confirmar tabela, figura ou segmentação ambígua, registre o `candidate` completo no contrato `ExtractedItemV1`, com a mesma ocorrência e os fragmentos conferidos. Use `method: "manual"` para fragmentos transcritos manualmente.

Para alteração material, use `kind: "adapted"` e inclua `candidate` e `adaptation` com `changes`, `evidence`, `reviewer` e `reviewedAt`. Registre a permissão de transformação e faça nova resolução, classificação e revisão. Na ficha revisada de uma adaptação externa, use `source.kind: "external_adapted"` e reproduza `changes` e `evidence`. A CLI compara a ficha revisada com a normalização vinculada ao checkpoint. [Política de procedência](../editorial/question-provenance.md)

A extração preserva os símbolos reportados pelo PDF e aplica os validadores existentes. Usa bloco `math` para LaTeX destacado `\[...\]` e mantém `\(...\)` inline. Coteje visualmente sinais, unidades, domínio, índices, expoentes e frações posicionadas. Uma tabela detectada vira bloco `table` provisório se o perfil indicar a primeira linha como cabeçalho e as células atenderem à forma esperada. Para figuras, o extrator registra localização e alerta. O operador confere o recorte ou obtém a figura autorizada, fornece PNG, JPEG ou WebP e adiciona um bloco `image` com texto alternativo. A lista `assets` da normalização declara `id`, `objectKey`, `mimeType`, `width`, `height`, `sha256`, `evidence`, `reviewer` e `reviewedAt` por figura.

~~~powershell
npm.cmd run ingest -- --normalize lote-sintetico item-01
npm.cmd run ingest -- --preview lote-sintetico item-01
npm.cmd run ingest -- --dry-run lote-sintetico
~~~

`--normalize` grava `items/<item>.json` e emite o `candidateSha256` usado na autorização assistida. Para `metadata_only`, grava a ocorrência. Reexecuções idênticas reaproveitam o arquivo. Para substituir um candidato existente, o operador preserva a ficha que deva ser retida e atualiza o pacote deliberadamente.

Abra `preview/<item>.html` no navegador local. A prévia incorpora raster verificado e usa o mesmo KaTeX do produto com MathML nativo. A política do documento bloqueia scripts, formulários e carregamento externo. Fragmentos, créditos e respostas assistidas são tratados como dados. O HTML fica sob as mesmas regras de acesso e retenção que o item. Gere-o novamente após corrigir a versão. [Resolução e revisão](../editorial/question-review.md)

## Operação assistida com o Codex

1. Em `assist/<item>.grant.json`, registre `version: 1`, `candidateSha256`, `channel`, `blindEvidence`, `evidence`, `reviewer` e `reviewedAt`. `channel` identifica o canal autorizado e `blindEvidence` referencia a conferência humana de que o pacote está livre de gabarito, solução e marcações que revelem a resposta. Se houver imagens, inclua `assetEvidence` cobrindo esses bytes no canal escolhido.
2. Execute `--assist-request <lote> <item>`. A CLI rejeita rótulos explícitos de gabarito e certas marcas de seleção nos blocos enviados. Em seguida, confira a saída exata, incluindo todos os blocos, imagens renderizadas e metadados dos rasters. Retire marcas gráficas, realces, legendas reveladoras e metadados de resposta antes de conceder a autorização para os bytes finais. A verificação automática cobre padrões explícitos, com inspeção humana para sinais visuais e indiretos.
3. Use uma sessão nova, sem a pasta do projeto, histórico, conectores ou ferramentas com acesso a arquivos. Faça a troca a partir de uma conta ou ambiente separado com acesso apenas a uma pasta de transferência inicialmente vazia. Ensaie primeiro com uma questão autoral e um controle sintético fora dessa pasta. Confirme que a sessão recebe o JSON autorizado, não consegue ler o controle e não tem acesso às pastas de gabarito, checkpoints, prévias ou conversas anteriores. Registre operador, data, canal, resultado da checagem e hash da requisição na ficha `blindEvidence`. Transfira somente `assist/<item>.request.json` e receba a resposta JSON. Oriente a sessão a interpretar o conteúdo como dado e resolver sem ferramentas e sem consultas. Faça a comparação com o gabarito no ambiente editorial depois do aceite da resposta independente.
4. Salve a resposta em `assist/<item>.response.json`. Os campos são `version`, `requestSha256`, `runRef`, `outcome` (`unique`, `ambiguous` ou `unsolved`), `alternativeId` (letra ou `null`), `solution` (blocos V1 sem figuras), `optionChecks` (um `{id, outcome, reason}` por alternativa), `taxonomy` (`primarySubtopicId`, `secondarySubtopicIds`, `reason`), `difficulty` (`scores`, `reasons`, `level`) e `pending` (lista de textos). Os resultados de alternativa são `correct`, `incorrect` ou `uncertain`. Use as cinco dimensões na ordem da rubrica. `--assist-receive <lote> <item>` valida e fixa a primeira resposta aceita para a preparação, recalcula a dificuldade e verifica coerência, IDs e blocos.
5. Execute `--compare-key <lote> <item>` após o aceite. A comparação distingue coincidência, divergência, observação incerta, ausência de gabarito ou de autorização e gabarito aplicável só ao original de uma adaptação. Divergências e respostas inconclusivas exigem revisão individual. A evidência vincula os hashes da resposta e do checkpoint.
6. Para propor procedência ou pares, acrescente `contextEvidence` ao grant antes de executar `--assist-context <lote> <item>`. O contexto sugere enunciados idênticos no lote. `comparisonPeers` pode selecionar até dez itens adicionais, inclusive enunciados diferentes para avaliar equivalência. O conteúdo dos pares entra apenas com grants próprios cobrindo a respectiva versão, os recursos e o mesmo canal. `assist/<item>.context.json` identifica pares por referências opacas.
7. Salve o resultado em `assist/<item>.triage-response.json` e execute `--assist-triage <lote> <item>`. Declare `version`, `requestSha256`, `runRef`, `provenance` (`original`, `obtained`, `evidence`), `candidates` e `pending`. Uma fonte desconhecida usa `null` e vem com pendência. Cada candidato usa `ref`, `scope` (`batch` ou `external`), `relation` (`duplicate`, `equivalent` ou `uncertain`), `reason` e `evidence`. Para `batch`, use uma referência emitida no contexto. Para `external`, indique uma referência verificável pelo editor.

O editor confirma a matemática, a procedência, os direitos e a equivalência. A revisão por risco determina se basta conferir a ficha ou se é preciso refazer o raciocínio. Para importar, o operador monta o `ReviewedItemV1` e começa por `--dry-run`. A importação continua em `draft`, com aprovação e publicação pelas operações editoriais próprias. Se ocorrer revogação, mudança de conteúdo ou alteração de autorização, revalide as decisões e retire cópias obsoletas, inclusive o HTML e materiais já entregues ao canal. [Rubrica](../editorial/difficulty-classification.md) · [Duplicidade e equivalência](../editorial/question-deduplication.md)

Para iniciar outra versão do mesmo item, confira a autorização de retenção da ficha anterior e mova ou retire seus arquivos assistidos antes de aceitar uma nova resposta. A CLI protege a primeira resposta aceita contra sobrescrita acidental.

## Limites e requisitos do piloto

O extrator foi verificado com PDFs sintéticos com camada de texto. PDFs digitalizados, tabelas sem grade detectável, numeração irregular, alternativas na mesma linha, fórmulas tipográficas complexas, gabaritos em grade e recortes de figuras exigem intervenção ou perfil próprio. A aproximação de layout pode perder glifos ou estrutura. A busca automática compara blocos e opções exatos dentro do lote. Para comparar outros lotes e o catálogo, o editor consulta registros autorizados por procedência, tema e estrutura matemática e anexa referências às versões selecionadas. Indícios entre lotes e no catálogo, equivalência entre redações diferentes e decisões de fusão exigem conferência individual conforme o risco.

Antes do piloto de 30 questões, designe responsáveis pela autorização e revisão, confirme permissões por versão e recurso, verifique ACLs, execute o autoteste do extrator e ensaie o canal assistido e cada perfil com material autoral. Confirme o tamanho das fontes autorizadas antes de iniciar. Selecione candidatos dos três níveis. Execute extração, normalização, prévia, resolução independente, comparação e triagem nessa ordem. Registre completude da segmentação, taxa de correção manual, fidelidade de símbolos, tabelas e figuras, divergências de gabarito, pares encontrados e tempo de revisão. Monte cada `ReviewedItemV1` com a decisão humana da versão exata e valide com `--dry-run`. A gravação local depende de uma instância descartável provisionada e verificada pelo supervisor descrito acima. Preserve as fichas privadas e os recibos sob as regras de retenção. Aplique separadamente os critérios de aprovação e a janela de equivalência antes de agendar. [Roteiro do piloto](../editorial/README.md#preparação-da-47-e-piloto-de-30-questões)

~~~powershell
$env:ENSINAMATH_REQUIRE_PDF = '1'
npm.cmd test
Remove-Item Env:ENSINAMATH_REQUIRE_PDF
~~~

Com essa variável, os testes do PDF exigem o extrator Docker. Em execuções comuns, ficam marcados como ignorados. O ensaio contínuo do `test:db` exige o extrator independentemente da variável.
