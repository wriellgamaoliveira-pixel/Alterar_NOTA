# PDF para OFX no navegador

A rota `#/movimentacoes-bancarias/pdf-ofx` agora carrega o conversor sob demanda. A aplicação continua estática no GitHub Pages, com React/TypeScript e Vite. Não há backend nem upload de extratos.

## Uso

1. Entre em **Movimentações bancárias → PDF para OFX**. A preparação começa automaticamente nessa tela; não é necessário visitar o Hugging Face, criar conta ou baixar arquivos manualmente.
2. Aguarde a mensagem de ferramentas prontas. Na primeira vez, o navegador busca aproximadamente 64 MB de pesos quantizados e 22 MB de runtime WASM, além dos pequenos arquivos auxiliares. O volume transferido depende da compressão e do cache existente.
3. Informe o ano de referência e selecione o PDF local. Texto digital é extraído diretamente; páginas sem texto suficiente são renderizadas e passam pelo OCR. A opção **Forçar OCR** permite usar esse caminho também em PDFs que já têm texto.
4. Confira a identificação preenchida automaticamente: banco, agência, conta, titular e saldo, quando presentes. Se o banco não for identificado, informe seu código ou escolha uma sugestão. Se faltar o titular/CNPJ, selecione a empresa já cadastrada ou informe o titular; CNPJ não é obrigatório no OFX. Os dados do cadastro são consultados pelo estado já carregado no Portal, sem alterar as empresas.
5. Veja a conciliação e as pendências. Linhas digitais com sinal/coluna inequívoca, datas confiáveis e conciliação completa são marcadas automaticamente. Em conferência parcial, o botão de confirmação em lote aceita apenas as linhas com evidência segura. O filtro **Mostrar somente pendentes** facilita revisar exceções. OCR, conflitos e alterações exigem conferência; editar uma linha retira sua confirmação. Informe/corrija o saldo final real e a data se não tiverem sido encontrados.
   A opção **Marcar todas como conferidas**, ao lado de salvar, permite declarar a conferência manual de todo o lote após um aviso explícito. Inclui todas as páginas e linhas ocultas pelo filtro. Cancelar preserva as marcações; confirmar marca apenas linhas com data, histórico, valor e crédito/débito válidos. Campos inválidos ficam destacados e pendentes. Essa ação não muda números, sinais nem o resultado da conciliação, e não dispensa validações de conta/saldo na exportação. A mensagem de erro distingue falta de conferência dos campos específicos que precisam de correção.
6. Clique em **Salvar OFX conferido**. No Chrome/Edge compatível, o seletor nativo permite escolher nome e destino. Cancelar não inicia um download alternativo. Em navegadores sem essa API, o download padrão determina o destino. O OFX utiliza todas as linhas da prévia, independentemente da página visível ou do filtro de pendências.

**Salvar rascunho local** grava somente mediante clique, incluindo o texto extraído e as linhas não convertidas para apoiar a conferência posterior. **Carregar rascunho local** reabre a última revisão desse navegador e exige conferir as linhas novamente. **Salvar cópia em pasta** escreve `rascunho-bancario.json`, pedindo confirmação antes de substituir uma cópia existente. Esse botão exporta a cópia; não implementa importação de JSON.

## Organização e integração

