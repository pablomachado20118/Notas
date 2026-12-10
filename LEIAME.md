# Meu Diário

Diário pessoal para o celular (PWA): sonho e resumo do dia, checklist, anotações e finanças,
com histórico em calendário e backup em arquivo JSON. Funciona offline e guarda tudo
**só no aparelho** (IndexedDB).

---

## 1. Testar no computador

Abra um terminal (PowerShell) **dentro da pasta do projeto** e rode:

```powershell
python -m http.server 8321
```

Depois abra no navegador: <http://localhost:8321>

> Por que precisa de um "servidor"? Abrir o `index.html` com dois cliques não funciona,
> porque o navegador bloqueia algumas funções (módulos JavaScript e service worker)
> em arquivos abertos direto do disco.

Dica: no Chrome, aperte `F12` e clique no ícone de celular (📱) para ver o app em
tamanho de celular. Para parar o servidor, aperte `Ctrl + C` no terminal.

---

## 2. Colocar no celular (GitHub Pages — grátis)

O Android só instala o app e ativa o modo offline se ele estiver num endereço **https**.
O GitHub Pages hospeda os *arquivos do app* de graça. **Seus textos nunca vão para lá** —
eles ficam só no celular.

### Privacidade (leia antes de publicar)

- No plano grátis, o GitHub Pages exige repositório **público**. Quem abrir o site
  também consegue ver o código (isso vale para qualquer site). Seus **textos** nunca
  vão para lá — ficam só no celular.
- **Use um nome discreto** para o repositório (ex.: `notas`), porque ele aparece no endereço.
- **Esconda seu e-mail nos commits**: no GitHub, *Settings → Emails* → marque
  *Keep my email addresses private* e copie o e-mail `...@users.noreply.github.com`.
  Na pasta do projeto, antes do primeiro commit:
  `git config user.email "SEU-NUMERO+usuario@users.noreply.github.com"`
- O `index.html` tem `<meta name="robots" content="noindex">`, que pede ao Google
  para não mostrar o app nas pesquisas.
- O arquivo vazio `.nojekyll` impede o GitHub de transformar este LEIAME numa página
  do site. **Não apague.**

### Uma vez só

1. Crie uma conta em <https://github.com> (se ainda não tiver).
2. Clique em **New repository** (botão verde / "+" no topo).
   - Nome: algo discreto, ex.: `notas`
   - Deixe **Public** e **sem README** (o repositório precisa começar vazio).
   - Clique em **Create repository**.
3. No PowerShell, dentro da pasta do projeto (troque `SEU-USUARIO` e `notas`):
   ```powershell
   Set-Content .gitignore ".claude/"
   git init
   git add .
   git commit -m "Primeira versão"
   git branch -M main
   git remote add origin https://github.com/SEU-USUARIO/notas.git
   git push -u origin main
   ```
4. Vá em **Settings → Pages**. Em *Source*, escolha **Deploy from a branch**,
   depois `main` e `/ (root)`, e clique **Save**.
5. Espere 1–2 minutos. O endereço será algo como:
   `https://SEU-USUARIO.github.io/notas/`

### No celular Android

1. Abra esse endereço no **Chrome**.
2. Toque no menu **⋮** → **Instalar app** (ou **Adicionar à tela inicial**).
3. Pronto: o ícone com o brasão aparece na tela inicial e o app abre em tela cheia, mesmo sem internet.

> ⚠️ Os dados ficam ligados ao **endereço** do app. Se um dia você mudar o endereço
> (renomear o repositório ou o usuário), o app novo começa vazio — use
> **Exportar** no antigo e **Importar** no novo.

---

## 3. Atualizar o app depois de mudar algo

1. Altere os arquivos.
2. Abra `sw.js` e aumente a versão em `const VERSAO = '1.0';`
   - mudança pequena (ajuste, correção): `1.0` → `1.1` → `1.2` ...
   - mudança grande (função nova importante): `2.0`

   **Sem isso, o celular continua usando a cópia antiga.** Esse é o único lugar
   onde a versão fica escrita; a tela de Ajustes mostra o mesmo número (em "Sobre").
3. Anote o que mudou na lista "Versões" abaixo.
4. No GitHub Desktop: escreva o resumo (ex.: "1.1 - botão maior"), **Commit to main**
   e **Push origin**.
5. Espere uns 10 minutos. No celular, abra o app com internet, feche de verdade
   (arraste para fora nos apps recentes) e abra de novo. Confira o número em
   Ajustes → Sobre. Se ainda aparecer o número antigo, a troca não tinha terminado:
   espere alguns segundos, feche e abra mais uma vez.

