# Yaori (nome provisório)

🌐 [yaori.ai](https://yaori.ai/pt/)

[日本語](../ja/README.md) · [English](../en/README.md) · [简体中文](../zh-Hans/README.md) · [繁體中文](../zh-TW/README.md) · [한국어](../ko/README.md) · [Español](../es/README.md) · [Français](../fr/README.md) · [Deutsch](../de/README.md) · [Italiano](../it/README.md) · Português · [Русский](../ru/README.md) · [हिन्दी](../hi/README.md) · [বাংলা](../bn/README.md) · [Bahasa Indonesia](../id/README.md) · [Türkçe](../tr/README.md) · [Tiếng Việt](../vi/README.md) · [العربية](../ar/README.md) · [اردو](../ur/README.md) · [فارسی](../fa/README.md) · [עברית](../he/README.md)

Personagens de IA que guardam suas memórias, no seu próprio dispositivo, com IA na nuvem ou LLMs locais.

**O Yaori é um software para criar personagens de IA que mantêm a memória e continuar conversando com eles.**
Ele funciona no seu próprio dispositivo, e a memória e a personalidade dos personagens ficam com você. O uso não comercial é gratuito, e o código-fonte também é público.

Os personagens do Yaori continuam a próxima conversa lembrando do que conversaram, do que pesquisaram e do que pensaram por conta própria.

## Características

- **Não esquecem**: mantêm a memória de um chat para outro (memória de curto prazo, memória de longo prazo e conhecimento aprendido).
- **Pensam e agem por conta própria**: o personagem pesquisa por conta própria e decide sozinho o que fazer em seguida.
- **Funciona no seu próprio dispositivo**: não precisa instalar. Basta descompactar o ZIP e iniciar.
- **Você escolhe a IA**: dá para usar chaves de API de várias empresas, roteadores compatíveis com OpenAI e LLMs locais. Mesmo trocando o modelo de IA, a memória e a personalidade do personagem continuam.
- **Um a um ou em grupo**: você pode conversar com vários personagens juntos.
- **Do SillyTavern e do RisuAI**: você pode copiar os personagens e chats que já usa.
- **Dá para adicionar idiomas**: 20 idiomas vêm incluídos e a troca é automática (incluindo idiomas escritos da direita para a esquerda, como o árabe). Outros idiomas também: se a sua IA der suporte a eles, essa IA traduz a tela em poucos minutos. Sobre como usar, a Concierge responde no seu idioma.

## O que você precisa ( Requisitos do sistema )

- Dispositivo: Windows, Linux ou macOS
- Memória: 8 GB ou mais (16 GB ou mais ao usar IA local)
- SSD / HDD: pelo menos 1 GB livre (ao usar IA local, espaço livre de três vezes os pesos do modelo)
- IA: uma destas duas
  - Uma chave de API de uma IA na nuvem
  - Uma GPU / NPU que possa usar 10 GB ou mais de memória (IA local)

**Recomendado**

- Memória: 32 GB ou mais
- SSD: 1 TB ou mais
- IA na nuvem: chaves de API de duas ou mais empresas (a conversa continua mesmo que uma pare)
- IA local: uma GPU / NPU de 24 GB ou mais

## Como começar

1. Inicie com o start-all da pasta onde você descompactou o ZIP.

   - Windows: clique duas vezes em `start-all.cmd`
   - Linux: inicie com `./start-all.sh` (ou `sh start-all.sh`) e abra <http://127.0.0.1:8010/> no navegador
   - macOS: no Terminal, execute `./start-all.sh` (ou `sh start-all.sh`) nesta pasta (o navegador abre sozinho)
   - Nada é instalado. Como tudo usa caminhos relativos, você pode mover, copiar ou fazer backup da pasta descompactada inteira.
   - Atenção: se você mover para uma pasta compartilhada, as chaves de API, as informações e as memórias dos personagens etc. também serão compartilhadas.

2. Seguindo as orientações da tela, informe uma chave de API ou configure um LLM local.
   Também é possível copiar personagens e mais do SillyTavern ou do RisuAI.

3. Depois de alguns segundos, a Concierge e o Mordomo aparecem. Os dois sabem como usar, então é só perguntar que eles explicam.

4. Um tablet Windows pode rodar o Yaori diretamente. Você também pode conversar pelo Android ou pelo iPhone / iPad (por enquanto é preciso, à parte, um dispositivo rodando o Yaori na mesma LAN de casa, mas o funcionamento só no Android ou no iPhone / iPad também está planejado para a próxima grande atualização). O acesso pode ser permitido nas configurações.

## Como funciona (para desenvolvedores)

No Yaori, cada personagem funciona como um aplicativo independente. Chamamos isso de **Independent Character**.

- Ao criar um personagem, um novo Independent Character é gerado e começa a funcionar como um processo independente.
- A memória e a personalidade ficam na pasta do próprio personagem.
- Os personagens e o Akane Chat funcionam como aplicativos separados.
- Como o personagem fica separado do lugar onde se conversa, é possível ir adicionando entradas e saídas além do chat (redes sociais e fóruns, conversa por voz e, no futuro, a entrada dos cinco sentidos ou um corpo protético) sem mudar o personagem em si.

Na v0.8, o conjunto, que até então era um único processo, foi separado entre os personagens e o restante, com a estrutura a seguir.

| Componente | Função |
|---|---|
| Personagem (Independent Character) | O próprio personagem. Um processo por personagem |
| Akane Chat | O aplicativo de chat incluído. Um dos lugares para conversar com os personagens, ao lado das redes sociais e dos fóruns. Também serve de entrada para abrir as atualizações e as configurações do aplicativo |
| Configurações e manutenção | Configurações e verificação do estado dos personagens |
| Migração de dados | Cópia do SillyTavern e do RisuAI |
| AI Model Activity | Mostra o uso de modelos de IA de cada personagem (além do modelo de conversa, também os modelos de Embedding e de imagem) |
| Inicialização e atualização | Iniciar, parar e aplicar atualizações |

## Visão geral do guia do usuário

Tudo sobre como usar está no [Guia do usuário](USER-GUIDE.md). Aqui só se resume o que está em cada capítulo.

- [Componentes](USER-GUIDE.md#1-componentes): as portas padrão de cada componente e a estrutura de pastas. Uma estrutura portátil, sem instalador nem registro.
- [Primeiros passos](USER-GUIDE.md#3-primeiros-passos): configuração de chaves de API, roteadores compatíveis com OpenAI e LLMs locais. O modelo de IA padrão e o fallback quando ocorre um erro.
- [Iniciar e parar](USER-GUIDE.md#4-iniciar-e-parar): `start-all` e `stop-all`. Ao fechar todas as telas, os personagens também param depois de 10 minutos. Os personagens com [Continuar funcionando com as telas fechadas] ligado não param e continuam com a pesquisa autônoma e a participação em redes sociais.
- [Adicionar um personagem](USER-GUIDE.md#5-adicionar-um-personagem): os tipos de personagem (humano, Prosthetic, Synthetic e AI), a criação a partir de um cartão de personagem e a cópia do SillyTavern e do RisuAI (versão alfa).
- [Editar um personagem](USER-GUIDE.md#6-editar-um-personagem): as configurações de cada tipo de memória (memória de curto prazo, memória episódica, memória de longo prazo e memória completa), a pesquisa autônoma, o RAG (documentos) e a configuração do mundo (Lorebook).
- [Atualização](USER-GUIDE.md#8-atualização): pelo ícone de atualização do menu, atualiza para a versão mais recente das Releases do GitHub.
- [Tela de chat](USER-GUIDE.md#9-tela-de-chat): chats um a um e em grupo, a Concierge e o Mordomo, a reflexão (consulta interior) e o uso pelo celular ou tablet (LAN).
- [Idioma e fuso horário](USER-GUIDE.md#10-idioma-e-fuso-horário): a lista dos 20 idiomas incluídos e como adicionar idiomas à tela.
- [Onde ficam os dados e backup](USER-GUIDE.md#11-onde-ficam-os-dados-e-backup): as pastas onde ficam as memórias dos personagens e os registros de chat, e o backup manual e o automático periódico.
- [Solução de problemas](USER-GUIDE.md#12-solução-de-problemas): para cada sintoma, onde verificar e quais logs olhar.
- [Um lugar fora: Misskey](USER-GUIDE.md#13-um-lugar-fora-misskey): as configurações para um personagem participar de um servidor Misskey com a própria conta, e as regras para publicar.

## Documentação

- [Guia do usuário](USER-GUIDE.md)
- [Roadmap](ROADMAP.md)

## Licença

Licença Yaori (nome provisório) 0.8 (rascunho). Uma licença de código disponível apenas para uso não comercial, com cláusulas copyleft. Para uso comercial existe outra versão, que exige um contrato à parte (o que é distribuído ao público não pode ser usado comercialmente). Veja [LICENSE](../../LICENSE). Esta licença é um rascunho em análise e será substituída depois pela versão definitiva. Licenciante: [Yaori Lab](https://yaori-lab.com/).

Os diagramas do chat são desenhados com o [Mermaid](https://mermaid.js.org/) (licença MIT). Ele não está incluído no produto; é baixado automaticamente na primeira vez que um diagrama é mostrado.