| Arquivo | Responsabilidade |
| --- | --- |
| `src/pages/BankMovements.tsx` | Mantém os menus existentes e usa `React.lazy`/`Suspense` para carregar o conversor apenas na rota PDF. |
| `src/components/banking/BankPdfConverter.tsx` | Preparação automática ao montar, seleção, progresso, cancelamento, prévia, revisão e salvamento. Ao desmontar, encerra o worker e libera o modelo. |
| `src/components/banking/TransactionReview.tsx` | Conta e edição das linhas. Uma edição retira a confirmação da linha. |
| `src/components/banking/StatementSummary.tsx` | Quantidades, créditos, débitos, conciliação e confirmação em lote das linhas elegíveis. |
| `src/services/banking/ia-setup.ts` | Cliente do worker, mensagens, timeout de inatividade, preparação do IndexedDB e tratamento de falhas. |
| `src/services/banking/ocr.worker.ts` | Transformers.js em Web Worker com WASM, modelo com revisão fixa e Cache API. Imagens e inferência permanecem locais. |
| `src/services/banking/pdf-reader.ts` | PDF.js, extração de texto, renderização por página, segmentação e OCR sequencial. |
| `src/services/banking/pdf-header-ocr.ts` | OCR da região inicial em imagem quando o restante do PDF tem texto digital; não reprocessa a tabela financeira. |
| `src/services/banking/line-segmentation.ts` | Projeção horizontal e divisão de linhas longas, necessárias porque TrOCR reconhece linhas. |
| `src/services/banking/statement-parser.ts` | Datas e valores brasileiros, sinais explícitos e alertas. Mantém linhas não reconhecidas para consulta. |
| `src/services/banking/statement-values.ts` | Valores em centavos, sinais, datas por extenso e associação das quantias às posições horizontais. |
| `src/services/banking/statement-analysis.ts` | Seleciona o leitor adequado e reúne movimentações, identificação e conferência. |
| `src/services/banking/statement-table.ts` | Tabelas com Crédito/Débito/Saldo ou Valor/Saldo, históricos quebrados e conferência nas duas ordens de listagem. |
| `src/services/banking/statement-cards.ts` | Extratos em cartões com datas por extenso, valores em outra linha e saldos diários. |
| `src/services/banking/statement-metadata.ts` | Banco, agência, conta e titular no cabeçalho. Não usa CNPJ de contraparte de Pix como titular. |
| `src/services/banking/statement-documents.ts` | DOC/Documento/Docto/Dcto e Lote nas colunas identificadas do PDF; referências explicitamente rotuladas na leitura genérica/cartões. |
| `src/services/banking/ofx-writer.ts` | Validação, valores em centavos inteiros, escape XML e OFX 2.1.1 em BRL. |
| `src/services/banking/db-manager.ts` | IndexedDB local do módulo bancário. Não abre a base fiscal BK. |
| `src/services/banking/local-files.ts` | File System Access API e alternativa de download. |
| `src/services/banking/types.ts` | Contratos internos de conta, revisão, movimentações e progresso. |

A integração já está feita no React existente. Para reutilizar a tela, importe o componente e renderize `<BankPdfConverter />` dentro da área autorizada da aplicação. Os serviços podem ser chamados por outra interface TypeScript, mantendo os mesmos eventos explícitos de seleção e salvamento. O Vite transforma os imports de worker e assets; os arquivos TypeScript não devem ser incluídos diretamente por `<script>` em HTML sem compilação.

Dependências diretas adicionadas: `@huggingface/transformers` **3.8.1** e `pdfjs-dist` **5.4.624**, fixadas no `package-lock.json`. A instalação local usou `--ignore-scripts`. O projeto mantém npm e seu fluxo existente de build. O worker utiliza formato ES no Vite, com os arquivos JS/WASM da mesma versão do ONNX Runtime que acompanha Transformers.js; não busca um runtime de outra versão em CDN.

O pacote Transformers.js também declara uma dependência transitiva de ONNX Runtime para Node. O workflow do GitHub usa `ONNXRUNTIME_NODE_INSTALL_CUDA=skip` somente na etapa `npm ci`: a compilação estática não precisa baixar binários CUDA de servidor. O processamento publicado continua usando WASM no navegador. Essa opção evita a tentativa de baixar um artefato CUDA que retornou 404 no primeiro teste de publicação.

## Persistência, rede e memória

- O IndexedDB `portal-fiscal-bank-ai`, versão 1, tem o object store `local`, com indicador de preparação e último rascunho bancário. O PDF bruto não é persistido. As bases, cadastros e documentos fiscais existentes permanecem com seus serviços anteriores.
- O Cache API `portal-fiscal-ocr-v1` guarda pesos, configurações do modelo e runtime WASM. O modelo é `Xenova/trocr-small-printed`, revisão `56c1626ea0b4aab378f3228235be2e824d4256bd`, em quantização q8 e execução WASM com uma thread. A execução não requer WebGPU nem cabeçalhos de isolamento entre origens.
- Há conexões para baixar recursos públicos do modelo na primeira preparação; nenhum texto, PDF, imagem de página, conta ou lançamento é enviado nessas requisições. O processamento dos documentos é local.
- O indicador no IndexedDB não é usado como prova de cache íntegro: a biblioteca verifica os recursos em cache e busca o que estiver ausente. Se faltar internet, espaço ou houver falha de execução, a tela oferece nova tentativa. Reentrar na rota ainda exige carregar e inicializar o modelo em memória; não se promete inicialização em milissegundos.
- O navegador pode remover cache e IndexedDB conforme suas políticas. Uma página recarregada não é garantidamente utilizável offline: não foi adicionado service worker para guardar toda a aplicação.
- A preparação ocorre ao entrar no conversor, preservando a memória dos demais módulos. O modelo fica carregado enquanto essa tela está aberta; canvases e páginas são liberados durante a leitura, e o worker é encerrado ao sair ou cancelar.
- IndexedDB permanece na localização interna gerenciada pelo navegador. `showDirectoryPicker` escolhe o destino da cópia JSON; não muda a pasta física do IndexedDB. `showSaveFilePicker` escolhe o arquivo OFX.

## Limites e conferência

