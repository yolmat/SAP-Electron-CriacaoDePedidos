<div align="center">
  <img src="assets/logo-lopes.png" alt="Lopes" width="180">

  <h1>SAP Electron — Criação de Pedidos</h1>

  <p>Automação da criação de pedidos de venda em lote no SAP Business One por meio do Service Layer.</p>

  <img src="https://img.shields.io/badge/Versão-1.0.2-EB194B" alt="Versão 1.0.2">
  <img src="https://img.shields.io/badge/Electron-45.5-47848F?logo=electron&logoColor=white" alt="Electron 45.5">
  <img src="https://img.shields.io/badge/Node.js-24%2B-339933?logo=nodedotjs&logoColor=white" alt="Node.js 24+">
  <img src="https://img.shields.io/badge/JavaScript-ES-F7DF1E?logo=javascript&logoColor=black" alt="JavaScript">
  <img src="https://img.shields.io/badge/SAP-Business%20One-0FAAFF?logo=sap&logoColor=white" alt="SAP Business One">
  <img src="https://img.shields.io/badge/Windows-10%20%7C%2011-0078D4" alt="Windows 10 e 11">
  <img src="https://img.shields.io/badge/Configuração-AES--256--GCM-555555" alt="Configuração cifrada">
</div>

## Visão geral

O **Lopes Pedidos SAP** é uma aplicação desktop desenvolvida para automatizar a criação de pedidos de venda no SAP Business One a partir de planilhas Excel.

A aplicação valida os dados importados, consulta o CPF/CNPJ do cliente cadastrado no SAP, monta o payload e registra o pedido na entidade `Orders`. Cada linha válida da planilha corresponde a um pedido com uma única linha de item, sem agrupamento por PV.

O objetivo é reduzir lançamentos manuais, padronizar informações comerciais e fiscais e facilitar o acompanhamento dos documentos criados.

> **Escopo:** o aplicativo cria pedidos de venda, não notas fiscais, recebimentos ou pedidos de compra. A versão 1.0.2 também incorpora a proteção criptográfica da configuração durante o build.

## Funcionalidades

- Download da planilha padrão com 31 campos e importação de arquivos XLSX.
- Validação de cabeçalhos, campos obrigatórios, datas, números e CEP.
- Teste de conectividade com o Service Layer.
- Consulta automática do CPF/CNPJ em BusinessPartners.
- Preenchimento de campos fiscais, comerciais, imobiliários e UDFs.
- Criação de pedidos com até cinco trabalhadores concorrentes.
- Indicadores, barra de progresso e atualização de status por linha.
- Tabela com 40 colunas, pesquisa nos dados importados, filtros por estado e paginação de 100 registros.
- Exibição do DocNum, DocEntry e retorno do SAP.
- Recuperação local do último lote e exportação dos resultados em Excel.
- Build Windows em ZIP, executável portátil ou instalador NSIS.
- Configuração cifrada com AES-256-GCM e inspeção dos artefatos de distribuição.

## Stack tecnológica

| Tecnologia                         | Versão / finalidade                     |
| ---------------------------------- | --------------------------------------- |
| JavaScript (CommonJS e ES Modules) | Lógica de negócio e interface           |
| Node.js                            | 24+ recomendado para desenvolvimento    |
| Electron                           | ^45.5.0 — aplicação desktop e IPC       |
| HTML5 / CSS3                       | Interface e identidade visual Lopes     |
| ExcelJS                            | ^4.4.0 — importação e exportação XLSX   |
| dotenv                             | ^17.2.3 — leitura de configuração       |
| node:crypto                        | AES-256-GCM, geração aleatória e hashes |
| SAP Business One Service Layer     | API REST/OData — integração HTTPS       |
| electron-builder                   | ^26.0.12 — distribuição Windows         |
| Playwright                         | ^1.56.1 — verificação de interface      |
| pdfjs-dist                         | ^6.2.108 — utilitário de leitura de PDF |

As versões correspondem às faixas declaradas no [package.json](package.json); as versões resolvidas constam no package-lock.json. O histórico da versão 1.0.2 registra análise com Node.js 24.14.1, Electron 45.5.0 e electron-builder 26.18.0. Nenhuma biblioteca externa foi adicionada para implementar a criptografia.

## Arquitetura