Quando o **ícone** do app muda, o Android pode levar alguns dias para trocar o da tela
inicial. É normal; não precisa fazer nada.

Seus dados **não** são apagados ao atualizar. **Nunca desinstale o app para atualizar**:
desinstalar apaga os dados.

### Versões

- **2.0**: nível de adaptação e mascotes. O carnotauro da tela Hoje muda com o checklist do dia,
  e o tubarão fica nas Finanças. Correção: um item arquivado e depois restaurado não conta
  mais como "não feito" nos dias em que esteve arquivado.
- **1.7**: imagem de fundo por tela e frases do dia (em Ajustes → Personalizar). Ao exportar o
  backup, dá para escolher se as imagens entram. O banco de dados passou para a versão 5
  (só ganhou duas gavetas novas).
- **1.6**: visual novo, sombrio e épico (preto, vermelho-sangue e metal), com textura de ferro,
  fonte Cinzel nos títulos e brasão próprio no topo e no ícone. O app fica sempre escuro.
- **1.5**: tela Hoje, com o resumo de tudo, que passa a ser a tela inicial. O Histórico foi
  para o topo, como um ícone de calendário.
- **1.4**: cronograma na aba Checklist, com modelos de dia, blocos de horário, modelo por
  dia da semana e troca só de um dia. O banco de dados passou para a versão 4 (só
  ganhou uma gaveta nova).
- **1.3**: área Finanças (ganhos, gastos, investimentos, parcelas do cartão, categorias e
  resumo do mês). Sonho e Meu dia agora ficam juntos na aba Diário. O banco de dados
  passou para a versão 3 (só ganhou duas gavetas novas).
- **1.2**: anotações rápidas. Botão "+" em todas as telas, lista de pendentes, concluir
  com "Desfazer" e opção de mandar a anotação para o checklist de um dia. O banco de
  dados passou para a versão 2 (só ganhou uma gaveta nova). Correção: o campo "Quantas
  vezes por dia?" não aparece mais em itens do tipo "Marcar".
- **1.1**: botão para excluir itens arquivados do checklist, escolhendo manter ou
  apagar o histórico do item. A versão passa a aparecer em Ajustes → Sobre.
- **1.0**: primeira versão. Sonho, checklist (com contadores), meu dia, histórico
  em calendário, backup em JSON e funcionamento offline.

---

## 4. Backup — importante!

Os dados ficam só no navegador do celular. Eles **somem** se você:
- desinstalar o app, ou
- limpar os dados do Chrome / do site.

Por isso, de vez em quando vá em **Ajustes (⚙) → Backup → Exportar**. O arquivo
`diario-backup-AAAA-MM-DD.json` vai para a pasta *Downloads*. No Android também aparece
**"Enviar backup para…"**, que permite salvar direto no Google Drive ou mandar por e-mail.

Se você usa imagens de fundo, o app pergunta se elas entram no backup e mostra o tamanho
de cada opção. Importar um backup sem imagens mantém as que estão no aparelho.

O arquivo é texto comum: quem abrir consegue ler seu diário e suas finanças. Guarde
num lugar só seu.

Para restaurar: **Ajustes → Importar** e escolha o arquivo. Isso **substitui** tudo
o que está no aparelho (o app pede confirmação antes).

A tela de Ajustes mostra a data do último backup e se o armazenamento está
"protegido" (o Android não apaga sozinho quando falta espaço — costuma ser ativado
depois de instalar o app).

---

## 5. Como o app funciona por dentro

