# Lopes — Criação de pedidos SAP

Aplicativo Electron para Windows 10/11 x64, versão 1.1.0. Cada linha do Excel cria um pedido de venda com uma linha de item em Orders. Sem agrupamento por PV.

## Executar e distribuir

Requer Node.js 24+ para desenvolver. O projeto foi analisado com Node.js 24.14.1, Electron 45.5.0 e electron-builder 26.18.0. Main e Preload são CommonJS; o Renderer usa módulos ES. Nenhuma dependência foi acrescentada para criptografia.

```powershell
npm install
npm start
npm test
npm run test:ui
npm run build
npm run build:portable
npm run build:installer
npm run build:all
```

Todos os builds passam por scripts/build-release.cjs. Saídas validadas ficam em dist/secure/zip, dist/secure/portable, dist/secure/nsis ou dist/secure/all. Extraia todo o ZIP e abra Lopes Pedidos SAP.exe. No destino não é necessário instalar Node.js. O portátil e o instalador levam a configuração cifrada nos próprios recursos. Não há certificado de assinatura digital configurado.

## Configuração criptografada

Em desenvolvimento, o arquivo .env original continua sendo lido por dotenv.parse(). Seus nomes, valores e conteúdo não são modificados. O fallback de desenvolvimento para a configuração no userData continua disponível. Em produção, app.isPackaged exige resources/.env.enc e o módulo gerado dentro de resources/app.asar. Não há fallback para .env, .env no userData, arquivos adjacentes ou configuração válida em process.env quando o arquivo cifrado estiver ausente ou inválido.

A criptografia cobre integralmente os bytes do .env, incluindo comentários, nomes e valores. Usa node:crypto, AES-256-GCM, chave aleatória de 32 bytes, IV aleatório de 12 bytes, tag de 16 bytes e ciphertext/IV/tag em Base64. O envelope contém v, alg, iv, tag e data. O identificador de versão e algoritmo é validado e vinculado por AAD. O plaintext somente é interpretado após a autenticação GCM concluir com sucesso.

Cada build gera uma nova chave com randomBytes(). Não há senha fixa, chave padrão, DPAPI nem vínculo com usuário ou computador. A chave é reconstruída a partir de parcelas mascaradas, permutadas e incorporadas em código com identificadores aleatórios no módulo electron/secure-runtime.cjs dentro do ASAR. O .env.enc fica separado, na pasta resources. Não existe arquivo com a chave literal em texto claro. Esse módulo não é um segredo inviolável: **uma chave distribuída junto à aplicação pode ser recuperada por engenharia reversa, independentemente da técnica de ofuscação utilizada**. ASAR e ofuscação são complementos; a criptografia é AES-GCM.

O Main descriptografa em memória, chama dotenv.parse() e entrega a configuração somente aos serviços internos. Não escreve um .env descriptografado. As substituições herdadas de process.env mantêm precedência, guardadas em um snapshot privado. SAP_* e as variáveis da configuração são removidas do ambiente herdável antes de criar a janela, para não chegarem ao Preload/Renderer. A configuração não é publicada em IPC. Erros públicos são tratados e valores de credenciais são suprimidos em erros e retornos diagnósticos. Isso não torna a memória do processo inacessível a ferramentas de depuração ou a um administrador local.

### Etapas do build

1. Valida e lê o .env; o build para se a origem não existir ou estiver vazia.
2. Gera chave e IV; cifra todo o arquivo e valida o round-trip autenticado.
3. Cria .env.enc e o runtime ofuscado numa pasta temporária exclusiva .secure-build/session-*.
4. Gera o modelo Excel e as instruções, sem copiar .env ou .env.example para a distribuição.
5. Executa o electron-builder original via API com ASAR habilitado.
6. Inspeciona os arquivos e o ASAR antes da assinatura, autentica a configuração embarcada e procura credenciais/chave literal em UTF-8/UTF-16, representações JSON e URL.
7. Valida o ZIP e o payload 7z embarcado em portátil/NSIS, sem executar os instaladores, conferindo hashes e exclusões. Rejeita .env não cifrado, chaves, source maps e scripts exclusivos de build.
8. Só conclui após validar os artefatos. Gera SECURITY-VALIDATION.json sem segredos e remove o staging em finally. Em falha, remove a saída nova não validada. O .env original é conferido por hash antes/depois.