A aplicação separa a interface do processo responsável pela configuração, acesso ao sistema de arquivos, sessão SAP e execução do lote. O renderer comunica-se com o Main por IPC, utilizando uma interface restrita exposta pelo preload.

```mermaid
flowchart TD
    A["Operador / Planilha Excel"] --> B["Renderer — Interface"]
    B <-->|"IPC via contextBridge"| C["Main Process — Electron"]
    C --> D["Schema, validação e leitura XLSX"]
    C --> E["Configuração privada / Main"]
    D --> F["Processador de lotes"]
    E --> G["Módulo Service Layer"]
    F <--> G
    G <-->|"HTTPS / OData"| H["SAP Business One"]
    F --> I["Persistência do último lote"]
    F --> C
    C --> J["Relatório XLSX"]
```

### Estrutura do projeto

```text
SAP-Electron-CriacaoDePedidos/
├── assets/                         # Logo, ícone e fontes Lopes Sans
├── electron/
│   ├── config.cjs                  # Configuração de desenvolvimento e produção
│   ├── domain.cjs                  # Validação, regras fiscais e payload
│   ├── main.cjs                    # Processo principal, IPC e persistência
│   ├── preload.cjs                 # Interface IPC
│   ├── processor.cjs               # Fila e processamento concorrente
│   ├── redact.cjs                  # Supressão de credenciais em diagnósticos
│   ├── schema.cjs                  # Mapeamento das 31 colunas
│   ├── service-layer.cjs           # Integração HTTPS com o SAP
│   └── spreadsheet.cjs             # Leitura, modelo e relatório Excel
├── scripts/
│   ├── security/
│   │   ├── envelope.cjs            # Criptografia autenticada
│   │   ├── runtime-generator.cjs   # Geração do runtime protegido
│   │   └── verify.cjs              # Inspeção dos artefatos
│   ├── build-release.cjs           # Orquestração do build protegido
│   ├── check-sap.cjs               # Utilitário de conexão
│   ├── prepare-release.cjs         # Modelo Excel e instruções
│   ├── read-brand.mjs              # Utilitário de leitura do manual
│   ├── require-secure-build.cjs    # Bloqueio de build direto
│   ├── start.cjs                   # Inicialização do Electron
│   └── verify-ui.cjs               # Verificação da interface
├── src/
│   ├── app.js                      # Eventos, pesquisa, filtros e paginação
│   ├── components.js               # Indicadores e tabela
│   ├── index.html                  # Estrutura da interface
│   └── styles.css                  # Identidade visual
├── tests/
│   ├── fixtures.cjs                # Dados de teste
│   ├── orders.test.cjs             # Regras de pedidos e integração
│   ├── security.test.cjs           # Segurança e empacotamento
│   └── spreadsheet.test.cjs        # Planilhas
├── .env.example                    # Modelo de configuração
├── .gitignore
├── CHANGELOG.md
├── package.json
├── package-lock.json
└── README.md
```

O arquivo `electron/secure-runtime.cjs` é gerado somente durante o build e incorporado ao ASAR da distribuição; não faz parte dos arquivos versionados.

## Instalação e configuração

### Pré-requisitos

- Windows 10 ou 11 (64 bits).
- Node.js 24 ou superior e npm para desenvolvimento e build.
- Git para clonar o repositório.
- Acesso ao SAP Business One Service Layer via HTTPS, certificado confiável e usuário autorizado a consultar parceiros de negócios e criar pedidos de venda.
- Permissão de execução das ferramentas de empacotamento, especialmente para o instalador NSIS.

### 1. Clonar o projeto

```powershell
git clone https://github.com/yolmat/SAP-Electron-CriacaoDePedidos.git
cd SAP-Electron-CriacaoDePedidos
npm ci
```

### 2. Configurar o ambiente de desenvolvimento

```powershell
Copy-Item .env.example .env
```

Preencha o arquivo local com os dados do ambiente autorizado. Exemplo ilustrativo, sem credenciais reais:

```dotenv
SAP_BASE_URL=https://sap.exemplo.com:50000/b1s/v1/
SAP_COMPANY_DB=BASE_HOMOLOGACAO
SAP_USERNAME=usuario_integracao
SAP_PASSWORD=
SAP_TIMEOUT_MS=60000
```

