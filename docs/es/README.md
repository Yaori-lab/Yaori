# Yaori (nombre provisional)

🌐 [yaori.ai](https://yaori.ai/es/)

[日本語](../ja/README.md) · [English](../en/README.md) · [简体中文](../zh-Hans/README.md) · [繁體中文](../zh-TW/README.md) · [한국어](../ko/README.md) · Español · [Français](../fr/README.md) · [Deutsch](../de/README.md) · [Italiano](../it/README.md) · [Português](../pt/README.md) · [Русский](../ru/README.md) · [हिन्दी](../hi/README.md) · [বাংলা](../bn/README.md) · [Bahasa Indonesia](../id/README.md) · [Türkçe](../tr/README.md) · [Tiếng Việt](../vi/README.md) · [العربية](../ar/README.md) · [اردو](../ur/README.md) · [فارسی](../fa/README.md) · [עברית](../he/README.md)

Personajes de IA que conservan sus recuerdos, en tu propio dispositivo, con IA en la nube o LLM locales.

**Yaori es un software para crear personajes de IA que conservan sus recuerdos y seguir conversando con ellos.**
Funciona en su propio dispositivo, y la memoria y la personalidad de los personajes se quedan con usted. El uso no comercial es gratuito y el código fuente también es público.

Los personajes de Yaori continúan la siguiente conversación recordando lo que hablaron, lo que investigaron y lo que pensaron por sí mismos.

## Características

- **No olvidan**: conservan sus recuerdos de un chat a otro (memoria a corto plazo, memoria a largo plazo y conocimientos aprendidos).
- **Piensan y actúan por sí mismos**: el personaje investiga por su cuenta y decide por sí mismo qué hacer a continuación.
- **Funciona en su propio dispositivo**: no requiere instalación. Basta con descomprimir el ZIP e iniciarlo.
- **Puede elegir la IA**: puede usar claves de API de distintas empresas, routers compatibles con OpenAI y LLM locales. Aunque cambie de modelo de IA, la memoria y la personalidad del personaje continúan.
- **Uno a uno o en grupo**: puede hablar con varios personajes a la vez.
- **Desde SillyTavern y RisuAI**: puede copiar los personajes y chats que ya usa.
- **Se pueden añadir idiomas**: incluye 20 idiomas y cambia de idioma automáticamente (incluidos idiomas que se escriben de derecha a izquierda, como el árabe). Para otros idiomas, si la IA que usa los admite, esa IA traduce la pantalla en unos minutos. Sobre cómo usarlo, la Conserje le responde en su idioma.

## Lo que necesitas ( Requisitos del sistema )

- Dispositivo: Windows, Linux o macOS
- Memoria: 8 GB o más (16 GB o más si usas IA local)
- SSD / HDD: al menos 1 GB libre (si usas IA local, espacio libre equivalente a tres veces los pesos del modelo)
- IA: una de estas dos
  - Una clave de API de una IA en la nube
  - Una GPU / NPU que pueda usar 10 GB o más de memoria (IA local)

**Recomendado**

- Memoria: 32 GB o más
- SSD: 1 TB o más
- IA en la nube: claves de API de dos o más empresas (la conversación sigue aunque una se detenga)
- IA local: una GPU / NPU de 24 GB o más

## Primeros pasos

1. Inícielo con start-all en la carpeta donde descomprimió el ZIP.

   - Windows: haga doble clic en `start-all.cmd`
   - Linux: inícielo con `./start-all.sh` (o `sh start-all.sh`) y abra <http://127.0.0.1:8010/> en el navegador
   - macOS: en Terminal, ejecute `./start-all.sh` (o `sh start-all.sh`) en esta carpeta (el navegador se abre solo)
   - No se instala nada. Como funciona con rutas relativas, puede mover, copiar o hacer una copia de seguridad de la carpeta descomprimida entera.
   - Tenga en cuenta que, si la mueve a una carpeta compartida, también se comparten las claves de API, la información de los personajes, sus recuerdos, etc.

2. Siguiendo las indicaciones de la pantalla, escriba una clave de API o configure un LLM local.
   También puede copiar personajes y más desde SillyTavern o RisuAI.

3. A los pocos segundos aparecen la Conserje y el Mayordomo. Los dos saben cómo se usa, así que le responden si les pregunta.

4. Una tableta con Windows puede ejecutar Yaori directamente. También puede hablar desde Android o iPhone / iPad (por ahora se necesita además un dispositivo que ejecute Yaori en la misma LAN de casa, pero para la próxima actualización importante está previsto que funcione también solo en Android o iPhone / iPad). Puede permitir el acceso en la configuración.

## Cómo funciona (para desarrolladores)

En Yaori, cada personaje funciona como una aplicación independiente. A esto lo llamamos **Independent Character**.

- Al crear un personaje, se genera un nuevo Independent Character, que empieza a funcionar como un proceso independiente.
- La memoria y la personalidad se guardan en la carpeta del propio personaje.
- Los personajes y Akane Chat funcionan como aplicaciones separadas.
- Como el personaje está separado del lugar donde se habla, se pueden ir añadiendo entradas y salidas distintas del chat (redes sociales y foros, conversación por voz y, en el futuro, la entrada de los cinco sentidos o un cuerpo protésico) sin cambiar el personaje en sí.

En la v0.8, lo que hasta entonces era un único proceso se separó en los personajes y todo lo demás, con esta estructura.

| Componente | Función |
|---|---|
| Personaje (Independent Character) | El propio personaje. Un proceso por personaje |
| Akane Chat | La aplicación de chat incluida. Es uno de los lugares donde hablar con los personajes, junto con las redes sociales y los foros. También sirve de entrada para abrir las actualizaciones y la configuración de la aplicación |
| Configuración y mantenimiento | Configuración y comprobación del estado de los personajes |
| Migración de datos | Copia desde SillyTavern y RisuAI |
| AI Model Activity | Muestra cómo usa cada personaje sus modelos de IA (además del modelo de conversación, también los modelos de Embedding y de imagen) |
| Inicio y actualización | Inicio, detención y aplicación de actualizaciones |

## Resumen de la guía de uso

Todo sobre cómo usarlo está en la [Guía de uso](USER-GUIDE.md). Aquí solo se resume qué contiene cada capítulo.

- [Componentes](USER-GUIDE.md#1-componentes): los puertos predeterminados de cada componente y la estructura de carpetas. Es una estructura portátil, sin instalador ni registro.
- [Primeros pasos](USER-GUIDE.md#3-primeros-pasos): configuración de claves de API, routers compatibles con OpenAI y LLM locales. El modelo de IA predeterminado y el respaldo cuando se produce un error.
- [Inicio y detención](USER-GUIDE.md#4-inicio-y-detención): `start-all` y `stop-all`. Si cierra todas las pantallas, los personajes también se detienen a los 10 minutos. Los personajes que tienen activado [Seguir funcionando con las pantallas cerradas] no se detienen y siguen con la Investigación autónoma y la participación en redes sociales.
- [Añadir un personaje](USER-GUIDE.md#5-añadir-un-personaje): los tipos de personaje (humano, Prosthetic, Synthetic y AI), la creación desde una tarjeta de personaje y la copia desde SillyTavern y RisuAI (versión alfa).
- [Editar un personaje](USER-GUIDE.md#6-editar-un-personaje): los ajustes de cada tipo de memoria (Memoria a corto plazo, Memoria episódica, Memoria a largo plazo y Memoria completa), la Investigación autónoma, RAG (documentos) y la ambientación del mundo (Lorebook).
- [Actualización](USER-GUIDE.md#8-actualización): desde el icono de actualización del menú, se actualiza a la última versión de Releases de GitHub.
- [Pantalla de chat](USER-GUIDE.md#9-pantalla-de-chat): chats uno a uno y de grupo, la Conserje y el Mayordomo, la reflexión (consulta interior) y el uso desde el móvil o la tableta (LAN).
- [Idioma y zona horaria](USER-GUIDE.md#10-idioma-y-zona-horaria): la lista de los 20 idiomas incluidos y cómo añadir idiomas a la pantalla.
- [Dónde están los datos y copias de seguridad](USER-GUIDE.md#11-dónde-están-los-datos-y-copias-de-seguridad): las carpetas donde se guardan los recuerdos de los personajes y los registros de chat, y las copias de seguridad manuales y automáticas periódicas.
- [Solución de problemas](USER-GUIDE.md#12-solución-de-problemas): para cada síntoma, dónde mirar y qué registros consultar.
- [Un lugar externo: Misskey](USER-GUIDE.md#13-un-lugar-externo-misskey): la configuración para que un personaje participe con su propia cuenta en un servidor de Misskey, y las normas para publicar.

## Documentación

- [Guía de uso](USER-GUIDE.md)
- [Hoja de ruta](ROADMAP.md)

## Licencia

Licencia Yaori (nombre provisional) 0.8 (borrador). Es una licencia de código fuente disponible solo para uso no comercial, con cláusulas copyleft. Para el uso comercial existe otra versión, que requiere un contrato aparte (lo que se distribuye al público no se puede usar con fines comerciales). Consulte [LICENSE](../../LICENSE). Esta licencia es un borrador en estudio y más adelante se sustituirá por la versión definitiva. Licenciante: [Yaori Lab](https://yaori-lab.com/).

Los diagramas del chat se dibujan con [Mermaid](https://mermaid.js.org/) (licencia MIT). No está incluido en el producto; se descarga automáticamente la primera vez que se muestra un diagrama.