No Windows, o NSIS usa o UninstallerReader oficial do SDK para gerar o desinstalador quando o ambiente restringe a execução do helper. O adaptador é limitado à pasta de saída do build, valida o executável gerado e é restaurado ao terminar, inclusive em falhas. O desinstalador continua incluído e os artefatos finais passam pelas mesmas inspeções.

O comando direto electron-builder é bloqueado pelo hook de segurança; use os scripts npm. O build usa somente APIs nativas para criptografia e as ferramentas de empacotamento já instaladas no projeto para inspeção.

### Estrutura criada

| Arquivo                                | Função                                                               |
| -------------------------------------- | -------------------------------------------------------------------- |
| scripts/security/envelope.cjs          | AES-GCM e validação do envelope no build/testes                      |
| scripts/security/runtime-generator.cjs | Recuperação mascarada e código de descriptografia ofuscado por build |
| scripts/security/verify.cjs            | Inspeção de nomes, bytes e payload dos artefatos                     |
| scripts/build-release.cjs              | Orquestração, hooks, geração e limpeza                               |
| scripts/require-secure-build.cjs       | Bloqueia empacotamento direto sem a preparação protegida             |
| electron/config.cjs                    | Seleção desenvolvimento/produção e configuração privada do Main      |
| electron/redact.cjs                    | Supressão de credenciais em mensagens e diagnósticos                 |
| resources/.env.enc                     | Configuração cifrada distribuída                                     |
| app.asar/electron/secure-runtime.cjs   | Runtime de recuperação/descriptografia, gerado apenas no build       |

### Manutenção e limites

Para mudar credenciais, edite o .env de desenvolvimento e refaça o build. Distribua o pacote completo: o ASAR e o .env.enc de builds diferentes não são intercambiáveis. Guarde a origem em um ambiente controlado; não versione .env, .env.enc, staging ou material de chave. O processo não altera os nomes/valores das variáveis nem regras de negócio, endpoints ou layout.

Arquivos antigos de distribuição, gerados antes desta implementação com .env em texto claro, devem ficar fora da área de entrega e não ganham proteção retroativa. As saídas protegidas ficam exclusivamente em dist/secure. Cópias locais antigas foram separadas em artifacts/legacy-distributions para impedir confusão com a nova entrega.

A validação de portabilidade usa processos isolados, arquivos relocados e ausência da origem .env; isso comprova independência de caminho e de identidade local usada para a chave. A confirmação física em outro computador Windows continua sendo uma etapa de homologação. O mecanismo não impede análise de memória, modificação do executável por um atacante ou recuperação da chave por engenharia reversa. Proteção forte de um segredo que o cliente precisa usar offline não pode ser garantida apenas por empacotamento.

```powershell
npm run test:security
npm run test:ui:packaged
node scripts/verify-ui.cjs --packaged --output=dist/secure/all
```

Os testes usam credenciais fictícias e transporte SAP simulado; não criam pedidos reais. O parâmetro de build --env-source=caminho permite gerar um pacote com uma origem fictícia para homologação, sem editar o .env do desenvolvedor.

