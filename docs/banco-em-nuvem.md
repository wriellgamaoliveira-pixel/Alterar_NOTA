# Banco em nuvem — implementação e autorização de produção

Escopo desta versão: frontend com a opção Banco em nuvem e API separada preparada e testada localmente com dados fictícios e Neon simulado. A publicação do frontend foi autorizada para o Static Site `alterar-nota`, ligado à `main`. Publicar o frontend não ativa a API: sem `VITE_CLOUD_API_URL`, a tela informa que a nuvem ainda não está configurada e mantém o modo local. Nenhum recurso Neon real foi criado, nenhum banco real foi consultado/migrado e nenhum dado de cliente foi transferido nesta entrega.

## Fluxo implementado

Em **Configuração → Banco e armazenamento**, o cartão Banco em nuvem apresenta modo local (padrão), identificação na conta de nuvem, consulta da solicitação e formulário da contratante. A nuvem começa desabilitada quando `VITE_CLOUD_API_URL` não foi configurada. A seleção local é o padrão a cada abertura, e não impede consultar uma solicitação.

O cliente informa a empresa e o CNPJ numérico. A API valida os dados e mantém uma solicitação por identidade autenticada e uma por CNPJ. Pedidos repetidos da mesma conta/empresa retornam a mesma solicitação. Outra identidade não ganha acesso por simplesmente informar o mesmo CNPJ. Nesta versão, a conta solicitante é a identidade autorizada da contratante; convites de funcionários, transferência de titularidade e várias empresas por conta não estão implementados. O responsável deve validar identidade e vínculo com a empresa ao conferir a contratação.

Estados reais no servidor:

| Estado | Exibição | Próximo passo |
| --- | --- | --- |
| `pending` | Aguardando aprovação | Responsável confere pagamento e contratante. |
| `creating` | Em criação | Trabalho persistente executado pela API. |
| `available` | Disponível | Cliente pode abrir sincronização manual. |
| `rejected` | Recusada | Motivo, administrador e data registrados. |
| `error` | Com erro | Administrador reconcilia e retoma a criação. |

O cliente atualiza o estado explicitamente ou a cada 30 segundos enquanto a sessão/tela está aberta. Falhas de consulta não simulam disponibilidade. O uso local continua funcionando em todos os estados.

O painel `#/admin/nuvem` exige sessão de nuvem; somente sujeitos administrativos configurados no servidor consultam dados administrativos ou decidem solicitações. O link aparece na configuração após a sessão administrativa ser consultada. A página pode apresentar o botão de login, mas dados e ações só vêm da API após a autorização. A licença atual do Portal também continua necessária para montar o sistema e para acessar os endpoints de negócio.

O administrador marca **Conferi e confirmo o pagamento desta empresa** e usa **Aprovar e criar banco**. A decisão registra pagamento, sujeito autenticado, data e resultado. O frontend não tem autoridade de aprovação: a API recusa cliente comum e payloads que tentam modificar os campos protegidos. Recusa exige motivo. Nenhuma integração de cobrança ou confirmação automática de pagamento foi adicionada.

## Provisionamento e consistência

O servidor grava metadados de controle no PostgreSQL operacional de controle (`portal_control`), separado das bases das contratantes. Contém pedidos, fila/leases, auditoria e sessões; os documentos BK não são armazenados nesse banco de controle. A organização pode usar um projeto Neon operacional separado para essa finalidade, a aprovar antes de criá-lo.

A tabela de controle tem uma linha JSONB versionada por migração. Transações curtas com `FOR UPDATE` serializam as decisões, unicidade de empresa/identidade, aquisição de trabalho e checkpoints. Essa estratégia é conservadora para o primeiro volume de contratações; não é uma arquitetura dimensionada para milhares de decisões por segundo. A auditoria é append-only na aplicação, sem endpoint de remoção; o papel operacional de controle deve ter somente SELECT/UPDATE nesse registro. Não se afirma imutabilidade contra o dono do PostgreSQL.

A API executa o worker assíncrono a cada cinco segundos. Leases de 15 minutos e checkpoints persistentes permitem recuperar reinícios e impedir dois workers de executar o mesmo pedido. O nome do projeto é derivado do UUID da solicitação, sem CNPJ/nome do cliente. A API oficial Neon é fixa em `https://console.neon.tech/api/v2`, e a organização é sempre explicitada.