| Variável         | Descrição                                              |
| ---------------- | ------------------------------------------------------ |
| `SAP_BASE_URL`   | URL HTTPS do Service Layer, com barra final            |
| `SAP_COMPANY_DB` | Base SAP de destino                                    |
| `SAP_USERNAME`   | Usuário de integração                                  |
| `SAP_PASSWORD`   | Senha do usuário SAP                                   |
| `SAP_TIMEOUT_MS` | Timeout em milissegundos (padrão: 60000; mínimo: 1000) |

Em desenvolvimento, a configuração é carregada do `.env` na raiz do projeto ou, na sua ausência, da pasta userData do Electron. Variáveis herdadas do ambiente do processo têm precedência.

Em produção, a presença de uma configuração cifrada autêntica é obrigatória. Consulte a seção [Configuração protegida](#configuração-protegida) para manutenção e distribuição.

### 3. Executar

```powershell
npm start
```

## Guia de utilização

1. Abra o aplicativo e teste a conexão com o SAP.
2. Baixe a planilha padrão.
3. Preencha os dados na primeira aba, a partir da segunda linha.
4. Anexe o arquivo e revise os dados importados.
5. Corrija todas as linhas inválidas antes de iniciar o processamento.
6. Clique em **Enviar ao SAP** e confirme a quantidade de pedidos e a base de destino.
7. Acompanhe os indicadores e os retornos individuais.
8. Exporte o resultado e confira os pedidos no SAP antes de substituir o lote.

A interface possui 40 colunas: status, 31 campos importados e oito campos derivados ou fixos. O status permanece à esquerda; o cabeçalho permanece fixo durante a rolagem vertical. Os filtros separam todos os documentos, pendentes, pedidos criados e pendências. A pesquisa é aplicada ao conteúdo dos 31 campos importados, e a paginação exibe até 100 registros por página.

## Layout da planilha

O arquivo padrão é `Lopes_Planilha_Pedidos.xlsx`. A primeira aba deve preservar os 31 cabeçalhos na ordem definida em [electron/schema.cjs](electron/schema.cjs).

| Col. | Cabeçalho Excel                     | Campo SAP                                       | Tipo               | Obrigatório |
| ---- | ----------------------------------- | ----------------------------------------------- | ------------------ | ----------- |
| A    | Código Do Cliente                   | CardCode                                        | Texto              | Sim         |
| B    | Data de Documento                   | DocDate                                         | Data               | Sim         |
| C    | Data de Vencimento                  | DocDueDate                                      | Data               | Sim         |
| D    | Código Empresa Lopes                | BPL_IDAssignedToInvoice                         | Inteiro positivo   | Sim         |
| E    | Usuário                             | DocumentsOwner                                  | Texto              | Sim         |
| F    | Filial                              | DocumentLines[0].WarehouseCode                  | Texto              | Sim         |
| G    | Código do Empreendimento            | U_UPP_CodEmpreendimento                         | Número             | Não         |
| H    | Descrição do Empreendimento         | U_UPP_DescEmpreendimento                        | Texto              | Sim         |
| I    | Unidade do Empreendimento           | U_UPP_UnidEmpreendimento                        | Texto              | Não         |
| J    | Setor de Atividade                  | U_UPP_SetorAtividade                            | Texto              | Sim         |
| K    | Canal De Distribuição               | U_UPP_CanalDistribuicao                         | Texto              | Sim         |
| L    | Prêmio                              | U_UPP_Premio                                    | Número             | Não         |
| M    | VGV (Valor do imóvel)               | U_UPP_VGV                                       | Número             | Não         |
| N    | Código do Item                      | DocumentLines[0].ItemCode                       | Texto              | Sim         |
| O    | PV                                  | NumAtCard                                       | Texto              | Sim         |
| P    | Quantidade                          | DocumentLines[0].Quantity                       | Número positivo    | Sim         |
| Q    | Valor do Pedido                     | DocTotal / DocumentLines[0].UnitPrice           | Monetário positivo | Sim         |
| R    | Centro de Lucro                     | DocumentLines[0].CostingCode                    | Texto              | Sim         |
| S    | Utilização                          | DocumentLines[0].Usage / TaxExtension.MainUsage | Texto              | Sim         |
| T    | Tipo de Operação governamental      | U_TX_tpOper                                     | Texto              | Não         |
| U    | Inscrição imobiliária fiscal (IPTU) | U_UPP_InscricaoImobiliariaFiscal                | Texto              | Não         |
| V    | Código de cadastro imobiliário      | U_UPP_CodigoCadastroImobiliario                 | Texto              | Não         |
| W    | Logradouro (Endereço)               | U_UPP_Logradouro                                | Texto              | Não         |
| X    | Numero                              | U_UPP_Numero                                    | Texto              | Não         |
| Y    | Complemento                         | U_UPP_Complemento                               | Texto              | Não         |
| Z    | Bairro                              | U_UPP_Bairro                                    | Texto              | Não         |
| AA   | Cep                                 | U_UPP_Cep                                       | Oito dígitos       | Não         |
| AB   | Cidade                              | U_UPP_Cidade                                    | Texto              | Não         |
| AC   | Endereço Postal                     | U_UPP_EndPostal                                 | Texto              | Não         |
| AD   | Província / região                  | U_UPP_EstadoProvinciaRegiao                     | Texto              | Não         |
| AE   | Imóvel Externo                      | U_UPP_ImovelExterior                            | Texto              | Não         |

**Regras de importação**

- Formato XLSX, até 20 MB e 50.000 linhas de dados.
- Datas em células de data do Excel, DD/MM/AAAA ou AAAA-MM-DD, entre os anos 1900 e 2100.
- Números em células numéricas ou textos numéricos aceitos, como 1.234,56.
- Valor do pedido positivo, com até duas casas decimais; quantidade maior que zero.
- Códigos devem ser armazenados como texto para preservar zeros à esquerda.
- CEP opcional, com exatamente oito dígitos sem caracteres especiais. O payload envia number, perdendo eventuais zeros iniciais.
- Fórmulas não são aceitas; cole somente os valores.
- Campos numéricos opcionais vazios são omitidos; campos de texto opcionais vazios são enviados como string vazia, exceto Imóvel Externo, que assume N.
- Linhas inválidas impedem o envio de todo o lote até correção e reimportação.

## Regras de negócio

### Criação dos pedidos

- Cada linha válida gera um pedido independente com um único item em DocumentLines.
- Não há agrupamento por PV nem validação de unicidade do PV.
- A coluna Filial alimenta WarehouseCode; Código Empresa Lopes alimenta BPL_IDAssignedToInvoice.
- Valor do Pedido alimenta DocTotal e UnitPrice com o mesmo valor, independentemente da quantidade.
- Utilização alimenta Usage e MainUsage.
- DocumentsOwner, Usage e MainUsage são enviados como strings, conforme o mapeamento implementado.

> **Atenção:** o SAP calcula totais e impostos de acordo com suas próprias regras. Quantidades diferentes de 1 podem gerar divergência entre o total informado e o preço unitário multiplicado pela quantidade. Homologue também os tipos dos UDFs e demais campos no metadata da instalação SAP.

### CPF/CNPJ e extensão fiscal

O CPF/CNPJ é consultado exclusivamente no cadastro do parceiro de negócios, por meio do campo `U_UPPTaxId`. Não é solicitado na planilha.

| Documento encontrado      | TaxExtension.TaxId0 | TaxExtension.TaxId4 |
| ------------------------- | ------------------- | ------------------- |
| CPF — 000.000.000-00      | String vazia        | CPF formatado       |
| CNPJ — 00.000.000/0000-00 | CNPJ formatado      | String vazia        |

A aplicação valida o formato textual, não os dígitos verificadores. Cadastro inexistente, ausência do campo ou valor malformatado impedem a criação daquela linha.

### Campos derivados e valores fixos

| Campo SAP                          | Valor / origem             |
| ---------------------------------- | -------------------------- |
| DocumentLines[0].UnitPrice         | Valor do Pedido (DocTotal) |
| TaxExtension.MainUsage             | Utilização (Usage)         |
| DocumentLines[0].DistributeExpense | `tNO`                      |
| TaxExtension.TaxId0                | CNPJ ou string vazia       |
| TaxExtension.TaxId1                | `Isento`                   |
| TaxExtension.TaxId3                | String vazia               |
| TaxExtension.TaxId4                | CPF ou string vazia        |
| Comments                           | `Pedido Criado Via API`    |
| U_UPP_StatusLopesNet               | `4` (number)               |

Os oito primeiros campos derivados/fixos aparecem como colunas adicionais na tabela. O status LopesNet é enviado no payload, mas não constitui uma coluna adicional da tabela.

## Integração SAP Business One

### Endpoints utilizados

Base: `/b1s/v1/`

| Método | Endpoint                                           | Finalidade                        |
| ------ | -------------------------------------------------- | --------------------------------- |
| POST   | `/Login`                                           | Autenticação e obtenção da sessão |
| GET    | `/BusinessPartners('CardCode')?$select=U_UPPTaxId` | Consulta do CPF/CNPJ              |
| POST   | `/Orders`                                          | Criação do pedido de venda        |
| POST   | `/Logout`                                          | Encerramento da sessão            |

O módulo [electron/service-layer.cjs](electron/service-layer.cjs) centraliza a integração HTTPS. Cada lote abre uma sessão compartilhada, utiliza os cookies B1SESSION e ROUTEID quando retornados, e tenta realizar Logout ao final, inclusive em caso de falhas individuais.

A consulta fiscal utiliza chaves OData escapadas e cache por CardCode durante o próprio lote. Até cinco trabalhadores executam consulta e criação de pedidos em sequência por linha.

### Fluxo de processamento

```mermaid
flowchart TD
    A["Importar XLSX"] --> B{"Dados válidos?"}
    B -->|Não| C["Corrigir e reimportar"]
    B -->|Sim| D["Confirmar lote e autenticar"]
    D --> E["Consultar BusinessPartners por CardCode"]
    E --> F{"CPF/CNPJ formatado?"}
    F -->|Não| G["Não criado — registrar erro"]
    F -->|Sim| H["Montar payload e persistir intenção"]
    H --> I["POST Orders"]
    I -->|DocEntry válido| J["Pedido criado"]
    I -->|Erro definitivo| G
    I -->|Resultado incerto| K["Conferir no SAP"]
    J --> L["Finalizar lote / Logout"]
    G --> L
    K --> L
    L --> M["Exportar relatório XLSX"]
```

### Consulta do parceiro de negócios

Exemplo ilustrativo:

```http
GET /b1s/v1/BusinessPartners('CPJ000001')?$select=U_UPPTaxId
```

O campo U_UPPTaxId retornado é validado e utilizado para compor a extensão fiscal. Não há cálculo de dígitos verificadores nem consulta a serviços fiscais externos.

### Exemplo de payload de pedido

Exemplo fictício, considerando quantidade igual a 1 e parceiro com CNPJ formatado. Códigos, UDFs, utilização e regras fiscais devem corresponder ao ambiente homologado.

```http
POST /b1s/v1/Orders
Content-Type: application/json
```

```json
{
  "CardCode": "CPJ000001",
  "DocDate": "2026-11-30",
  "DocDueDate": "2026-12-15",
  "BPL_IDAssignedToInvoice": 1,
  "DocumentsOwner": "1",
  "U_UPP_CodEmpreendimento": 0,
  "U_UPP_DescEmpreendimento": "Empreendimento de exemplo",
  "U_UPP_UnidEmpreendimento": "",
  "U_UPP_SetorAtividade": "01",
  "U_UPP_CanalDistribuicao": "01",
  "U_UPP_Premio": 0,
  "U_UPP_VGV": 300000,
  "NumAtCard": "PV-EXEMPLO-001",
  "DocTotal": 1250.0,
  "U_TX_tpOper": "",
  "U_UPP_InscricaoImobiliariaFiscal": "",
  "U_UPP_CodigoCadastroImobiliario": "",
  "U_UPP_Logradouro": "",
  "U_UPP_Numero": "",
  "U_UPP_Complemento": "",
  "U_UPP_Bairro": "",
  "U_UPP_Cidade": "",
  "U_UPP_EndPostal": "",
  "U_UPP_EstadoProvinciaRegiao": "",
  "U_UPP_ImovelExterior": "N",
  "DocumentLines": [
    {
      "ItemCode": "ITEM-EXEMPLO",
      "Quantity": 1,
      "UnitPrice": 1250.0,
      "Usage": "1",
      "CostingCode": "CC01",
      "DistributeExpense": "tNO",
      "WarehouseCode": "01"
    }
  ],
  "TaxExtension": {
    "TaxId0": "00.000.000/0000-00",
    "TaxId1": "Isento",
    "TaxId3": "",
    "TaxId4": "",
    "MainUsage": "1"
  },
  "Comments": "Pedido Criado Via API",
  "U_UPP_StatusLopesNet": 4
}
```

O exemplo omite o CEP opcional. O CNPJ ilustrado é apenas um placeholder de formato, não um documento válido para operação real.

O aplicativo exige que a resposta do SAP contenha um DocEntry inteiro positivo para classificar a linha como Pedido criado. O DocNum, quando retornado, é utilizado como referência operacional e no relatório.

## Status e controle de processamento

| Status na interface  | Significado                                          |
| -------------------- | ---------------------------------------------------- |
| Sem envio            | Linha pendente de processamento                      |
| Consultando CPF/CNPJ | Consulta do parceiro de negócios                     |
| Enviando             | Requisição de criação do pedido em andamento         |
| Pedido criado        | SAP retornou sucesso com DocEntry válido             |
| Não criado           | Erro definitivo na consulta ou criação               |
| Dados inválidos      | Falha de validação na planilha                       |
| Conferir no SAP      | Resultado incerto; o pedido pode ter sido registrado |

Timeout, desconexão, resposta interrompida, determinados erros de servidor ou ausência de DocEntry após o POST podem resultar em um estado incerto. Não há repetição automática de POST.

Somente linhas pendentes são processadas ao enviar novamente o mesmo lote. Sucessos, erros definitivos e resultados incertos não são automaticamente reenviados.

### Persistência e recuperação

O último lote é salvo em `last-batch.json`, na pasta userData do Electron (normalmente `%APPDATA%/lopes-pedidos-sap/` no Windows). A intenção de envio é gravada antes do POST.

| Estado interrompido  | Recuperação     |
| -------------------- | --------------- |
| Consultando CPF/CNPJ | Sem envio       |
| Enviando             | Conferir no SAP |

O arquivo local contém dados comerciais, CPF/CNPJ, retornos e identificadores SAP. A criptografia da configuração não cifra esse arquivo nem os relatórios Excel. Restrinja o acesso a esses dados conforme as políticas da organização.

**Importante:** não existe idempotência global entre importações nem bloqueio de PV ou linhas repetidas. A reimportação cria um novo lote. Confira previamente os pedidos existentes no SAP, especialmente após falhas de comunicação, e exporte o resultado antes de substituir o lote.

### Relatório de resultados

O arquivo `Lopes_Resultado_Pedidos.xlsx` contém:

- Coluna Pedido, preenchida com o DocNum retornado pelo SAP quando disponível.
- As 40 colunas da tabela (status, 31 campos de entrada e oito campos derivados/fixos).
- Retorno do Service Layer.
- DocEntry do pedido.
- Resposta SAP em JSON.

Ao todo, o relatório possui 44 colunas. Ele não substitui um histórico contábil completo; deve ser exportado para conferência e arquivamento.

## Scripts disponíveis

| Comando                    | Finalidade                             |
| -------------------------- | -------------------------------------- |
| `npm start`                | Iniciar a aplicação                    |
| `npm test`                 | Executar testes automatizados          |
| `npm run test:ui`          | Verificar a interface com SAP simulado |
| `npm run test:security`    | Executar testes de segurança           |
| `npm run test:ui:packaged` | Verificar a interface empacotada       |
| `npm run build`            | Gerar distribuição Windows em ZIP      |
| `npm run build:portable`   | Gerar executável portátil              |
| `npm run build:installer`  | Gerar instalador NSIS                  |
| `npm run build:all`        | Gerar os três formatos                 |

## Build e distribuição

A versão 1.0.2 utiliza exclusivamente o orquestrador [scripts/build-release.cjs](scripts/build-release.cjs) para gerar os distribuíveis protegidos.

```powershell
npm run build
```

| Formato  | Comando                 | Diretório de saída   |
| -------- | ----------------------- | -------------------- |
| ZIP      | npm run build           | dist/secure/zip      |
| Portátil | npm run build:portable  | dist/secure/portable |
| NSIS     | npm run build:installer | dist/secure/nsis     |
| Todos    | npm run build:all       | dist/secure/all      |

No formato ZIP, extraia todo o conteúdo e execute `Lopes Pedidos SAP.exe`. Mantenha os recursos, bibliotecas e arquivos do pacote juntos. Os formatos portátil e instalador incluem a configuração cifrada nos seus recursos. O computador de destino não precisa de Node.js ou npm.

A distribuição inclui o modelo de planilha e as instruções LEIA-ME.md. Não inclui .env ou .env.example em texto claro. Não há certificado de assinatura digital configurado no projeto.

O comando direto electron-builder é bloqueado pelo hook de segurança. Utilize os scripts npm acima.

## Configuração protegida

### Criptografia AES-256-GCM

A partir da versão 1.0.2, o build cifra integralmente os bytes do .env, incluindo comentários, nomes e valores das variáveis, sem modificar o arquivo de origem.

| Parâmetro                  | Implementação                                           |
| -------------------------- | ------------------------------------------------------- |
| Algoritmo                  | AES-256-GCM, com autenticação                           |
| Biblioteca                 | node:crypto                                             |
| Chave                      | 32 bytes aleatórios por build                           |
| IV                         | 12 bytes aleatórios                                     |
| Tag de autenticação        | 16 bytes                                                |
| Envelope                   | JSON com v, alg, iv, tag e data                         |
| Codificação                | Base64 para IV, tag e ciphertext                        |
| AAD                        | Identificador de formato que vincula versão e algoritmo |
| Configuração distribuída   | resources/.env.enc                                      |
| Runtime de descriptografia | resources/app.asar → electron/secure-runtime.cjs        |

A chave é gerada por randomBytes(), sem senha fixa, DPAPI ou vínculo com usuário/máquina. O módulo gerado reconstrói a chave a partir de parcelas mascaradas e permutadas, com identificadores aleatórios. ASAR e ofuscação complementam a criptografia, mas não substituem um mecanismo de gerenciamento de segredos.

### Fluxo do build protegido

```mermaid
flowchart TD
    A[".env original"] --> B["Ler origem e conferir hash"]
    B --> C["Gerar chave e IV aleatórios"]
    C --> D["AES-256-GCM + teste de round-trip"]
    D --> E[".env.enc e runtime gerado em staging"]
    E --> F["electron-builder / ASAR"]
    F --> G["Inspecionar aplicativo empacotado"]
    G --> H["Validar ZIP / payload de Portable e NSIS"]
    H --> I{"Todas as verificações passaram?"}
    I -->|Sim| J["Distribuição + SECURITY-VALIDATION.json"]
    I -->|Não| K["Interromper e remover saída não validada"]
    J --> L["Limpar staging temporário"]
    K --> L
```

O processo utiliza um staging exclusivo em .secure-build/session-\* e verifica a integridade do arquivo de origem antes e depois do empacotamento. As verificações inspecionam nomes, conteúdo, hashes, ASAR e payloads finais; procuram credenciais e chave literal em representações de texto previstas (UTF-8, UTF-16, JSON e URL), excluem arquivos .env não cifrados, materiais de chave, source maps e scripts exclusivos de build. A validação dos executáveis utiliza a inspeção do payload 7z, sem executar os instaladores.

Ao concluir, o build gera `SECURITY-VALIDATION.json` com algoritmo, parâmetros, verificações, nomes dos artefatos e hashes, sem incluir os segredos. O staging é removido em finally; falhas após o início da preparação da saída removem os novos artefatos não validados. As verificações implementadas não equivalem a uma auditoria de segurança independente.

### Carregamento em produção

```mermaid
flowchart TD
    A["Inicialização do Main"] --> B["resources/.env.enc"]
    A --> C["Runtime gerado no app.asar"]
    B --> D["Autenticar e descriptografar AES-GCM em memória"]
    C --> D
    D --> E{"Configuração autêntica?"}
    E -->|Não| F["Mensagem segura e encerramento"]
    E -->|Sim| G["dotenv.parse + overrides privados"]
    G --> H["Serviços internos do Main"]
    H --> I["Service Layer / HTTPS"]
```

O Main interpreta a configuração somente após a autenticação GCM e não escreve um .env descriptografado em disco. As variáveis herdadas mantêm precedência mediante snapshot privado; SAP\_\* e chaves da configuração são removidas do ambiente antes da criação da janela. A configuração não é disponibilizada ao preload/renderer por IPC. O módulo de redaction suprime credenciais identificadas em mensagens e diagnósticos.

Na versão empacotada, não existe fallback para .env em texto claro, userData, arquivos adjacentes ou variáveis de ambiente quando .env.enc estiver ausente ou inválido. A presença de um envelope válido é obrigatória mesmo quando existem overrides.

### Manutenção e limites

Para alterar credenciais embarcadas, edite o .env de desenvolvimento e gere uma nova distribuição. O ASAR e o .env.enc de builds diferentes não são intercambiáveis. Para homologação com configuração fictícia, sem editar a origem habitual, é possível executar:

```powershell
npm run build -- --env-source=.env.homologacao
```

Não versione arquivos de configuração reais, envelopes cifrados, staging ou materiais de chave. Utilize somente as distribuições protegidas em dist/secure; versões antigas com .env legível não recebem proteção retroativa. O histórico registra a separação de cópias antigas em artifacts/legacy-distributions.

> **Limite de segurança:** uma chave distribuída junto da aplicação pode ser recuperada por engenharia reversa. AES-256-GCM protege contra leitura casual do arquivo e detecta adulteração sob a chave utilizada, mas não impede que um usuário com controle do computador analise memória, extraia a chave ou modifique o executável. A proteção forte de credenciais compartilhadas requer uma arquitetura que não distribua o segredo ao cliente, por exemplo um backend autenticado com autorização e credenciais mantidas no servidor.

A portabilidade foi verificada por relocalização e subprocessos locais conforme o histórico do projeto. A confirmação física em outro computador Windows ainda precisa ser homologada.

## Segurança e boas práticas

- Integração HTTPS com validação TLS ativa.
- Credenciais e cookies SAP utilizados no processo principal.
- Renderer isolado com contextIsolation e sandbox habilitados e nodeIntegration desabilitado.
- IPC restrito às funções expostas pelo preload; navegação externa e abertura de novas janelas bloqueadas.
- Confirme a base de destino e use permissões mínimas.
- Não versione credenciais, planilhas reais, CPF/CNPJ ou respostas financeiras.
- Proteja relatórios XLSX e persistência local; esses dados não fazem parte da criptografia do .env.
- Homologue UDFs, tipos, preços, quantidades, tributos, permissões e efeitos dos pedidos antes de operar em produção.
- Verifique o resultado diretamente no SAP antes de reimportar linhas com estado incerto.

## Testes e validação

```powershell
npm test
npm run test:security
npm run test:ui
npm run test:ui:packaged
```

Para indicar a saída do build na verificação da interface empacotada:

```powershell
node scripts/verify-ui.cjs --packaged --output=dist/secure/all
```

A suíte inclui testes das regras de domínio, payload, CPF/CNPJ, planilhas, processamento, criptografia autenticada, adulteração, recuperação da configuração, isolamento, redaction e inspeção de artefatos. Os testes de interface usam credenciais fictícias e transporte SAP simulado; não criam pedidos reais.

O [CHANGELOG.md](CHANGELOG.md) registra, para a versão 1.0.2, 17 testes automatizados aprovados, regressão da interface em desenvolvimento e empacotada e aprovação dos builds ZIP, portátil e NSIS. Esses são resultados históricos registrados no projeto, não uma nova execução dos testes. A homologação física em outra máquina e a integração com o SAP real permanecem necessárias.

## Projetos relacionados

- [SAP-Electron-Conciliacao](https://github.com/yolmat/SAP-Electron-Conciliacao) — criação de recebimentos em lote.
- [SAP-Electron-CancelamentoDeCr](https://github.com/yolmat/SAP-Electron-CancelamentoDeCr) — cancelamento de recebimentos em lote.
- [SAP-Electron-CancelamentoNFs](https://github.com/yolmat/SAP-Electron-CancelamentoNFs) — cancelamento de notas fiscais em lote.

## Histórico de versões

Consulte [CHANGELOG.md](CHANGELOG.md) para acompanhar as alterações, decisões técnicas e validações realizadas.

## Referências

- [SAP Business One — Service Layer API Reference](https://help.sap.com/doc/056f69366b5345a386bb8149f1700c19/10.0/en-US/Service%20Layer%20API%20Reference.html)
- [Electron](https://www.electronjs.org/docs/latest/)
- [Electron — process.resourcesPath](https://www.electronjs.org/docs/latest/api/process#processresourcespath-readonly)
- [Node.js — Crypto](https://nodejs.org/docs/latest-v24.x/api/crypto.html)
- [ExcelJS](https://github.com/exceljs/exceljs)
- [electron-builder — Hooks](https://www.electron.build/v26/docs/features/hooks/)

---

<div align="center">
  <strong>Lopes Pedidos SAP</strong><br>
  Automação de processos financeiros · SAP Business One
</div>
