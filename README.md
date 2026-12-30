# Vivaro

Aplicação web de gerenciamento, controle e finalização de tarefas pessoais e profissionais, com Kanban e priorização por matriz de Eisenhower.

## Publicar no Netlify (arrastar e soltar o zip)

1. Extraia o conteúdo deste .zip em uma pasta no seu computador.
2. Acesse https://app.netlify.com e faça login.
3. **Não** arraste a pasta extraída direto — o Netlify precisa primeiro rodar o build. Duas formas simples:

### Opção A — Netlify puxa de um repositório Git (recomendado)
1. Suba a pasta extraída para um repositório no GitHub/GitLab.
2. No Netlify: **Add new site → Import an existing project**, conecte o repositório.
3. O Netlify detecta automaticamente `npm run build` e a pasta `dist` (já configurado em `netlify.toml`).
4. Clique em Deploy.

### Opção B — Build local e arrastar a pasta `dist`
1. No terminal, dentro da pasta do projeto:
   ```
   npm install
   npm run build
   ```
2. Isso gera uma pasta `dist/`.
3. No Netlify, vá em **Add new site → Deploy manually** e arraste a pasta `dist` (não a raiz do projeto).

## Rodar localmente

```
npm install
npm run dev
```

## Funcionalidades

- Categorias Pessoal / Profissional, matriz de Eisenhower, 5 estados de tarefa
- 5 visões: Dashboard, Kanban, Lista, Calendário e Timeline
- Recorrência inteligente: todo dia, todo dia útil, semanalmente (dias específicos), a cada X dias, mensal (mesmo dia), último dia útil do mês, primeiro dia do mês, e "a cada X dias após concluir"
- Subtarefas com barra de progresso (`3/5 concluídas · 60%`)
- Anexos clicáveis: fotos, imagens, PDF/documentos, links, notas e localização
- Responsável, observadores e comentários por tarefa (colaboração local, pronta para evoluir para multiusuário)
- Criação de tarefa por voz (botão de microfone) com interpretação de data/hora em português
- Exportação para Google Agenda e backup local (.json)

## Observações

- Os dados (incluindo anexos) ficam salvos no `localStorage` do navegador — locais a cada dispositivo/navegador. Use a tela **Backup** para exportar/importar um `.json` e migrar entre dispositivos.
- O botão "Exportar para Google Agenda" abre uma nova aba com o evento pré-preenchido — a confirmação final é manual (sem integração OAuth automática).
- A criação por voz usa a Web Speech API do navegador (funciona melhor no Google Chrome, requer permissão de microfone e HTTPS). A transcrição é interpretada por um analisador de datas/horas em português (ex.: "amanhã às 10", "segunda-feira", "daqui a 3 dias") — sempre revise os campos antes de salvar.
- Responsável/observadores/comentários funcionam localmente (sem contas de usuário reais); a estrutura de dados já está pronta para, no futuro, virar colaboração multiusuário de verdade com um backend.
- Recorrência gera a próxima ocorrência automaticamente quando a tarefa atual é marcada como "Concluído".

## Assistente de IA (perguntar sobre tarefas)

O botão "IA" no topo abre um chat onde você pode perguntar coisas como "o que tenho pra fazer essa semana?", pedir ajuda de verdade para resolver uma tarefa (ex.: "como resolvo a tarefa X", usando conhecimento geral, não só os dados salvos), ou pedir para ele **agir por você**: "cria uma tarefa pra amanhã às 10 sobre X", "marca a tarefa Y como concluída", "muda o prazo da tarefa Z pra sexta", "exclui a tarefa W". A IA executa a ação de verdade (cria/edita/conclui/exclui a tarefa) e confirma no chat o que fez. Usa a API gratuita do Google Gemini, chamada diretamente do navegador (sem servidor/backend).

**Configuração (uma vez só):**
1. Acesse `aistudio.google.com`, entre com uma conta Google e gere uma chave de API gratuita (não pede cartão de crédito).
2. **Restrinja a chave por domínio** (importante, para ninguém mais conseguir usá-la): acesse `console.cloud.google.com` → APIs & Services → Credentials → edite a chave → em "Restrições de aplicativo" escolha "Referenciadores HTTP (sites)" e adicione o domínio do seu site publicado no Netlify (ex.: `https://seu-site.netlify.app/*`).
3. No Netlify: **Site settings → Environment variables → Add a variable** → nome `VITE_GEMINI_API_KEY`, valor a chave gerada.
4. Dispare um novo deploy (Netlify → Deploys → Trigger deploy) para a chave ser incluída no build.

