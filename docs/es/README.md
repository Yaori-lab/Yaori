# Yaori (nombre provisional), antes AkaneChat

[日本語](../ja/README.md) / [English](../en/README.md)

Cree personajes cuya memoria continúa y que no olvidan, y relaciónese con ellos.
Cada personaje piensa y actúa por sí mismo.

## Requisitos

- Windows o Linux
- Espacio libre en el SSD:
  - Yaori: unos 30 MB.
  - Node.js, con el que funciona Yaori: si este PC no lo tiene (o tiene uno antiguo), `start-all` ofrece descargarlo en esta carpeta (`servers/local/node`) y funcionar con él (antes muestra la licencia y pregunta): unos 120 MB en Windows, 240 MB en Linux (unos 160 MB / 300 MB mientras se descomprime).
  - Espacio para chats, recuerdos e imágenes, que crece con el uso.
  - Un LLM local u otro modelo local: por seguridad, unas tres veces el tamaño de sus pesos (al prepararlo, la descarga y el archivo creado a partir de ella están a la vez en el disco).
- Una clave de API, o un entorno de LLM local (10 GB de VRAM o más)

## Primeros pasos

1. Inícielo con start-all en la carpeta donde descomprimió el ZIP.
   - Windows: haga doble clic en `start-all.cmd`
   - Linux: `./start-all.sh` (o `sh start-all.sh`)
   - En Linux, abra <http://127.0.0.1:8010/> en el navegador
   - No se instala nada. Mueva la carpeta adonde quiera

2. Siguiendo las indicaciones, escriba una clave de API o configure un LLM local.
   ※ También puede migrar desde SillyTavern o RisuAI.

3. A los pocos segundos aparecen la Conserje y el Mayordomo y le enseñan a usarlo.

4. Si tiene una LAN doméstica, puede permitir en la configuración el acceso desde el móvil o la tableta.

## Licencia

Licencia Yaori (nombre provisional) 0.8 (borrador). Una licencia de código fuente disponible solo para uso no comercial, con cláusulas copyleft. El uso comercial requiere un contrato aparte. Consulte [LICENSE](../../LICENSE). Esta licencia es un borrador en estudio y más adelante se sustituirá por la versión definitiva.
