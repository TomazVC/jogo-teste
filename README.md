# Arena dos Elementos — protótipo

Jogo de luta 1x1 em 3D low poly, no navegador. Escolha uma das 4 nações e duele controlando o seu elemento.
O vencedor é quem ganhar **2 rounds**.

| Nação | Elemento | Estilo |
|---|---|---|
| Clã da Brasa | Fogo | Agressivo, explosões de perto |
| Povo da Maré | Água | Controle à distância, gelo que deixa lento e onda que cura |
| Guardiões da Rocha | Terra | Tanque: muralha, terremoto que atordoa, pedras pesadas |
| Nômades do Vento | Ar | Rápido: rajada que empurra longe, ciclone que puxa |

## Como rodar (precisa do Node.js 20 ou mais novo)

Instalar (só na primeira vez):

```powershell
npm install
```

**Jogar** (compila e abre o servidor; depois acesse http://localhost:2567):

```powershell
npm run jogar
```

**Jogar com amigos na mesma rede Wi-Fi/cabo:** com o `npm run jogar` rodando, eles abrem no navegador o endereço
"Na rede local" que aparece no terminal (ex.: `http://192.168.15.27:2567`). Se não abrir, libere o Node.js no Firewall do Windows.

**Modo desenvolvimento** (recarrega sozinho ao editar o código; acesse http://localhost:5173):

```powershell
npm run dev
```

## Publicar na internet (link para jogar de qualquer lugar, grátis)

O projeto já vem pronto para o [Render](https://render.com), que tem plano gratuito e suporta o multiplayer:

1. Crie uma conta no Render entrando com o GitHub.
2. Clique em **New → Blueprint** e escolha o repositório `jogo-teste`. Ele lê o `render.yaml` sozinho.
3. Confirme. Em uns 3 minutos o jogo fica no ar em `https://arena-dos-elementos.onrender.com`
   (ou um nome parecido, se esse já existir).

Cada `git push` no GitHub atualiza o jogo automaticamente. No plano grátis o servidor "dorme" depois de 15 minutos
sem ninguém jogando; o primeiro acesso depois disso demora uns 50 segundos para acordar.

### Ranking permanente (banco de dados grátis)

Sem banco, o ranking fica num arquivo que o Render **apaga quando o servidor dorme ou é atualizado**.
Para guardar para sempre, use um Postgres grátis do [Neon](https://neon.tech):

1. Crie uma conta no Neon (dá para entrar com o GitHub) e crie um projeto. O nome e a região não importam muito; escolha uma região nos EUA, perto do Render.
2. Copie a **connection string** (começa com `postgresql://...`).
3. No Render, abra o serviço `arena-dos-elementos` → **Environment** → **Add Environment Variable**:
   nome `DATABASE_URL`, valor = a connection string. Salve; o Render reinicia sozinho.

As tabelas são criadas automaticamente na primeira vez. O log do servidor mostra `Ranking salvo em: Postgres` quando deu certo.

## Modos

- **Treinar contra Bot** — você contra a IA. Escolha a dificuldade (Fácil, Normal, Difícil) e a nação do bot.
- **Jogar Online**
  - *Partida rápida*: entra na fila e pega o próximo jogador disponível.
  - *Criar sala privada*: gera um código curto (ex.: `K7MPQ`) e um **link de convite**. Seu amigo abre o link,
    escolhe a nação e clica em "Entrar".
  - No fim da partida, os dois podem pedir revanche.
- **Ranking e partidas** — os melhores jogadores online (pontuação estilo Elo: todos começam com 1000, vencer alguém
  mais forte vale mais; abandonar no meio conta como derrota) e o seu histórico (online e treino).
  Seu "login" é um id anônimo salvo no navegador: trocar de navegador/PC começa um jogador novo.

## Controles

| Ação | Tecla |
|---|---|
| Mover | W A S D |
| Mirar | Mouse |
| Ataque básico | Botão esquerdo (segure para repetir) |
| Golpe pesado | Botão direito |
| Especial | Q ou E |
| Esquiva (fica invulnerável por um instante) | Espaço ou Shift |
| Pausar (só no treino) | Esc |

Dicas: os golpes fortes mostram um aviso no chão antes de sair, então dá para esquivar. Projéteis que se chocam se anulam
(as pedras da Terra vencem esse choque). Os pilares da arena bloqueiam tiros.

## Estrutura do código

- `shared/` — regras do jogo (simulação determinística), nações/habilidades e a IA do bot. Usado pelo servidor e pelo modo treino.
- `server/` — servidor multiplayer (Colyseus). O servidor é a autoridade: roda a luta a 60 Hz e envia o estado aos jogadores.
- `client/` — o jogo no navegador (Three.js): cenário, personagens e animações procedurais, efeitos, sons sintetizados, HUD e menus.
- Para ajustar balanceamento (dano, recarga, vida, velocidade), edite `shared/nations.js`.

Tudo é gratuito e de código aberto: Three.js, Colyseus, Vite. Não há arquivos de modelo 3D nem de áudio;
tudo é gerado por código.