Para testar localmente, copie `.env.example` para `.env.local` e preencha com sua chave — esse arquivo não é enviado ao Git.

**Sobre a segurança:** como o Vivaro é um site estático, a chave fica embutida no JavaScript compilado do site (não no código-fonte enviado ao GitHub). A restrição por domínio é a proteção recomendada pelo próprio Google para esse cenário — impede que a chave seja usada em outro site, mesmo que alguém a encontre no navegador. Como é conta gratuita sem cobrança, o pior cenário é sua cota diária gratuita ser consumida por terceiros, sem risco financeiro.

**Limite gratuito:** até 1.500 perguntas por dia no modelo usado (`gemini-2.5-flash`) — mais que suficiente para uso pessoal.

## Notificações de lembrete

- Ao abrir o app, ele pede permissão para enviar notificações do navegador. É preciso clicar em "Ativar" no aviso que aparece no topo (ou permitir quando o navegador perguntar).
- **Instale o Vivaro no celular para receber os lembretes em formato de notificação de verdade:** o app agora é um PWA (Progressive Web App) instalável. Um banner aparece no topo oferecendo a instalação:
  - **Android/Chrome:** toque em "Instalar" no banner (ou no menu do navegador, em "Instalar app"/"Adicionar à tela inicial").
  - **iPhone/Safari:** toque no ícone de Compartilhar e depois em "Adicionar à Tela de Início".
  - Depois de instalado, o Vivaro ganha um ícone próprio na tela do celular e as notificações passam a se comportar como as de um app normal.
- **Importante:** como o Vivaro não tem servidor por trás (é um site estático), os lembretes só disparam **enquanto o app estiver aberto ou tiver sido usado recentemente em segundo plano**. Se o sistema encerrar o app por completo (ex.: depois de muito tempo sem uso, ou reinício do celular), a checagem para até você abrir o app de novo. Não é um push notification real de servidor — para isso, seria necessário adicionar um backend (ver observação abaixo).
- Mesmo sem a permissão do navegador concedida, os lembretes também aparecem como um aviso dentro do próprio app (canto inferior direito), enquanto o app estiver aberto.
- Se as notificações não aparecerem: (1) confira se a permissão foi concedida; (2) confira se as notificações do site/app não estão bloqueadas nas configurações do celular; (3) confira se a tarefa tem prazo (data/hora) definido — sem prazo, o lembrete não tem uma hora de referência para disparar.

---

## APK Android (notificações nativas, alarmes e despertador)

O mesmo código gera duas versões: o site (ptisp, `npm run build`) e o APK (GitHub Actions).

### Gerar o APK
1. No GitHub, em **Settings → Secrets and variables → Actions → New repository secret**, crie `GEMINI_API_KEY` com a sua chave do Gemini (uma só vez).
2. Envie as alterações para o GitHub (`git push`).
3. Separador **Actions → Gerar APK do Vivaro → Run workflow**.
4. Quando terminar (±6–10 min), abra a execução e descarregue **vivaro-apk** (zip com `vivaro.apk`).
5. Instale o `vivaro.apk` no telemóvel (permita "instalar de fontes desconhecidas"). As versões seguintes instalam por cima, sem desinstalar, porque a assinatura é fixa (`native/vivaro-debug.keystore`).

### O que o APK faz a mais que o site
- Lembretes nativos com alarme exato (funcionam com a app fechada e ecrã bloqueado) e reagendados após reiniciar o telemóvel.
- Botões na notificação: **Adiar 10 min**, **Adiar 1 h**, **Concluir**.
- Por tarefa: **Despertador** (som de alarme que repete até dispensar) e opção de criar também um alarme na app Relógio.
- Serviço discreto em segundo plano, ecrã ⚙ "Lembretes e alarmes" (permissões, bateria, testes).
- Voz nativa (microfone) e exportação de backup pela folha de partilha.