Referências: [node:crypto](https://nodejs.org/docs/latest-v24.x/api/crypto.html), [hooks electron-builder v26](https://www.electron.build/v26/docs/features/hooks/), [process.resourcesPath](https://www.electronjs.org/docs/latest/api/process#processresourcespath-readonly).

## Operação

1. Teste a conexão no cabeçalho (Login e Logout).
2. Baixe a planilha padrão, mantenha seus 32 cabeçalhos e preencha a primeira aba a partir da linha 2.
3. Anexe e revise os dados. A leitura completa habilita Enviar ao SAP; corrija eventuais linhas inválidas antes de enviar.
4. Confirme quantidade e base de destino. Acompanhe os estados e os retornos por linha.
5. Exporte o resultado antes de substituir o lote.

A tabela tem 41 colunas: status, 32 campos da planilha e oito campos derivados/fixos: UnitPrice, MainUsage, DistributeExpense, TaxId0, TaxId1, TaxId3, TaxId4 e Comments. O status fica fixo à esquerda; o cabeçalho fica fixo ao rolar verticalmente. Existem rolagens horizontal e vertical, filtros, pesquisa e paginação de 100 registros.

Aceita XLSX até 20 MB e 50.000 linhas. Fórmulas não são aceitas. Datas aceitam células de data, DD/MM/AAAA e AAAA-MM-DD. Números aceitam células numéricas ou formato brasileiro como 1.234,56. Códigos devem ser texto para preservar zeros iniciais. CEP opcional exige 8 dígitos sem caracteres especiais; o JSON envia number conforme solicitado, portanto não preserva zero inicial no número. Campos numéricos opcionais vazios são omitidos. Campos de texto opcionais vazios enviam string vazia, exceto Imóvel Externo, que assume N, e Código IBGE, que envia null.

## Consulta e planilha de códigos IBGE

O botão **Baixar códigos IBGE**, ao lado de **Planilha padrão** no cabeçalho, exporta todos os registros de assets/CodIBGE.json para Lopes_Codigos_IBGE.xlsx. O arquivo tem exatamente três colunas: **Estado**, **Nome da cidade** e **Codigo do IBGE**. Estado vem de State (também aceito States); os demais campos vêm de Name e IbgeCode. A exportação usa Lopes Sans, cabeçalho vermelho Lopes (#eb194b), texto branco, filtros e primeira linha congelada. Códigos preenchidos são mantidos como texto.

O catálogo fornecido possui **5.578 registros**, preservados na ordem do arquivo, incluindo repetições e registros de exterior. Seis registros possuem IbgeCode nulo: permanecem com célula vazia no Excel e aparecem como Não informado na consulta. Nenhum código é inventado ou preenchido automaticamente.

Na área principal, clique em **Consultar IBGE** para abrir o pop-up. Filtre por Estado, Nome da cidade ou Código do IBGE; os filtros podem ser combinados. A pesquisa de cidade ignora acentos e maiúsculas/minúsculas; o código aceita fragmentos. A lista exibe 50 registros por página, com Anterior, Próxima, Limpar filtros e aviso quando não houver resultados. Feche pelo botão de fechar, pela tecla Escape ou clicando fora da janela. O foco retorna ao botão de consulta.

A consulta e a exportação usam a lista local fornecida e funcionam sem conexão com o SAP. A consulta permanece independente do lote e não altera dados da planilha anexada. O Main lê o catálogo; os canais específicos do Preload expõem apenas consulta paginada e exportação por diálogo nativo. Para atualizar a lista, substitua assets/CodIBGE.json, reinicie o aplicativo em desenvolvimento e gere uma nova distribuição para produção. O JSON e uma cópia Excel do catálogo acompanham o pacote.

## Código IBGE no pedido

O modelo agora possui **32 colunas**. A nova **Código IBGE** ocupa **AC**, após Cidade (AB); Endereço Postal passa para AD, Província / região para AE e Imóvel Externo para AF. Baixe a planilha padrão atualizada antes de importar: planilhas antigas de 31 colunas são recusadas para evitar deslocamento dos campos.

Código IBGE é opcional e possui formato Texto no Excel. Seu valor é enviado no cabeçalho do POST Orders em **U_TX_OrigemIbge**. Quando preenchido, o valor é normalizado para string, por exemplo: "3550308". Código preenchido em célula numérica também é convertido em string; use Texto para preservar zeros à esquerda. Quando vazio, com espaços ou ausente, a propriedade é enviada explicitamente como **null**, sem o texto "null". Não é necessário escolher um código na consulta para enviar um pedido sem esse dado.

O campo aparece também na tabela e na exportação de resultados. Ao recuperar um histórico antigo de 31 colunas, o aplicativo insere Código IBGE vazio e assume null, preservando Endereço Postal, Província / região, Imóvel Externo, números de pedidos criados e resultados incertos. A adaptação de histórico não reenvia documentos automaticamente.

## Mapeamento e regras

A fonte do mapeamento das 32 colunas, obrigatoriedade e tipos está em electron/schema.cjs; as notas do modelo Excel identificam cada campo. DocumentsOwner, Usage e MainUsage são strings conforme solicitado. Caso o metadata da instalação SAP exija outro tipo, ajuste o schema e o mapeamento após homologação.

Valor do Pedido alimenta DocTotal e UnitPrice com o mesmo número, independentemente de Quantidade. SAP calcula totais e impostos; quantidades diferentes de 1 podem resultar em divergência entre preço unitário e total informado. Essa regra foi preservada como solicitada. Utilização alimenta Usage e MainUsage.

Valores fixos: U_UPP_StatusLopesNet=4 (number), DistributeExpense=tNO (regra final), TaxId1=Isento, TaxId3 vazio e Comments=Pedido Criado Via API. O CPF/CNPJ vem somente do BusinessPartners, nunca da planilha. CPF formatado 000.000.000-00 vai apenas para TaxId4; CNPJ 00.000.000/0000-00 apenas para TaxId0. O outro campo envia string vazia. Validação de formato, sem cálculo de dígitos verificadores. Cadastro ausente, vazio ou malformatado impede a criação daquela linha.

## Integração e resultados

Funções reutilizáveis no mesmo arquivo electron/service-layer.cjs: login, ping, getTaxId, createOrder e logout. Um Login por lote, consulta BusinessPartners('cliente')?$select=U_UPPTaxId e POST Orders por linha, até cinco chamadas simultâneas. Cache do CPF/CNPJ por cliente durante o lote. Chaves OData são escapadas. Sessão B1SESSION/ROUTEID fica apenas no processo principal; TLS é validado. Logout ocorre depois de todos os trabalhadores terminarem, inclusive quando há falhas individuais.

Pedido criado exige DocEntry na resposta SAP. Falhas exibem código e mensagem. Resultado incerto após POST (timeout, queda, erro de servidor) exige conferência no SAP; não há repetição automática. Sucessos, erros definitivos e resultados incertos não são reenviados no mesmo lote. A reimportação inicia novo lote: confira os pedidos existentes antes de reimportar.

Último lote salvo em %APPDATA%/lopes-pedidos-sap/last-batch.json. Ao reabrir, envios interrompidos ficam como Conferir no SAP e consultas interrompidas voltam para Sem envio. O relatório começa pela coluna Pedido, com o DocNum retornado pelo SAP. Linhas sem pedido criado ficam com essa célula vazia. Em seguida, inclui os 41 campos, retorno, DocEntry e resposta SAP. Não substitui um histórico contábil; exporte para arquivamento.

## Estrutura e marca

schema.cjs define colunas; domain.cjs valida e monta o payload; spreadsheet.cjs lê e exporta Excel; service-layer.cjs cuida de HTTPS e sessão; processor.cjs executa a fila; main.cjs controla IPC e persistência. Interface em src, isolada de Node.js e da rede, com preload restrito. ibge.cjs trata leitura/pesquisa do catálogo; ibge-spreadsheet.cjs exporta a lista; src/ibge-dialog.js cuida do pop-up e seus filtros.

Manual Lopes de junho de 2020: Lopes Sans local, vermelho #eb194b, branco e preto; verde #46dcaa para conclusão. Logo original preservada, sem distorção ou recoloração e com área de proteção. Born Ready é reservada a destaques; o aplicativo usa Lopes Sans para leitura operacional. Sem fotografias do manual.

Os testes usam transporte simulado; nenhuma criação real é necessária para verificá-los. Homologar permissões, UDFs, tipos e regras fiscais na base de testes antes de produção. Referência: [SAP Service Layer](https://help.sap.com/doc/056f69366b5345a386bb8149f1700c19/10.0/en-US/Service%20Layer%20API%20Reference.html).
