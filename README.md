# Oficina de RPG

Oficina independente para criar, editar, visualizar e compartilhar mapas de RPG.

## Abrir

Abra `index.html` em um servidor estático ou publique os arquivos desta pasta
em um serviço de hospedagem estática. `community.html` continua disponível
para links existentes.

## Importar uma sessão

Clique em **Importar campanha** e selecione `Uma Runa do Passado.rpg`.
Os dados importados podem ser editados e salvos no navegador.

## Recursos

- Sessões, capítulos, cartões conectados e retratos.
- Marcadores, gráficos de relacionamento e efeitos sonoros.
- Exportação de arquivos .rpg e links de compartilhamento.

Mantenha os arquivos HTML, CSS e JavaScript junto às pastas `audio` e `icons`.
As fontes dos sons estão em `audio/SOURCES.md`.

## Testes

Execute `node --test tests/community.test.cjs`.

## Enviar para jogadores

No editor, use **Exportar para jogadores** para baixar um arquivo .rpg
em modo de leitura. Ao importar, os jogadores podem explorar o mapa e os
relacionamentos. A Oficina não oferece edição dessa cópia. **Link para
jogadores** cria um link com o mesmo modo quando o tamanho permite.

**Exportar editável** e **Compartilhar** continuam disponíveis para o mestre.
As sessões indisponíveis e os detalhes dos cartões bloqueados são removidos
da cópia para jogadores. O arquivo .rpg é um arquivo de dados e pode ser
alterado manualmente fora da Oficina.

## Edição em uma área

A história permanece visível durante a edição. Use os botões de criação
rápida para adicionar sessões, capítulos, cartões, personagens e vínculos.
As demais seções podem ser expandidas no mesmo espaço.

## Construtor visual de blocos

Arraste um tipo da paleta para o mapa ou clique para criar um bloco.
Arraste os pontos laterais para ligar blocos. Também é possível selecionar
um ponto e depois o outro. Clique em uma linha para remover a conexão.
Use **Desfazer** e **Refazer** para alterações no mapa. O painel lateral
edita o bloco selecionado e a roda do mouse ajusta o zoom.
