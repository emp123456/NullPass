# NullPass

Gerenciador de senhas **local** com criptografia de conhecimento zero, em janela
nativa.

> Senha mestre → Argon2id → AES-256-GCM. Nada sai da sua máquina. O cofre é um
> arquivo criptografado no seu disco e nunca passa por servidor HTTP.

## Características

- **Conhecimento zero** — o cofre é um blob criptografado (`.np`) no seu disco;
  o app lê/grava esse arquivo diretamente, sem nenhuma API local na rede.
- **Argon2id** com 3 perfis de derivação (Padrão / Alto / Paranóico) — resistente a GPU.
- **AES-256-GCM** com nonce aleatório por operação e verificação de integridade.
- **Auto-lock** por inatividade e **bloqueio ao sair da janela / bloquear a tela /
  suspender o sistema** (configuráveis; as chaves vivem só em memória e são
  zeradas no bloqueio).
- **Passkey/WebAuthn** opcional como fator extra de desbloqueio (biometria).
- **Gerador de senhas** criptograficamente seguro, com medidor de força e estimativa
  de tempo de quebra.
- **Categorias, notas seguras e campos personalizados** (com campos secretos).
- **Backup criptografado** (`.np`), **backup externo com chave secundária** (`.backup`,
  cifrado com uma chave independente da senha mestre, para pendrive/HD) e
  **import/export** em JSON/CSV (com aviso de risco).
- **Limpeza automática do clipboard** — toda senha copiada é apagada da área de
  transferência após 30 segundos (e no lock/wipe).
- **Limitação de tentativas no login mestre** — backoff exponencial e lockout de
  5 minutos após 5 falhas (persistente em disco, anti força bruta).
- **Zeroização de memória** — buffers com segredos (senha mestre, chave derivada e
  texto plano do cofre) são sobrescritos com zeros após o uso.
- **Design** preto + roxo transparente (glassmorphism), totalmente offline.

## Backup sem nuvem

O cofre é um único arquivo (`~/.nullpass/vault.np`) auto-contido e criptografado.
Para não depender de nuvem:

- **Exportação criptografada** — no app, *Configurações → Backup e exportação*:
  - **Backup criptografado (`.np`)** — cópia exata do cofre, abre com a senha mestre.
  - **Backup externo com chave secundária (`.backup`)** — cifrado com uma chave que
    você escolhe, independente da senha mestre. Guarde em um pendrive físico ou HD
    externo. Mesmo que o cofre principal seja comprometido, o backup continua isolado.
- **Sincronização local (Git / Syncthing)** — como `vault.np` e os `.backup` são
  arquivos criptografados, sincronize-os entre PC e celular com Syncthing (rede
  local/Wi-Fi, sem passar por servidores de terceiros) ou faça commit num repositório
  Git privado. Sem a senha (mestre ou secundária), o arquivo é ilegível, então até um
  dispositivo sincronizado não consegue ler o cofre.

## Como usar

### Linux (instalar como aplicativo)

```bash
npm install
./desktop/install-linux.sh     # compila, instala o Electron e cria o atalho no menu
```

Depois procure por **NullPass** no menu de aplicativos, ou abra direto com
`~/.local/bin/nullpass`.

Para desinstalar:

```bash
rm ~/.local/bin/nullpass ~/.local/share/applications/nullpass.desktop \
   ~/.local/share/icons/hicolor/256x256/apps/nullpass.png
```

Para depurar: `NULLPASS_DEBUG=1 ~/.local/bin/nullpass` (abre o DevTools e loga o bridge nativo).

### macOS / Windows

```bash
npm install
npm run desktop     # compila a interface e abre a janela nativa
```

## Segurança

- O cofre **não passa por nenhum servidor HTTP**: o arquivo `vault.np` é
  lido/gravado direto pelo processo principal via IPC, em gravação atômica.
  A única porta local aberta serve apenas o HTML/JS/CSS da UI (sem token, sem
  rotas, sem segredos).
- **Nada de conteúdo remoto**: só arquivos locais de `dist/`. Navegação para fora
  é bloqueada; links externos abrem no navegador do sistema.
- **Renderer isolado**: `sandbox`, `contextIsolation`, sem `nodeIntegration`,
  DevTools desativado em produção, menu de contexto desativado, permissões negadas
  (câmera, mic, geolocalização etc.), apenas clipboard e WebAuthn liberados.
- **CSP estrita** (script apenas `'self'`, sem inline) e headers de proteção
  (`X-Frame-Options`, `COOP`, `CORP`).
- **Bloqueio ao sair da janela** (configurável em Configurações), ao bloquear a
  tela (Windows/macOS) e ao suspender o sistema.
- **Proteção contra captura de tela** da janela ativa (`setContentProtection`).
- A senha mestre **nunca** é transmitida nem armazenada — apenas chaves derivadas.
- Chaves AES ficam apenas em memória (session `KeyStore`), apagadas no lock/wipe.
- Buffers de texto plano (senha mestre, chave Argon2id, cofre descriptografado) são
  **zerados** na memória após o uso.
- O clipboard é **limpo automaticamente** 30s após copiar uma senha e imediatamente no lock.
- Tentativas de desbloqueio são **limitadas** (backoff exponencial + lockout) contra força bruta.
- `change master password` re-deriva com novos salts (HKDF-SHA256, domínio AES/MAC).
- Detecção de adulteração: qualquer byte alterado no blob rejeita o desbloqueio.

> **Limite real (honesto):** nenhum gerenciador de senhas é "100% inviolável". Se um
> malware rodar na sua máquina **com os seus privilégios**, ele pode ler a memória
> de qualquer processo (inclusive este) — isso vale para 1Password, Bitwarden e
> qualquer concorrente. O que este app faz é reduzir a superfície de ataque ao
> mínimo: sem servidor de API na rede, sem conteúdo remoto, sem extensões de
> navegador, com isolamento e bloqueio automático. O cofre em disco é ilegível sem
> a senha mestre (Argon2id + AES-256-GCM), então mesmo o arquivo sendo roubado, só
> força bruta pode tentar abri-lo.

> Importante: esqueceu a senha mestre? Não há recuperação — por design.

## Scripts

| Script | Descrição |
| --- | --- |
| `npm run build` | Typecheck + build de produção |
| `npm run typecheck` | `tsc --noEmit` |
| `npm start` | Abre a janela nativa (sem recompilar) |
| `npm run desktop` | Compila e abre a janela nativa (Electron) |

## Estrutura

```
desktop/           janela nativa (Electron): main.js, preload.js, install-linux.sh, assets/
src/lib/crypto.ts  Argon2id, HKDF, AES-256-GCM, en/decodificação
src/lib/vault.ts   modelo do cofre, encrypt/decrypt, troca de senha
src/lib/storage.ts persistência do blob via IPC (processo principal)
src/lib/generator.ts gerador e medidor de força
src/lib/passkey.ts WebAuthn
src/lib/native.ts  bridge para a janela nativa (preload)
src/lib/exportImport.ts JSON/CSV + backup
src/components/    UI (Lock, Dashboard, modais, gerador, configurações)
src/components/NativeFrame.tsx barra de título da janela nativa
```