# Yaori (nome provisório), AkaneChat (nome anterior)

[日本語](../ja/README.md) / [English](../en/README.md)

Crie personagens que mantêm a memória e não esquecem, e interaja com eles.
Cada personagem pensa e age por conta própria.

## Requisitos

- Windows ou Linux
- Espaço livre no SSD:
  - O Yaori: cerca de 30 MB.
  - Node.js, no qual o Yaori roda: se este PC não tiver (ou tiver um antigo), o `start-all` oferece baixá-lo nesta pasta (`servers/local/node`) e rodar nele (antes mostra a licença e pergunta): cerca de 120 MB no Windows, 240 MB no Linux (cerca de 160 MB / 300 MB durante a descompactação).
  - Espaço para conversas, memórias e imagens, que cresce com o uso.
  - Um LLM local ou outro modelo local: por segurança, cerca de três vezes o tamanho dos pesos (durante a preparação, o download e o arquivo criado a partir dele ficam no disco ao mesmo tempo).
- Uma chave de API ou um ambiente de LLM local (10 GB de VRAM ou mais)

## Como começar

1. Inicie com o start-all da pasta onde você descompactou o ZIP.
   - Windows: clique duas vezes em `start-all.cmd`
   - Linux: `./start-all.sh` (ou `sh start-all.sh`)
   - No Linux, abra <http://127.0.0.1:8010/> no navegador
   - Nada é instalado. Mova a pasta para onde quiser

2. Seguindo as orientações, informe uma chave de API ou configure um LLM local.
   ※ Também é possível migrar do SillyTavern ou do RisuAI.

3. Depois de alguns segundos, a Concierge e o Mordomo aparecem e ensinam a usar.

4. Se você tem uma rede doméstica (LAN), pode permitir nas configurações o acesso pelo celular ou tablet.

## Licença

Licença Yaori (nome provisório) 0.8 (rascunho). Uma licença de código disponível apenas para uso não comercial, com cláusulas copyleft. O uso comercial exige um contrato à parte. Veja [LICENSE](../../LICENSE). Esta licença é um rascunho em análise e será substituída depois pela versão definitiva.
