# TikTok Linker Studio

![Ícono de TikTok Linker Studio](public/logo.png)

Aplicación de Windows para leer chats de TikTok LIVE y enviar comandos a SAMMI mediante archivos de texto. La conexión a TikTok es directa, sin TikFinity.

## Instalar y usar

1. Descarga el instalador x64 desde [GitHub Releases](https://github.com/Nirvanatistos/TikTokLinker-Releases/releases/latest).
2. Coloca el instalador en la carpeta donde quieres usar Studio y ejecútalo. Si ya tienes SAMMI configurado, usa la carpeta base que contiene `SammiComandos`. El instalador deja el programa en esa misma carpeta y crea un acceso directo en el escritorio.
3. Abre Studio, ingresa el `@usuario` de un directo público y pulsa **CONECTAR**.
4. Usa **Comandos SAMMI** para registrar los nombres y tiempos de espera. Por ejemplo, `_popin` crea `SammiComandos/popin.txt` vacío. SAMMI procesa la señal y borra el archivo.

El historial inicial aparece en el chat sin activar la lectura ni los comandos. Studio usa las voces de Microsoft en español instaladas en el equipo. Desde **Agregar voces en Windows** puedes abrir su configuración y desde **Probar voz** puedes escuchar la voz seleccionada. El instalador público usa las voces que ofrece tu instalación de Windows.

Para desinstalar Studio, usa **Configuración → Aplicaciones instaladas**. Los archivos de comandos, regalos y seguidores generados por el usuario se conservan.

## Código fuente

En Windows x64, con Node.js 22.19 o posterior y npm:

```powershell
npm ci
npm start
```

Para generar el instalador público, instala Inno Setup 6.7 o posterior y ejecuta:

```powershell
npm run build:win
```

El resultado queda en `Releases/Public`. Si Inno Setup está en una ruta personalizada, configura `INNO_ISCC` con la ruta a `ISCC.exe`.

Para un instalador de uso local con las voces sin conexión de Windows 11 24H2 o 25H2 x64, coloca los cuatro CAB oficiales de `Basic` y `TextToSpeech` para `es-ES` y `es-MX` en `build/windows-voices`. El script `build/extract-windows-voices.py` permite extraerlos del medio oficial de Microsoft. Requiere Python y PyCdlib.

```powershell
python -m pip install --target build/iso-tools pycdlib
python build/extract-windows-voices.py
npm run build:win:offline-voices
```

Esa compilación queda en `Releases/Studio`. Consulta las condiciones de uso de Microsoft antes de redistribuir sus componentes.

- `main.js` y `preload.js` controlan Electron y la comunicación con la interfaz.
- `public/` contiene la interfaz y el logo. `build/icon.ico` es el ícono del instalador.
- `tiktok-live.js` adapta los eventos de TikTok. El paquete en `vendor/` parte de [PirateTok/live-js](https://github.com/PirateTok/live-js) 0.3.0 y conserva la marca de historial del WebSocket. `build/vendor-piratetok.js` reconstruye esa adaptación a partir del paquete original extraído.
- `build/studio.iss` define el instalador y el desinstalador de Windows.

El proyecto nació a partir de [TikTok-Chat-Reader](https://github.com/zerodytrash/TikTok-Chat-Reader).