O leitor aceita até 50 MB e 100 páginas por arquivo. PDFs protegidos por senha recebem uma mensagem orientando a fornecer uma cópia autorizada sem senha. Imagens inclinadas, texto manuscrito, colunas e tabelas complexas podem não ser reconhecidos corretamente.

Há leitores para tabelas com colunas financeiras e para cartões com datas por extenso, além do leitor genérico. São aceitos `C`, `D`, `+`, `-`, `(-)`, `(+)`, sinal após o valor e `-R$` separado da quantia. A classificação não usa palavras como “crédito” no histórico para inverter uma parcela de empréstimo que está na coluna débito. Datas repetidas só no início de um grupo e históricos em linhas vizinhas são associados pelas posições do PDF. Fontes que fragmentam palavras em vários trechos são reunidas antes de identificar o cabeçalho.

Saldos não são lançamentos. O leitor compara a evolução dos saldos em centavos inteiros, reconhecendo listagens da mais recente para a mais antiga sem inverter sinais. Para valores sem sinal em uma tabela Valor/Saldo, uma entrada só é elegível para confirmação em lote quando sua variação foi verificada. A primeira movimentação sem saldo anterior permanece pendente quando não há evidência independente de seu sinal. Uma divergência não é “corrigida” mudando sinais para forçar o fechamento. OCR nunca recebe confirmação automática apenas porque seus números parecem fechar.

O período no cabeçalho auxilia a leitura das datas, mas não é um filtro silencioso. Se o PDF também contém uma seção de **Últimos lançamentos** efetivamente registrados, ela permanece na prévia. Uma seção identificada como futura/agendada não é exportada como movimentação efetivada. O leitor genérico e layouts desconhecidos continuam exigindo revisão; não há homologação universal de bancos.

Banco pode ser identificado pelo cabeçalho, sugerido pelo nome do arquivo ou pelo layout reconhecido, sempre com a origem indicada na tela. O CNPJ é considerado apenas no cabeçalho do titular e precisa ter dígitos verificadores válidos. Campos faltantes, inclusive CNPJ em imagem que o OCR não conseguiu validar, são completados pelo usuário ou pelo cadastro da empresa. A escolha da empresa não faz consulta externa nem altera o cadastro compartilhado. A identificação do titular fica no rascunho local; não são adicionadas tags não padronizadas ao OFX.

No teste real, o OCR leu `2026` como `2016` em uma linha sintética. Mesmo texto plausível pode estar errado. Nenhum OFX é salvo com linhas pendentes/inválidas, titular ausente ou divergência de conciliação ainda indicada. Após editar datas/valores ou remover linhas, a conciliação original deixa de validar a prévia alterada e as linhas editadas precisam ser conferidas. Não é inventado saldo zero. Os FITIDs são hashes locais determinísticos, com ordinal para linhas idênticas; não são identificadores oficiais fornecidos pelo banco.

O arquivo usa OFX XML 2.1.1 com saldo contábil real informado. A importação em um programa contábil específico precisa de teste com esse programa; alguns aceitam somente outras versões de OFX. Não foi afirmada homologação com um banco ou software externo.

## DOC e lote do lançamento

A prévia tem a coluna editável **DOC / Documento**, entre Histórico e Valor. Aceita cabeçalhos DOC, Documento, Docto e Dcto. Se o PDF tem colunas separadas Lote e Documento, ambas são preservadas em campos distintos; a coluna Lote aparece nesses casos. Um único cabeçalho Lote/Documento preserva a referência combinada no DOC, sem adivinhar sua divisão. Identificadores permanecem como texto, incluindo zeros iniciais. Campos ausentes ficam vazios, com indicação visual “Não informado”, e não bloqueiam o OFX. Não se inventa DOC a partir do lote, data, conta ou CPF/CNPJ no histórico.

