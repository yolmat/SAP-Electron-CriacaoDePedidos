# Registro de alterações

## 1.0.2 Configuração criptografada no build

A configuração passou a ser cifrada integralmente antes de cada distribuição, com AES-256-GCM autenticado, chave aleatória por build, IV aleatório de 12 bytes e tag de 16 bytes. O .env original permanece exclusivo do desenvolvimento.

### Arquivos criados

- scripts/security/envelope.cjs: formato e primitivas AES-GCM.
- scripts/security/runtime-generator.cjs: geração do runtime e parcelas mascaradas da chave.
- scripts/security/verify.cjs: inspeção de ASAR, conteúdo e payload dos distribuíveis.
- scripts/build-release.cjs: orquestração e limpeza dos builds ZIP, portátil e NSIS.
- scripts/require-secure-build.cjs: impede build direto sem preparação protegida.
- electron/redact.cjs: evita credenciais em mensagens e retornos diagnósticos.
- tests/security.test.cjs: testes com credenciais fictícias de integridade, isolamento, falhas e portabilidade.

### Arquivos modificados

- electron/config.cjs: desenvolvimento preservado; produção aceita somente .env.enc autenticado, sem fallback; overrides ficam privados no Main.
- electron/main.cjs: valida configuração antes de criar a janela e trata falhas com mensagem segura.
- electron/service-layer.cjs e processor.cjs: suprimem credenciais em erros e respostas diagnósticas, preservando rotas e regras de pedidos.
- scripts/prepare-release.cjs: prepara apenas modelo e instruções; não copia configuração sem criptografia.
- scripts/verify-ui.cjs: valida isolamento e aceita saída de build protegida.
- package.json: todos os distribuíveis usam o orquestrador; ASAR e exclusões explícitas.
- .gitignore: exclui arquivos cifrados, chaves e temporários; mantém .env.example como referência de desenvolvimento.
- README.md: documenta operação, chave, build, manutenção e limites.

### Decisões e limites

Nenhuma dependência adicionada. Chave e conteúdo ficam separados: parcelas ofuscadas no ASAR e ciphertext em resources/.env.enc. Não há vínculo a máquina, usuário, servidor externo ou chave em configuração legível. Uma chave embarcada é recuperável por engenharia reversa; ASAR/ofuscação não são criptografia. Strings em memória dependem do gerenciamento do runtime; não há promessa de eliminação absoluta de toda cópia em RAM. Builds não validados não são distribuídos. As cópias antigas com .env legível ficam separadas de dist/secure.

### Validação

- 17 testes automatizados passaram: regras existentes, AES-GCM, IV aleatório, tag, chave incorreta, adulteração, arquivos ausentes/corrompidos, no-fallback de produção, precedência de overrides, ausência de escrita plaintext, runtime Main-only, redaction e mudança de pasta sem .env original.
- Regressão da interface em desenvolvimento e no executável empacotado aprovada: 31 colunas de entrada, 40 na tela, 9 pedidos criados e 3 falhas tratadas, CPF/CNPJ, cookies, filtros, exportação, bloqueio de dados inválidos e logout. Somente credenciais fictícias e SAP simulado.
- Build real ZIP, portátil e NSIS aprovado em 30/11/2026 por npm run build:all. Nesta verificação foi usado ELECTRON_BUILDER_COMPRESSION_LEVEL=1; os comandos continuam com a compactação padrão do empacotador quando a variável não é definida.
- O instalador exigiu execução autorizada fora da restrição de leitura para gerar o desinstalador NSIS; não foi necessário alterar dependências ou desativar esse componente.
- SECURITY-VALIDATION.json, em dist/secure/all, registra os três distribuíveis aprovados, algoritmo, tamanhos e hashes do ASAR e da configuração cifrada. Foram conferidos os payloads finais, ausência de .env/chaves literais/credenciais legíveis/source maps/scripts de build e igualdade da configuração autenticada com a origem.
- O teste de regressão da inspeção 7z cobre caminhos com acentos, rejeição de .env legível, hashes divergentes e limpeza de temporários. A listagem usa UTF-8 e somente entradas do payload, evitando confundir o caminho do arquivo compactado com um arquivo interno.
- O hash do .env original permaneceu igual durante o build; o staging .secure-build ficou vazio após a conclusão.
- A portabilidade é testada por relocalização e subprocessos locais; homologação física em outro computador Windows não foi realizada.
