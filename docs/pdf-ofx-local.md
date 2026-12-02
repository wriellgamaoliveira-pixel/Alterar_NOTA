# PDF para OFX no navegador

A rota `#/movimentacoes-bancarias/pdf-ofx` agora carrega o conversor sob demanda. A aplicação continua estática no GitHub Pages, com React/TypeScript e Vite. Não há backend nem upload de extratos.

## Uso

1. Entre em **Movimentações bancárias → PDF para OFX**. A preparação começa automaticamente nessa tela; não é necessário visitar o Hugging Face, criar conta ou baixar arquivos manualmente.
2. Aguarde a mensagem de ferramentas prontas. Na primeira vez, o navegador busca aproximadamente 64 MB de pesos quantizados e 22 MB de runtime WASM, além dos pequenos arquivos auxiliares. O volume transferido depende da compressão e do cache existente.
3. Informe o ano de referência e selecione o PDF local. Texto digital é extraído diretamente; páginas sem texto suficiente são renderizadas e passam pelo OCR. A opção **Forçar OCR** permite usar esse caminho também em PDFs que já têm texto.
4. Confira o texto extraído, as linhas não convertidas e cada lançamento. Informe banco, agência quando aplicável, conta, tipo, saldo final real e data desse saldo. Corrija datas, descrições, valores e sinais. Marque cada linha como conferida.
5. Clique em **Salvar OFX conferido**. No Chrome/Edge compatível, o seletor nativo permite escolher nome e destino. Cancelar não inicia um download alternativo. Em navegadores sem essa API, o download padrão determina o destino.

**Salvar rascunho local** grava somente mediante clique, incluindo o texto extraído e as linhas não convertidas para apoiar a conferência posterior. **Carregar rascunho local** reabre a última revisão desse navegador e exige conferir as linhas novamente. **Salvar cópia em pasta** escreve `rascunho-bancario.json`, pedindo confirmação antes de substituir uma cópia existente. Esse botão exporta a cópia; não implementa importação de JSON.

## Organização e integração

| Arquivo | Responsabilidade |
| --- | --- |
| `src/pages/BankMovements.tsx` | Mantém os menus existentes e usa `React.lazy`/`Suspense` para carregar o conversor apenas na rota PDF. |
| `src/components/banking/BankPdfConverter.tsx` | Preparação automática ao montar, seleção, progresso, cancelamento, prévia, revisão e salvamento. Ao desmontar, encerra o worker e libera o modelo. |
| `src/components/banking/TransactionReview.tsx` | Conta e edição das linhas. Uma edição retira a confirmação da linha. |
| `src/services/banking/ia-setup.ts` | Cliente do worker, mensagens, timeout de inatividade, preparação do IndexedDB e tratamento de falhas. |
| `src/services/banking/ocr.worker.ts` | Transformers.js em Web Worker com WASM, modelo com revisão fixa e Cache API. Imagens e inferência permanecem locais. |
| `src/services/banking/pdf-reader.ts` | PDF.js, extração de texto, renderização por página, segmentação e OCR sequencial. |
| `src/services/banking/line-segmentation.ts` | Projeção horizontal e divisão de linhas longas, necessárias porque TrOCR reconhece linhas. |
| `src/services/banking/statement-parser.ts` | Datas e valores brasileiros, sinais explícitos e alertas. Mantém linhas não reconhecidas para consulta. |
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

Este é um ponto de partida genérico para extratos, não um parser homologado para todos os bancos. Datas devem iniciar a linha; sinais explícitos `C`, `D`, `+` e `-` ajudam a identificar crédito/débito. A ausência ou conflito de sinais exige correção. Mais de um valor, datas inválidas e ano diferente do informado geram observações. Linhas sem reconhecimento e saldos não viram lançamentos automaticamente. Descrições quebradas em várias linhas exigem ajuste na prévia.

No teste real, o OCR leu `2026` como `2016` em uma linha sintética. Mesmo texto plausível pode estar errado. Por isso cada lançamento deve ser comparado ao PDF, e nenhum OFX é salvo sem confirmação de todas as linhas válidas e do saldo final real. Não é inventado saldo zero. Os FITIDs são hashes locais determinísticos, com ordinal para linhas idênticas; não são identificadores oficiais fornecidos pelo banco.

O arquivo usa OFX XML 2.1.1 com saldo contábil real informado. A importação em um programa contábil específico precisa de teste com esse programa; alguns aceitam somente outras versões de OFX. Não foi afirmada homologação com um banco ou software externo.

## Verificações

- `node --experimental-strip-types --test scripts/bank-conversion.test.mjs`: parser, datas, valores, sinais, revisão obrigatória, OFX e segmentação com dados sintéticos. Requer Node com suporte a strip de TypeScript, como o Node 24 usado localmente.
- `node scripts/bank-pdf-ui.check.mjs`: Chrome/Playwright, PDF.js real com PDF sintético, revisão, XML, IndexedDB em perfil isolado, cancelamento de arquivo, erro/retry e largura móvel. Somente o OCR é simulado nesse teste.
- `node scripts/banking-storage.check.mjs`: regressão dos controles antigos de armazenamento, configuração CFOP e navegação bancária, com o conversor isolado.
- `node scripts/bank-ocr.smoke.mjs`: OCR real em WASM, cache e PDF renderizado/segmentado. Baixa apenas recursos públicos do modelo, usando perfil de teste separado e nenhum documento de cliente. Com `TEST_OCR_BUILD=1`, exercita o worker compilado de `dist/assets`; execute o build antes.

Os testes de navegador usam `TEST_BROWSER_PACKAGES` para localizar uma instalação de Playwright e `TEST_BROWSER_EXECUTABLE` para o Chrome. Os dois testes novos usam o Vite local em `127.0.0.1:4179`, iniciado por `npm run dev -- --host 127.0.0.1 --port 4179 --strictPort`. `TEST_OCR_PROFILE` pode apontar para um perfil exclusivo de teste para medir o reaproveitamento do cache; nunca use um perfil pessoal. Os screenshots de interface são gravados no diretório temporário do sistema.

Referências: [modelo TrOCR](https://huggingface.co/Xenova/trocr-small-printed), [limitação a linhas impressas](https://huggingface.co/microsoft/trocr-small-printed), [configuração Transformers.js](https://huggingface.co/docs/transformers.js/v3.8.1/api/env), [exemplos PDF.js](https://mozilla.github.io/pdf.js/examples/), [especificação OFX](https://www.financialdataexchange.org/common/Uploaded%20files/OFX%20files/OFX%202.2.pdf).