Documento e lote permanecem no rascunho local e na cópia JSON. Editá-los retira a confirmação da linha. No OFX, o DOC informado usa a referência opcional `REFNUM` quando tem até 32 caracteres; identificadores maiores permanecem completos no `MEMO`, sem truncamento. Lote é preservado no `MEMO` como `Lote: ...`, sem ser confundido com número do documento. DOC vazio não gera referência vazia. O cálculo dos FITIDs existentes foi preservado para evitar que adicionar o DOC mude os identificadores de exportações anteriores. [Campo REFNUM na especificação OFX](https://www.financialdataexchange.org/common/Uploaded%20files/OFX%20files/OFX%202.2.pdf#page=225).

Rascunhos criados antes dessa funcionalidade continuam compatíveis, com DOC vazio. Para capturar os documentos do PDF original, selecione esse PDF novamente e confirme a substituição da prévia, salvando antes eventuais edições que queira preservar.

Nos mesmos quatro PDFs locais, o teste identificou respectivamente 7, 0, 45 e 262 documentos: 314 referências e 240 movimentos sem DOC. Foram mantidos 34 lotes separados no terceiro PDF. Os 554 movimentos, os sinais e os resultados de conciliação não mudaram. As referências geradas no OFX foram verificadas em memória; nenhum arquivo bancário foi enviado ou gravado nesse teste. Os testes com dados fictícios cobrem aliases, zeros iniciais, documento ausente, lote sem documento, referência combinada, rascunho, edição e exportação opcional.

## Verificações

- `node --experimental-strip-types --test scripts/bank-conversion.test.mjs`: parser, datas, valores, sinais, revisão obrigatória, OFX e segmentação com dados sintéticos. Requer Node com suporte a strip de TypeScript, como o Node 24 usado localmente.
- `node --experimental-strip-types --test scripts/bank-statement-analysis.test.mjs`: colunas, sinais com R$, parênteses, datas em grupo, ordem inversa, conciliação, OCR sem confirmação automática e identificação restrita ao cabeçalho, com exemplos inventados.
- `node scripts/bank-pdf-ui.check.mjs`: Chrome/Playwright, PDF.js real com PDF sintético, revisão, XML, IndexedDB em perfil isolado, cancelamento de arquivo, erro/retry e largura móvel. Somente o OCR é simulado nesse teste.
- `node scripts/banking-storage.check.mjs`: regressão dos controles antigos de armazenamento, configuração CFOP e navegação bancária, com o conversor isolado.
- `node scripts/bank-ocr.smoke.mjs`: OCR real em WASM, cache e PDF renderizado/segmentado. Baixa apenas recursos públicos do modelo, usando perfil de teste separado e nenhum documento de cliente. Com `TEST_OCR_BUILD=1`, exercita o worker compilado de `dist/assets`; execute o build antes.
- `node scripts/bank-local-samples.check.mjs`: teste opcional dos PDFs de uma pasta explicitamente indicada por `TEST_BANK_PDF_DIRECTORY`. Requisições externas são bloqueadas. Imprime somente contagens e indicadores, sem nomes, contas, CNPJs, históricos ou valores. Gera OFX apenas em memória, sem gravar arquivos. `TEST_BANK_EXPECT_SUPPORTED=1` exige identificação sem sinais pendentes/divergências nos exemplos testados. `TEST_BANK_OCR_PROFILE` permite testar o cabeçalho com OCR real em perfil de teste que já tenha o modelo em cache.

Em 02/12/2026, os quatro PDFs fornecidos para teste produziram respectivamente **7, 34, 45 e 468** movimentações: **554** no total. As **502** verificações de saldos não apresentaram divergência. Três documentos tiveram conciliação completa; o de 468 movimentos teve 467 vínculos de saldo conferidos e conciliação parcial por ausência de saldo inicial declarado. Na interface, 86 movimentos foram conferidos automaticamente; no último arquivo houve confirmação em lote dos 467 elegíveis e uma confirmação individual. A tela pediu identificação onde os dados não estavam disponíveis. A exportação em memória preservou sinais e todas as linhas, mesmo exibindo só 50 por página. Não houve gravação de OFX de cliente nem alteração dos PDFs originais. Isso valida esses exemplos, não qualquer extrato futuro ou programa contábil externo.

O teste de interface também aceita `TEST_BANK_PDF_DIRECTORY` para exercitar esses PDFs no componente real, incluindo preenchimento dos dados ausentes com identificadores fictícios de teste, confirmação em lote/individual, paginação e geração em memória. O worker de OCR é simulado nesse teste de interface; o teste local separado exercitou OCR real do cabeçalho com cache.

Os testes de navegador usam `TEST_BROWSER_PACKAGES` para localizar uma instalação de Playwright e `TEST_BROWSER_EXECUTABLE` para o Chrome. Os dois testes novos usam o Vite local em `127.0.0.1:4179`, iniciado por `npm run dev -- --host 127.0.0.1 --port 4179 --strictPort`. `TEST_OCR_PROFILE` pode apontar para um perfil exclusivo de teste para medir o reaproveitamento do cache; nunca use um perfil pessoal. Os screenshots de interface são gravados no diretório temporário do sistema.

Referências: [modelo TrOCR](https://huggingface.co/Xenova/trocr-small-printed), [limitação a linhas impressas](https://huggingface.co/microsoft/trocr-small-printed), [configuração Transformers.js](https://huggingface.co/docs/transformers.js/v3.8.1/api/env), [exemplos PDF.js](https://mozilla.github.io/pdf.js/examples/), [especificação OFX](https://www.financialdataexchange.org/common/Uploaded%20files/OFX%20files/OFX%202.2.pdf).