### Notas
- Os dados do APK são independentes dos do site: use **Backup** para os passar de um para o outro.
- O Android pode exigir que desative a otimização de bateria do Vivaro (o ecrã ⚙ leva-o lá).

### Menu de módulos, Saúde e idiomas (v1.2)
- Menu fixo no rodapé com scroll horizontal (Tarefas, Saúde). Para acrescentar um módulo, adicione uma linha em `MODULES` no `App.jsx`.
- Saúde → Hidratação: botão ligar/desligar, dias da semana, início e fim dos alertas, frequência, meta diária e 3 quantidades rápidas (200/300/400 ml). No APK o próprio Android repete os lembretes (sem limite de dias) e cada notificação traz uma curiosidade diferente sobre hidratação, com botões de quantidade.
- Definições (⚙): idioma (EN, PT, ES, DE, FR, JA, ZH, SV, NL, PL, RU). Textos em `src/i18n.js`.

## v1.4.0 — Finanças
- Novo módulo **Finanças** (menu inferior): contas, cartões (limite, fecho, vencimento), receitas/despesas/transferências, parcelamentos, recorrências, categorias e subcategorias, tetos mensais, metas (cofrinhos) e fluxo de caixa futuro. Valores em centavos.
- Backup unificado v4 (`tasks` + `health` + `finance`), restauro por junção de ids.
- Botão "Adicionar" da hidratação alinhado; assistente de IA mais rápido (raciocínio mínimo, modelo em cache, contexto reduzido).
- Documentação: `FINANCAS-SQLITE.md` (+ `docs/financas-schema.sql`).

## v1.5.0 — Novos submódulos de Saúde
Medicamentos (alertas diários com alarme, histórico de tomas, stock com aviso e despesa em Finanças), Consultas e exames (validade, renovação, anexos), Biometria (gráficos e IMC), Sono (cruza com tarefas concluídas), Humor, Pausas e respiração, Atividade física, Refeições e jejum. Tudo entra no backup (campo `health`).

## v1.6.0 — Objetivos (Goal-Backward Planning)
Módulo **Objetivos**: objetivo final → processos → ações, "Estruturar com IA" (Gemini com saída JSON estruturada), pré-visualização editável, acordeão com progresso e criação de tarefas a partir das ações. Backup v5 (`goals`). Ver `OBJETIVOS-IA.md`.

## v1.7.0 — Ecossistema (Cross-Module Bridge)
Ações dos Objetivos podem trazer ligações propostas pela IA (hidratação, cardápio de 30 dias, despesas/orçamento/cofrinho, tarefas repetidas), validadas por lista branca e aplicadas em cadeia ao guardar. "Estruturar tarefa com IA" no editor de tarefas. Ver `ECOSSISTEMA.md`.

## v1.7.1
Objetivos: layout móvel reorganizado (ações, chips e botões empilhados). "Estruturar tarefa com IA" em streaming (subtarefas aparecem à medida que chegam). Cardápio com quantidades por ingrediente, gerado em blocos paralelos; planos antigos podem ser regenerados.

## v1.7.2
Correções: botão Salvar do editor de tarefas (ficava por baixo do menu inferior), campo de comentários responsivo, e sincronização idempotente das tarefas de medicamentos/consultas (guardar de novo não duplica lembretes; remove duplicados antigos).

## v1.7.3 — Atualizações do APK por cima
`versionCode` sobe a cada build (100 + nº da execução do workflow) e `versionName` vem do package.json. O workflow mostra no fim a versão e a impressão digital (SHA-256) da assinatura. Opcional: guardar a keystore no secret `DEBUG_KEYSTORE_BASE64`.

## v1.8.0 — Segurança, ecrã «Hoje», qualidade

**Segurança e dados**
- Gravação com aviso: se o armazenamento falhar/encher aparece um banner vermelho (antes falhava em silêncio). Pede também armazenamento persistente ao navegador.
- Lembrete de backup (nunca / ≥ 7 dias), **backup cifrado** (AES‑GCM + PBKDF2, palavra‑passe só sua) e importação de backups cifrados.
- **Bloqueio por PIN** (4–8 dígitos, guardado só como hash PBKDF2): bloqueia ao abrir e após 1 min em segundo plano. *Não é biometria* (exigiria um plugin nativo).
- Interruptor **IA ligada/desligada** (Backup → Segurança e privacidade) e aviso do que é enviado à Google.
- **Proxy do Gemini opcional** (`AI_PROXY_URL`): a chave deixa de ir no APK. Exemplos em `docs/proxy/` e `SUPABASE-PLAN.md`.
- `ErrorBoundary` (nunca mais ecrã branco, com «Exportar dados»), `schemaVersion` + snapshot antes de migrar (`vivaro:premigrate`).