Antes de qualquer POST de criação, o servidor percorre todas as páginas de projetos da organização e reconcilia pelo nome exclusivo esperado. Listagem incompleta, nome duplicado ou divergência do ID salvo bloqueiam a operação. A intenção de criar é gravada **antes** do POST. Se a resposta se perder, a retomada busca o projeto já criado. Se o resultado continua incerto e nenhum projeto for encontrado, o estado é `NEON_CREATE_UNCERTAIN`: não se repete o POST. É necessária investigação administrativa no Neon; não há botão de “forçar outra criação”. Não são removidos projetos para tentar corrigir uma falha.

Após localizar/criar o projeto, o worker aguarda operações Neon, obtém a conexão de proprietário somente no servidor, aplica a migração da base dedicada e cria `bk_runtime`. O papel de aplicação não é proprietário, não cria bases/papéis, não contorna RLS e tem apenas os privilégios de conexão/uso/SELECT/INSERT/UPDATE necessários nas tabelas BK. Não possui DELETE, TRUNCATE nem privilégios nas migrações. Participações em outros papéis são removidas durante a preparação. As credenciais são geradas no servidor e guardadas no controle cifradas com AES-256-GCM, vinculadas ao ID da contratante. A chave de cifragem permanece no segredo do servidor e precisa de backup privado; sua perda impede decifrar as conexões.

Cada projeto/base tem um registro de identidade da contratante. Todo acesso exige proprietário da solicitação autenticado, status disponível e pagamento confirmado; a conexão vem do registro aprovado, nunca do cliente. A identidade dentro do PostgreSQL é conferida antes da consulta. Assim, a chave da API Neon, conexões e senhas não chegam ao JavaScript público. Os erros/logs próprios da API contêm códigos controlados, sem mensagens do PostgreSQL/Neon, payloads ou cabeçalhos. Não habilitar logs de corpo, cabeçalhos, SQL com parâmetros ou respostas de conexão na infraestrutura; redigir códigos OIDC em logs do proxy/provedor.

## Escopo autorizado do BK

O contrato compartilhado `bk-structured-v1` utiliza lista explícita de campos: identificação NF-e modelo 55, emissão/operação, emitente/destinatário e identificação fiscal, cidade/UF/IE, produtos básicos, CFOP, quantidades/pesos, valores e totais tributários de cabeçalho, referências, autorização/eventos fiscais, parcelas e identificação de embarque quando existente.

Não envia XML/PDF bruto, nomes/caminhos de arquivos originais, permissões de pasta, cadastros de empresas/unidades, configurações CFOP, endereços completos, informações adicionais livres nem o objeto tributário bruto dos itens (`products.fiscal`). Identificadores locais de unidade são retirados do envio. Ao importar na cópia local, a unidade é reconhecida pelo CNPJ no cadastro já existente, sem criar cadastros. CFOP segue a configuração local. Relatórios ou DANFE que dependem dos detalhes excluídos continuam exigindo os XMLs originais. Não se promete réplica integral do BK ou dos demais módulos; movimentações bancárias não participam.

Operações são manuais. Não há troca automática do repositório local por chamadas remotas em cada tela, nem sincronização automática de inclusões, edições e exclusões. O cartão explica isso. O usuário escolhe as notas e autoriza o envio para gerar a prévia; antes dessa autorização nenhum documento local é enviado. A prévia pode ler a base remota, mas não grava nela. A interface é paginada, e todas as notas selecionadas são consideradas; mais de 2.000 notas ou corpo acima de 8 MB exigem dividir o lote, sem truncamento silencioso.

Depois da prévia, uma segunda confirmação grava notas novas e eventos compatíveis. A conciliação usa chave de 44 dígitos ou identidade complementar calculada a partir de modelo/número/série/documento emitente/emissão. Conflitos de cabeçalho/identidade/evento não são sobrescritos; aparecem na prévia e preservam o destino. Nesta versão a resolução é **manter o destino e revisar fora da sincronização**, sem substituição remota de cabeçalhos ou exclusão. Há controle de revisão e assinatura da prévia, ligada ao usuário, empresa, payload e prazo de dez minutos. Alterar o lote, reutilizar a prévia em outra empresa ou tentar confirmar após mudança concorrente é rejeitado. Uma confirmação repetida precisa de nova prévia, que detecta os dados já registrados.

O caminho nuvem → local também mostra prévia e pede confirmação. Não substitui a coleção inteira, cadastros ou configuração, preserva campos locais e XMLs existentes, e aceita somente notas novas/histórico compatível. Se a base local mudou desde a consulta, a importação é bloqueada e precisa ser refeita. A gravação IndexedDB é aguardada antes de trocar a coleção em memória. Backups antigos, versão do IndexedDB e comandos de pasta preexistentes permanecem iguais.