```
Meu-diario/
├── index.html            ← a única página; o JavaScript troca as telas dentro dela
├── manifest.json         ← nome, ícone e cores (permite "instalar" no Android)
├── sw.js                 ← service worker: guarda os arquivos para funcionar offline
├── css/estilo.css        ← todo o visual (as cores ficam no começo, com nomes)
├── fontes/               ← Cinzel, a fonte dos títulos, e a licença dela (OFL, livre)
├── imagens/              ← textura de ferro do fundo e os mascotes (SVG)
├── js/
│   ├── app.js            ← ponto de partida: abas, inicialização, virada do dia
│   ├── db.js             ← salvar e ler no IndexedDB
│   ├── datas.js          ← funções de data ("hoje", formatar, calendário)
│   ├── ui.js             ← ferramentas de tela: criar elementos, avisos, vibração
│   ├── backup.js         ← exportar e importar JSON
│   ├── dinheiro.js       ← regras das finanças: centavos, parcelas e somas
│   ├── frases.js         ← regra que escolhe a frase de cada dia
│   ├── fundo.js          ← prepara a foto escolhida e mostra como fundo
│   ├── nivel.js          ← regras do nível de adaptação e das fases do carnotauro
│   ├── horarios.js       ← regras do cronograma: blocos, modelo do dia, bloco atual
│   └── telas/
│       ├── hoje.js       ← tela inicial: resumo de tudo em cards (só lê os dados)
│       ├── texto.js      ← editor do Sonho e do Meu dia (salva sozinho)
│       ├── checklist.js  ← itens do dia (marcar e contador)
│       ├── historico.js  ← calendário + dia escolhido
│       ├── anotacoes.js  ← anotações rápidas e itens com data marcada
│       ├── financas.js   ← resumo do mês, lançamentos e categorias
│       ├── cronograma.js ← linha do tempo do dia
│       ├── modelos.js    ← criar e editar os modelos do cronograma
│       ├── frases.js     ← cadastrar as frases do dia
│       ├── fundos.js     ← escolher e remover as imagens de fundo
│       └── ajustes.js    ← cadastro de itens, hora da virada, backup
└── icones/               ← brasão do app (SVG) e ícones do Android (PNG 192 e 512)
```

### Onde os dados ficam (IndexedDB, banco `meu-diario`)

| Gaveta   | O que guarda | Exemplo |
|----------|--------------|---------|
| `itens`  | Itens do checklist cadastrados | `{ nome: "Beber água", tipo: "contador", meta: 3 }` |
| `dias`   | Um registro por dia | `{ data: "2026-12-07", sonho: "...", meuDia: "...", checklist: { idDoItem: { valor: 2, meta: 3 } } }` |
| `anotacoes` | Anotações rápidas pendentes | `{ texto: "ver a prova", criadaEm: "..." }` |
| `lancamentos` | Ganhos, gastos e investimentos | `{ tipo: "gasto", centavos: 1250, data: "2026-12-09", pagamento: "pix" }` |
| `categorias` | Categorias dos gastos | `{ nome: "Comida", ordem: 0 }` |
| `modelos` | Modelos de dia do cronograma | `{ nome: "Dia de semana", dias: [1,2,3,4,5], blocos: [...] }` |
| `frases` | Frases do dia | `{ texto: "...", autor: "..." }` |
| `fundos` | Imagens de fundo, uma por tela | `{ tela: "hoje", imagem: (arquivo), escurecer: 0.7 }` |
| `config` | Ajustes | `{ chave: "horaVirada", valor: 4 }` |

- **O checklist "zera" todo dia** porque as marcações ficam no registro *do dia*;
  um dia novo simplesmente ainda não tem marcações.
- **Itens removidos são arquivados**, não apagados, para o histórico continuar
  mostrando o nome certo. Dá para restaurar em Ajustes.
- **Itens arquivados podem ser excluídos** de dois jeitos: *mantendo o histórico* (o
  cadastro fica escondido, com a marca `excluidoEm`, só para o histórico saber o nome)
  ou *apagando o histórico* (o cadastro e as marcações somem de todos os dias).
- **Uma anotação mandada para um dia** vira um item com `dataUnica`: ele só aparece no
  checklist daquele dia. Enquanto não for feito, fica também em *Anotações → Com data marcada*.
- **O dia vira às 4h** (dá para mudar em Ajustes). Escrever à 0h30 ainda conta para o
  dia anterior.
- **Dinheiro é guardado em centavos**, como número inteiro: R$ 12,50 vira `1250`.
- **Cada parcela do cartão é um lançamento próprio**, no mês em que ela cai. O código em
  `compra` liga as parcelas da mesma compra.
- **O cronograma do passado não muda**: ao marcar um bloco, o dia guarda uma cópia dos
  blocos (campo `cronograma`). Editar ou excluir o modelo depois só vale de hoje em diante.
- **O nível de adaptação** é recalculado do histórico, nada é guardado: dia com todos os itens
  feitos vale +1 nível, dia falhado tira 30% de um nível, e dia sem itens não conta.
- **O carnotauro** segue o checklist de hoje: filhote (0 a 33%), jovem (34 a 66%), adulto
  (67 a 99%) e furioso (100%).
- **O app abre sempre na tela Hoje.** Ela usa as mesmas contas das outras telas, então os
  números são sempre iguais.

### Para ver os dados no PC

No Chrome: `F12` → aba **Application** → **IndexedDB** → `meu-diario`.