**Produto**
- Novo módulo **Hoje** (ecrã inicial): tarefas do dia por prioridade, medicação por tomar, água, ações de objetivos, alertas de orçamento (≥ 80 %), faturas a vencer, **plano do dia** e **revisão da semana** por IA.
- Concluir o lembrete de um medicamento **regista a toma e desconta o stock** (e desfaz se reabrir). Idempotente.
- Objetivos com **medição automática**: peso (Biometria) ou meta de poupança (Finanças).
- Finanças: despesas por categoria + comparação com o mês anterior, **importação de extrato CSV** (sem duplicados) e **leitura de recibo por foto** (Gemini) que preenche a transação.

**Qualidade**
- `npm test` (22 testes, `node:test`, sem dependências) corre no workflow antes do build; `npm run check:i18n` lista textos sem tradução.
- `alert/confirm` substituídos por diálogos da app; `aria-label` nos botões só com ícone; EN/ES para os textos novos (outras línguas usam inglês).
- O workflow publica o APK numa **Release do GitHub** (descarregável direto no telemóvel). Requer *Settings → Actions → General → Workflow permissions → Read and write*.

**Não incluído (precisa de si ou de plugins):** desbloqueio por impressão digital, Health Connect, widgets, sincronização Supabase real (esquema pronto), divisão do `App.jsx`, restrição da chave no Google Cloud.

## v1.9.0 — Menos IA, mais comandos locais

Objetivo: gastar menos com o Gemini e responder mais depressa. Estas funções agora funcionam **no telemóvel, sem IA e sem quota**:
- **Cardápio local:** biblioteca de 51 refeições com ingredientes e quantidades; calorias e etiquetas (vegetariano, vegano, sem glúten/lactose/peixe/ovos) calculadas a partir dos ingredientes. Monta 7/14/30 dias à meta de calorias (±10%), sem repetir refeições seguidas. A IA só entra se escrever um pedido livre ("Personalizar com IA") ou o objetivo pedir algo que a biblioteca não entende.
- **Categorias que aprendem:** ao guardar uma despesa, o Vivaro memoriza descrição → categoria (a última escolha vence). Já traz regras para comerciantes comuns (Continente, Galp, Netflix, EDP…). Aplica-se ao escrever a descrição e à importação CSV.
- **Captura rápida** (ecrã Hoje): «pagar renda amanhã às 10h», «reunião com cliente sexta 14h30», «gastei 12,50 café», «recebi 1200 salário», «bebi 300 ml», «regar as plantas todos os dias às 8h». Também `/tarefa`, `/despesa`, `/receita`, `/agua`. Mostra o que percebeu e só grava ao confirmar.
- **Plano do dia e revisão da semana locais:** agenda calculada (medicação e prazos com hora ficam onde estão, o resto em blocos por prioridade, a evitar o almoço e depois das 20h) e resumo semanal (tarefas, atrasos, medicação, água, despesas). «Melhorar com IA» é opcional.
- **Cache de IA** (3 dias, 40 entradas): o mesmo pedido não gasta nova chamada. **Contador** de chamadas de IA por dia em Backup e segurança.
- `npm test`: 44 testes (parser, planeamento de refeições, categorias, plano do dia, cache).

Limites: a biblioteca de refeições e os nomes dos ingredientes estão só em português; o parser de captura rápida só entende português.

