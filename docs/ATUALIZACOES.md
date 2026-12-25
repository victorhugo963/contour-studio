# Atualizações pela nuvem

O programa procura uma versão nova toda vez que abre (4 s depois, só com internet).
Quando encontra uma, mostra **"Nova versão disponível → Atualizar agora"**. Ele baixa,
instala por cima e abre de novo. Não precisa desinstalar, e projetos, materiais e
configurações continuam salvos (ficam em `%APPDATA%\br.atelie.silhouettecontourstudio`).
Também dá para procurar na hora em **Configurações › Atualizações**.

## Onde ficam as versões

GitHub Releases do repositório público `victorhugo963/contour-studio`. Cada versão publicada tem dois arquivos:

- `SilhouetteContourStudio_<versão>_x64-setup.exe`: o instalador assinado
- `latest.json`: informa a versão mais nova, as notas e a assinatura

O programa lê `https://github.com/victorhugo963/contour-studio/releases/latest/download/latest.json`
(definido em `src-tauri/tauri.conf.json › plugins.updater.endpoints`).

## Como publicar uma versão nova

```
npm run publicar -- 1.1.1 "Corrigi a impressão das marcas"
```

O script:
1. muda a versão em `package.json`, `src-tauri/tauri.conf.json` e `src-tauri/Cargo.toml`;
2. gera o instalador assinado;
3. cria `latest.json`;
4. publica tudo com `gh release create v1.1.1` no repositório acima.

A versão precisa ser maior que a atual (1.1.0 → 1.1.1 ou 1.2.0).

## A chave de assinatura (importante)

- Chave privada: `%USERPROFILE%\.tauri\contour-studio.key` (sem senha). **Faça backup.**
  Sem ela não dá para publicar atualizações, e os programas já instalados só aceitam
  arquivos assinados com ela. Se ela se perder, cada computador vai precisar instalar
  de novo manualmente uma versão com uma chave nova.
- Nunca coloque a chave no GitHub. A chave pública fica em `tauri.conf.json`, e pode.

## Primeira instalação

Quem tem a 1.0.0 (sem atualizador) precisa instalar a 1.1.0 manualmente **uma vez**
(é só rodar o instalador por cima, sem desinstalar). Daí para frente, tudo é automático.

## Teste feito

Em 25/12/2026 testei com um servidor local: a 1.0.0 achou a 1.0.1, mostrou o aviso,
baixou, instalou por cima, reabriu sozinha já na 1.0.1, e os projetos continuaram lá.