## Autenticação

Não foi inventada senha universal nem usado o nome da licença como conta de administrador. Login usa OpenID Connect Authorization Code + PKCE, estado de uso único, nonce e validação criptográfica de ID token (emissor, audiência, expiração, RS256/ES256). O servidor mantém sessão opaca com cookie HttpOnly, Secure em produção, `SameSite=Lax`, sem token de identidade em armazenamento do browser. Sessão dura no máximo oito horas e é limitada à expiração do ID token; renovar requer novo login. Logout invalida a sessão no servidor.

`CLOUD_ADMIN_SUBJECTS` define os sujeitos administrativos do emissor configurado; um cliente não pode promover a si mesmo com uma role no payload. Recomenda-se exigir MFA para essas contas no provedor, antes da ativação real.

As mutações exigem origem exata e token CSRF vinculado à sessão. Cada endpoint de negócio verifica novamente a licença assinada que já existe no Portal, usando a mesma chave pública e o relógio do servidor. A chave privada de emissão da licença não é acessada, copiada nem exigida pela API. Licença e autenticação são controles separados.

**Cookies exigem implantação no mesmo site:** usar domínios HTTPS irmãos sob domínio próprio aprovado, como frontend e API em subdomínios do mesmo domínio registrável. Os nomes reais serão definidos pelo responsável; não foram configurados domínios. Não se depende de cookies de terceiros entre GitHub Pages e `onrender.com`, nem entre subdomínios independentes de um sufixo público. Para desenvolvimento local, ambas as origens devem usar `127.0.0.1`. O modo HTTP local requer `CLOUD_LOCAL_HTTP=true` e não é permitido com `NODE_ENV=production`.

## Configuração de produção proposta — aguarda autorização

| Componente | Configuração a aplicar somente após aprovação |
| --- | --- |
| Frontend | Render **Static Site**, mesmo repositório, raiz `Alterar_NOTA` se for essa a raiz conectada; revisar a raiz real antes de executar. |
| Build frontend | `npm ci --ignore-scripts && npm run build`; saída `dist`; Node 22 LTS (ou Node compatível >=20.19). |
| Caminhos frontend | `PORTAL_BASE_PATH=/` no build Render. Sem esse valor, o caminho histórico `/Alterar_NOTA/` é preservado para a distribuição atual. HashRouter continua sendo usado. |
| API | Render **Web Service Node** separado, sem publicar arquivos da API como Static Site. Build `npm ci --ignore-scripts`; start `npm run cloud:start`. |
| Endereço da API | Processo escuta `0.0.0.0:$PORT` em produção. Health check `/healthz` retorna prontidão HTTP; schema de controle é verificado antes de abrir a porta. Não afirma verificar conectividade de todos os tenants no health check. |
| Disponibilidade | Serviço que permaneça ativo para processar a fila. Plano/custo e região Render a aprovar; não foram contratados. |
| Controle operacional | Um PostgreSQL Neon operacional separado para pedidos/sessões/fila/auditoria, ou banco operacional existente explicitamente aprovado. Nunca apontar para uma base de cliente. |
| Contratantes | Um projeto Neon por empresa aprovada, na organização `NEON_ORG_ID`, região `NEON_REGION_ID`, Postgres 17, base `bk`, role de proprietário `bk_owner` somente para preparar esquema, role `bk_runtime` para dados. |
| Login | Provedor OIDC escolhido pelo responsável; registrar callback **na API** `/auth/callback`; informar sujeitos administrativos válidos. Nenhum provedor foi contratado/configurado. |
| Domínios/CORS | Frontend e API HTTPS no mesmo site, origem exata do frontend no servidor, sem `*` com cookies. |
| Auto-deploy | O Static Site `alterar-nota` acompanha a `main`; o workflow preexistente também publica no GitHub Pages em push para `main`. A publicação do frontend foi autorizada. A API de homologação deve ter implantação controlada e só ser conectada ao frontend depois da configuração e validação dos serviços reais. |
| Backup/retensão | Definir backup operacional do controle, chave de cifragem e projetos Neon; manter XML/PDF e backups locais. Retenção de auditoria e responsabilidade de recuperação precisam de aprovação operacional. |

### Segredos e configuração (somente nomes, sem valores)

No servidor/API:

- `NEON_API_KEY` — chave administrativa da organização, nunca no frontend.
- `CLOUD_ENCRYPTION_KEY` — chave aleatória de 32 bytes em Base64 para cifrar credenciais/checkpoints.
- `CLOUD_CONTROL_DATABASE_URL` — conexão do papel operacional de controle, somente acesso ao schema necessário.
- `CLOUD_OIDC_CLIENT_SECRET` — segredo da aplicação OIDC confidencial.

Configuração do servidor (não precisa ser segredo, mas fica exclusivamente no ambiente da API): `NEON_ORG_ID`, `NEON_REGION_ID`, `CLOUD_FRONTEND_URL` (URL final com caminho base e barra final, sem hash/query), `CLOUD_API_ORIGIN` (somente origem da API), `CLOUD_OIDC_ISSUER` (valor exato do issuer), `CLOUD_OIDC_CLIENT_ID`, `CLOUD_ADMIN_SUBJECTS` (sub exatos, separados por vírgula), `NODE_ENV=production`, `PORT` fornecido pelo Render.

Frontend: somente `VITE_CLOUD_API_URL` (origem pública HTTPS da API, sem senha) e `PORTAL_BASE_PATH` (caminho público do site, quando necessário). Não há `VITE_NEON_*`, conexão PostgreSQL nem chave administrativa no build. A chave pública já publicada para a licença continua pública.

Somente na execução autorizada da migração de controle: `CLOUD_CONTROL_MIGRATION_URL` (conexão privilegiada específica do controle) e `CLOUD_ALLOW_MIGRATIONS=explicit-approval`. Esse segredo de migração não deve permanecer no serviço em execução. Com a autorização e os segredos seguros disponíveis, o comando é `npm run cloud:migrate-control`. Ele não roda em `build`, `test` ou startup e **não foi executado** nesta entrega. A migração não apaga/recria tabelas. Depois dela, criar papel operacional de controle sem privilégios de proprietário, concedendo somente USAGE no schema e SELECT/UPDATE em `portal_control.state`; fornecer sua conexão como `CLOUD_CONTROL_DATABASE_URL`.

As migrações de tenant só são chamadas pelo worker para a base dedicada após aprovação do pedido. O papel proprietário não é usado nos endpoints de documentos. Não registrar strings de conexão, senhas ou respostas do Neon em tickets, chat, Git ou logs.

## Verificações locais executáveis

Comandos sem credenciais e sem banco real:

```text
npm run cloud:test
node --experimental-strip-types --test scripts/cloud-local-merge.test.mjs
npx eslint src/components/cloud src/services/cloud src/pages/CloudAdmin.tsx src/pages/LocalStorageSettings.tsx src/context/BKContext.tsx
npm run build
```

O conjunto da API usa armazenamento de controle/tenants em memória, HTTP apenas em loopback, fake de Neon e emissor/JWKS OIDC simulado com chaves efêmeras. Abrange pedido repetido, alteração forjada de pagamento, aprovação concorrente, recusa, negação de administração, usuário sem autenticação/licença, CSRF, origem indevida, isolamento entre empresas, preview/tampering/expiração/concorrência, duplicação de notas, conflito fiscal/evento, timeout com projeto criado, resultado incerto sem projeto encontrado, falha parcial de migração, retomada de lease, paginação incompleta e espera de operações Neon. Não se usa chave administrativa real, provedor OIDC real nem conexão PostgreSQL.

Os testes de merge local mantêm XML, dados adicionais e identidades existentes, preservam cabeçalhos em conflito e tratam duplicação/IDs locais. `scripts/cloud-ui.check.mjs` testa as telas reais e `BKProvider`, com IndexedDB de perfil isolado, notas fictícias, API local e Neon simulado: pedido → pagamento administrativo → liberação → prévia → confirmação → importação local; preserva o XML local, rejeita prévia local obsoleta, permite retornar ao modo local e nega o painel a cliente comum. Playwright usa `TEST_BROWSER_PACKAGES` e `TEST_BROWSER_EXECUTABLE`. O teste compila os componentes em memória com esbuild e usa somente o CSS do build `dist`; execute `npm run build` antes. A página de teste é interceptada em `127.0.0.1:4179`, sem depender de servidor Vite/HMR. Permissão `local-network-access` é concedida somente ao contexto isolado do teste no Chrome para alcançar a API em loopback; isso não altera o navegador pessoal nem a segurança da aplicação publicada.