## v1.10.0 — Menos IA, mais assistente local
- **Contadores por função**: Backup e segurança → «Uso de IA» mostra chamadas à IA por função, quantas coisas foram resolvidas sem IA e a percentagem local.
- **Assistente local**: o chat responde primeiro com os seus dados (tarefas de hoje/amanhã/semana, em atraso, urgentes, gastos por período e categoria, saldo, orçamentos, faturas, água, tomas, peso, objetivos), cria tarefas («cria tarefa …»), conclui («conclui …») e responde a perguntas frequentes da app. Só vai à IA se não perceber.
- **Modelos de tarefa**: 13 modelos incluídos (viagem, IRS, consulta…) aplicados sem IA. Quando a IA estrutura uma tarefa nova, o Vivaro **guarda o resultado como modelo** e da próxima vez já não precisa da IA (máx. 60; pode limpar).
- **Hábitos**: hora habitual aplicada na captura rápida (≥2 ocorrências), sugestão de pagamento mensal recorrente e de tarefa recorrente no ecrã Hoje.
- `src/fuzzy.js`: correspondência leve por sinónimos/radicais (sem modelo). **Não são embeddings reais**.

## v1.11.0 — Embeddings no telemóvel, Health Connect e armazenamento duradouro (só APK)
- **Embeddings (MediaPipe Text Embedder)**: plugin `native/extras/EmbedderPlugin.java`. O workflow descarrega o modelo (por omissão o Universal Sentence Encoder) para `assets/embedder_model.tflite`. Usado nos modelos de tarefa («Aplicar modelo») e em «conclui …» no assistente quando a correspondência leve falha. Ver «Testar qualidade em português» em Backup e segurança. Outro modelo: variável de repositório `EMBED_MODEL_URL`.
- **Health Connect** (só leitura): peso → Biometria, sono → Sono, passos → cartão. Plugin `native/extras/HealthConnectPlugin.kt`. Exige Android 8+ (minSdk 26).
- **Armazenamento duradouro**: `src/durable.js` copia tudo (a cada 60 s se houver mudanças, ao esconder a app e ao fechar) para a pasta privada da app + 7 cópias diárias, e restaura sozinho no arranque se o localStorage do WebView estiver vazio. Não substitui o backup para fora do telemóvel.
- **Plano B no GitHub Actions**: se a compilação com os extras falhar, o workflow gera o APK sem eles (como na v1.10), em vez de ficar sem versão.
- **Não testado aqui** (sem Android SDK nem rede): compilação Kotlin/Gradle, MediaPipe, Health Connect e a qualidade do modelo em português.

## v1.12.0
- Cabeçalho simplificado: o botão «Minha conta» (👤) reúne Aparência (tema), Definições, Backup e segurança e Sobre. Saem do cabeçalho o interruptor de tema, o backup e as definições.

## v1.12.1
- Workflow: planos B por camadas (Health Connect / embeddings / nenhum) e o erro de cada compilação aparece no **resumo da execução** (página da execução no GitHub → Summary). Variáveis opcionais VIVARO_HC_VERSION e VIVARO_MEDIAPIPE_VERSION.

## v1.13.0 — Sincronização por QR (telemóvel ⇄ computador) com Cloudflare
- **Motor** (`src/sync/`): junção por item (cada tarefa/transação/registo tem data de alteração; ganha a mais recente; apagar = lápide), cifra de ponta a ponta (AES-GCM; emparelhamento ECDH P-256 com código de verificação de 6 dígitos), anexos grandes ficam locais.
- **Servidor** (`server/sync/`): Worker + Durable Object da Cloudflare; guarda só blocos cifrados. Publicação pelo workflow «Publicar servidor de sincronização» (ver `server/sync/LEIA-ME.md`).
- **QR**: gerador próprio (`src/sync/qr.js`, validado com um descodificador independente). No telemóvel, leitor de QR do Google (Play Services) como extra nativo `qr`; sem ele, escreve-se o código.
- **UI**: Minha conta → Sincronização.
- **Não testado** (sem Cloudflare nem Android reais aqui): publicação do Worker, WebSocket em produção, leitor de QR nativo, câmara, e o uso real com dados grandes.

## v1.13.1
- Compilação com Health Connect: sobe `compileSdk` para 36, o Android Gradle Plugin para 8.9.1 e (se preciso) o Gradle para 8.11.1, só quando o Health Connect entra no APK. Variáveis opcionais VIVARO_COMPILE_SDK / VIVARO_AGP_VERSION. O resumo de erros passa a incluir as linhas «Dependency … requires».

## v1.13.2
- Corrige o erro de compilação do Health Connect: o método `requestPermissions` do plugin colidia com o da classe Plugin do Capacitor; passou a `requestHealth`.