**Limites de validação:** as migrações e os GRANTs estão preparados, mas não foram executados contra PostgreSQL real. O adaptador usa SQL parametrizado e TLS verificado; o teste final em staging, incluindo permissões reais do Neon, cabeçalhos/cookies com domínios finais, SSO e recuperação de falha real, depende da autorização para criar recursos. Não afirmar homologação de produção com base somente em mocks. As consultas de preview/transferência da primeira versão materializam os documentos estruturados da contratante em memória; grandes bases precisam de medição e, se necessário, consultas incrementais. Isso não afeta a operação local preexistente.

Resultado da rodada: 21 testes da API e 4 de merge/compatibilidade local passaram; os 35 testes anteriores de licença, empresas e conversão de extratos também passaram. O teste de interface de nuvem, a regressão dos controles antigos de armazenamento e a interface PDF/OFX passaram. Typecheck, lint dos arquivos TypeScript alterados e build foram aprovados. O build foi verificado tanto com o caminho histórico quanto com `PORTAL_BASE_PATH=/` do Render; a saída pública não contém módulos/nomes de segredos administrativos do servidor. O lint geral continua com os mesmos 14 erros em nove arquivos preexistentes fora desta alteração; esses erros não foram ocultados nem corrigidos fora de escopo. Build continua informando bundles grandes e base Browserslist antiga. Não foram adicionadas supressões de lint.

## Arquivos desta entrega

Modificados: `README.md`, `package.json`, `package-lock.json`, `vite.config.ts`, `src/App.tsx`, `src/context/BKContext.tsx`, `src/pages/LocalStorageSettings.tsx`, `scripts/banking-storage.check.mjs` (mantém sua verificação isolada dos controles antigos).

Criados:

- `shared/cloud-bk.mjs`, `shared/cloud-bk.d.mts` — contrato e conciliação.
- `server/index.mjs`, `server/migrate-control.mjs` — inicialização/worker e migração explícita.
- `server/cloud/{auth,config,control-store,errors,http,license,neon,postgres,provisioner,requests,secrets,transfers}.mjs` — API, persistência e segurança.
- `server/migrations/control/001_control.sql`, `server/migrations/tenant/001_bk.sql` — esquemas novos e versionados, não executados nesta rodada.
- `server/tests/{fixtures,http-auth,neon-adapter,provision,transfers}.mjs` (testes com sufixo `.test.mjs`, fixtures com `.mjs`) — testes isolados.
- `src/services/cloud/{api,localMerge}.ts`, `src/components/cloud/{CloudStorage,CloudTransfers}.tsx`, `src/pages/CloudAdmin.tsx`.
- `scripts/cloud-local-merge.test.mjs`, `scripts/cloud-ui.check.mjs`, este guia.

`docs/rag-leitor-xml.md` é uma base local já não rastreada neste checkout e foi atualizada localmente para refletir a entrega. `AGENTS.md` e `docs/painel-leitor-xml.html`, também já não rastreados, permanecem fora das alterações funcionais. Não foram incorporados por Git. Nenhuma licença, chave privada, `.env`, XML/PDF de cliente ou base preexistente foi alterada.

## Reversão e decisões necessárias

Até publicar: reverter somente o diff desta execução e retirar somente os arquivos novos listados, preservando alterações locais anteriores. Não apagar bases ou backups. Em produção: retirar `VITE_CLOUD_API_URL` ou retornar ao modo local interrompe novas operações de nuvem; rollback de frontend/API não apaga projetos, documentos ou auditoria. Não há migration destrutiva de reversão automática.

Antes de ativar a nuvem e criar seus recursos, definir: organização e região Neon; domínios finais de frontend/API no mesmo site; provedor OIDC e sujeitos administrativos; banco de controle novo ou existente aprovado; plano de serviço/limites de gasto; escopo `bk-structured-v1`; homologação somente com dados fictícios. A organização PortFisc foi identificada no plano gratuito, ainda sem projetos; a publicação do frontend no Static Site `alterar-nota` foi autorizada. Transferência de dados de clientes exige aprovação separada e a confirmação por lote dentro do Portal, mesmo após a infraestrutura estar liberada.

Referências oficiais verificadas: [Neon criar projeto](https://neon.com/docs/reference/api/projects/create-project), [listar/reconciliar projetos](https://neon.com/docs/reference/api/projects/list-projects), [conexão](https://neon.com/docs/reference/api/projects/get-connection-uri), [Render Static Sites](https://render.com/docs/static-sites), [Web Services](https://render.com/docs/web-services), [health checks](https://render.com/docs/health-checks), [deploys](https://render.com/docs/deploys), [OpenID Connect Code Flow](https://openid.net/specs/openid-connect-core-1_0.html#CodeFlowAuth).
