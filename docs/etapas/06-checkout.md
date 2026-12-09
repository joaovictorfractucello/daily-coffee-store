# Etapa 6 — Checkout e pagamento

> Local no repositório: `docs/etapas/06-checkout.md`
> Status: **em validação** (código em produção desde 09/12/2026; o Pix foi validado de ponta a ponta, faltam cartão, tempo esgotado e o staging)

---

# Parte 1 — Plano

## Objetivo

Fechar o fluxo de compra: **checkout → pedido → pagamento → pedido pago → histórico**. O cliente escolhe entre entrega e retirada, paga com Pix ou cartão pelo Asaas (sandbox) e acompanha o pedido na conta.

## Escopo

- Modelo de pedidos e pagamentos (`Order`, `OrderItem`, `OrderStatusHistory`, `Payment`, `WebhookEvent`), além de `phone` e `asaasCustomerId` no `User`
- Asaas atrás da interface `PaymentGateway`: cliente, cobrança, QR do Pix, remoção e confirmação no sandbox
- Máquina de estados do pedido (tabela completa do SPEC §2, incluindo as transições do admin, usadas na Etapa 7)
- Criar pedido, listar e ver pedidos (sempre do próprio usuário)
- Tela de pagamento no checkout, com prazo de 5 minutos e confirmação animada
- Webhook do Asaas: autenticado, idempotente e a única fonte do status `PAID`
- Botão "Simular pagamento" no Pix, **só no sandbox**, para a demo funcionar sem ninguém da loja agir
- Telas: `/finalizar` (checkout), `/finalizar/[code]` (pagamento), `/conta/pedidos` e `/conta/pedidos/[code]`; "Pedidos" deixa de ser "Em breve" no menu da conta e na barra de baixo
- "Finalizar pedido" (carrinho) e "Comprar agora" (produto) levam para `/finalizar`

## Fora do escopo

- E-mails de pedido: Etapa 8
- Mudança de status pelo admin: Etapa 7 (a máquina de estados já sai pronta)
- Estorno e cancelamento de pedido pago
- Horário de funcionamento (pedido com a loja fechada) e estoque: discutir se fizer sentido

## Decisões

| Decisão | Motivo |
|---|---|
| Asaas **sandbox em todos os ambientes**, inclusive produção ([ADR 013](../adr/013-pagamento-asaas-fatura-e-webhook.md)) | Projeto de portfólio: o fluxo é real, mas nenhuma cobrança é de verdade |
| **Uma conta sandbox** para local, staging e produção, cada ambiente com o próprio webhook | Menos configuração. Todo evento chega em todos os webhooks: o servidor ignora a cobrança que não está no seu banco |
| Cartão na **página do Asaas** (`invoiceUrl`), com o logo e as cores da loja | O Asaas não oferece campos de cartão em iframe; capturar o cartão no nosso site faria ele passar pelo servidor (PCI SAQ-D). Se a página ficar feia, revemos |
| Pagamento numa **tela do checkout** (`/finalizar/[code]`), que vira a confirmação animada | Fecha a compra sem passar pela conta; por ter endereço próprio, sobrevive à troca para o app do banco e à recarga |
| **Carrinho só esvazia na confirmação**, com um marcador do pedido no navegador | Desistir ou falhar o cartão não faz a pessoa perder o carrinho |
| **Prazo de 5 minutos**, calculado de `createdAt` (sem coluna nova) e aplicado quando o pedido é consultado ou outro é criado | Modelo dos apps de delivery, sem agendador (atalho descrito no SPEC §7) |
| **Um pedido aguardando por pessoa:** pagar de novo cancela o anterior | Nunca duas cobranças pagáveis da mesma compra. Limite conhecido: dois envios no mesmo instante, em abas diferentes, criam dois; cada um vence em 5 min |
| **Cobrança criada no Asaas antes de gravar o pedido** | Se o Asaas falhar, nada é gravado e o carrinho continua. Não existe pedido sem cobrança, que nenhum evento cancelaria |
| `checkoutKey` por checkout, única por pessoa | Clique duplo em "Pagar" não cria dois pedidos |
| No máximo **uma tentativa pendente** por pedido (`openSlot` com índice único) | Garantia no banco de que um pedido nunca tem duas cobranças pagáveis |
| Webhook: token comparado por hash e `timingSafeEqual`; **um token por ambiente** | Token de outro tamanho não derruba a rota (401, não 500); token vazado do local não forja eventos na produção |
| Webhook responde **200 para tudo, menos falha passageira** | O Asaas trata qualquer resposta diferente de 200 como falha e pausa a fila depois de 15; um evento estranho travaria todos os pedidos |
| Idempotência com `skipDuplicates` no `eventId`, e status trocado com "confere e troca" (`updateMany where status`) | No Postgres, o erro de chave duplicada aborta a transação; e dois eventos ao mesmo tempo não podem gravar "pago" duas vezes |
| Pix vencido: **apaga a cobrança no Asaas antes de cancelar** | O QR do Pix continua pagável depois do vencimento; sem isso, daria para pagar um pedido cancelado |
| O `payload` do `WebhookEvent` guarda só os campos lidos | O corpo pode trazer o token do cartão, que permite cobrar de novo |
| CPF separado da entrada no controller e entregue só ao gateway; respostas do Asaas lidas pegando só o necessário | O CPF nunca chega a uma chamada do Prisma (o erro imprime os argumentos) nem ao log |
| Trava do sandbox no `env.ts`: host exato do Asaas e prefixo da chave combinando (`$aact_hmlg_`) | A simulação e o cartão de teste nunca aparecem com uma chave real |
| Simular pagamento **não muda o status** | Só pede ao Asaas sandbox para confirmar; quem marca `PAID` continua sendo o webhook |
| Tela de pagamento consulta o status a cada ~4 s, para com a aba escondida, espaça depois do prazo e desiste após 10 min | Não manter o Neon acordado à toa (horas gratuitas) nem insistir no Asaas |

---

## Tarefas (`feature/checkout-*`, PR para a `develop`)

- [x] `feature/checkout-docs`: este documento, SPEC, `data-model.md` e ADR 013
- [x] `feature/checkout-orders`: migration, `PaymentGateway` (Asaas), máquina de estados, `orderService`, webhook e rotas, com testes
- [x] `feature/checkout-ui`: `/finalizar`, tela de pagamento, páginas de pedidos, menu da conta e barra de baixo
- [x] Postman: pasta "Pedidos e pagamento" (11 requisições). **Ainda não foi executada contra um servidor.**
- [x] Registro da etapa (Parte 2, no fim deste documento)
- [ ] Checklist manual completo e o mesmo teste no staging

---

## Endpoints

| Método | Rota | Acesso | Resposta |
|---|---|---|---|
| POST | `/api/orders` | Logado | `201 { order }` (o Pix vem em `order.payment.pix`) · `409 CART_ITEMS_UNAVAILABLE` (ids em `details`) / `PAYMENT_IN_PROGRESS` · `404` endereço · `422 DELIVERY_UNAVAILABLE / CUSTOMER_REJECTED / CPF_REQUIRED` · `503 PAYMENT_UNAVAILABLE` |
| GET | `/api/orders` | Logado | `200 { orders }` |
| GET | `/api/orders/:code` | Dono | `200 { order }` · `404` |
| POST | `/api/orders/:code/simulate-payment` | Dono, só no sandbox | `202` · `404` · `409` |
| POST | `/api/webhooks/asaas` | Token do Asaas | `200` · `401` |

Limites de tentativas (`429` com `Retry-After`): criar pedido, 10 a cada 15 minutos por pessoa; simular pagamento, 10 por hora por pessoa.

---

## Configuração no Asaas (feita pelo dono da conta)

1. Conta sandbox e chave da API. O ideal é **uma chave por ambiente** (`daily-coffee-local`, `daily-coffee-staging`, `daily-coffee-producao`), **sem** permissão de saque e sem data de expiração: chave vazada é desativada sozinha, sem derrubar os outros ambientes. **Na prática (09/12/2026), a chave do local foi reaproveitada na Vercel**, para colocar a produção no ar sem perder tempo. Se ela vazar, os ambientes que a usam param juntos; criar chaves separadas continua pendente
2. Chave Pix aleatória no sandbox. Sem ela, pagar o QR dá 404, e cadastrar depois não conserta os QR já gerados
3. Domínio da produção nos dados da conta (permite devolver a pessoa ao site depois do cartão)
4. Personalização da fatura (feita no painel do Asaas, no sandbox): cor `#2B1E17`, **Com marca** ligado, **Destacar logo** desligado e a logo `public/marca/wordmark-creme.png`. Nos dados comerciais, nome, e-mail, site e cidade passaram a ser os da loja; a faixa do topo **ainda mostra o CPF** do titular da conta
5. Webhooks com o token de cada ambiente, assinando só os eventos `PAYMENT_*` tratados (local por túnel). **Produção cadastrada em 09/12/2026** (`https://daily-coffee-store.vercel.app/api/webhooks/asaas`, API v3, envio não sequencial, eventos `PAYMENT_RECEIVED`, `PAYMENT_CONFIRMED`, `PAYMENT_OVERDUE` e `PAYMENT_DELETED`), com um token novo, diferente do local. **Staging ainda não**
6. Variáveis `ASAAS_API_KEY`, `ASAAS_API_URL` e `ASAAS_WEBHOOK_TOKEN` no `.env` local e na Vercel. Sem `ASAAS_API_KEY` e `ASAAS_WEBHOOK_TOKEN` o build da Vercel **falha de propósito** (`env.ts`). No `.env`, o `$` da chave precisa de barra (`\$aact_hmlg_...`); **na Vercel o valor vai sem a barra**

**Risco em aberto:** o Asaas desativa a chave **sem uso por 3 meses** (e a expira em 6). Se a demo ficar 3 meses sem compra, o "Pagar" passa a responder "pagamento indisponível". Decidir ao configurar a Vercel: lembrete periódico para gerar uma chave nova (simples) ou uma chamada automática que mantém a chave em uso (mais robusto, mais uma peça).

## A confirmar no sandbox

- Valor mínimo de cobrança (o produto mais barato custa R$ 7,00): se houver, vira regra com teste
- Vencimento no mesmo dia
- ~~`POST /v3/sandbox/payment/{id}/confirm`~~: documentado em "(Apenas sandbox) Confirmar o pagamento" (30/11/2026); falta testar na prática
- ~~Números do cartão de teste~~: no FAQ do sandbox, aprovado `4444 4444 4444 4444` (CVV `123`, qualquer validade futura) e recusado `5184 0197 4037 3151`

---

## Checklist manual

Marcado só o que foi conferido **em produção, em 09/12/2026** (pedido 1, 5x Espresso duplo, entrega, Pix). O resto continua pendente.

- [x] Checkout com entrega · [ ] com retirada
- [ ] Primeiro pedido pede o CPF; o segundo não
- [x] Pix: pagamento confirmado pelo webhook, a tela virou "Pagamento confirmado!" e o pedido ficou "Pago" · [ ] copiar o código do Pix
- [ ] Cartão: cartão de teste na fatura do Asaas, volta ao site, pedido pago
- [ ] Trocar a forma de pagamento volta ao checkout; pagar de novo cancela o pedido anterior
- [ ] Tempo esgotado: pedido cancelado, cobrança apagada e carrinho intacto
- [x] Carrinho esvazia na confirmação · [ ] aviso "Continuar pagamento" enquanto aguarda
- [ ] Item desativado no meio do checkout sai do carrinho com aviso
- [ ] Pedido de outra pessoa responde `404`
- [x] Detalhe do pedido pago · [ ] lista de pedidos e estado vazio
- [ ] Celular e desktop; sem erro no console
- [ ] Os mesmos testes no staging, pelo celular
- [x] A cobrança do Pedido 1 aparece como paga no painel do Asaas (R$ 53,00, Pix)

---

## Critério de pronto

- Compra completa com Pix e com cartão em local, staging e produção (sandbox)
- Testes unitários das regras (máquina de estados, pedido, webhook) e Postman cobrindo as rotas
- Webhooks configurados por ambiente, sem fila pausada no painel do Asaas

---

# Parte 2 — Registro

> Preenchida em 09/12/2026, com a produção no ar. A etapa continua **em validação**: faltam o cartão, o tempo esgotado e o staging (ver o checklist).

## O que mudou em relação ao plano

- **Pagamento saiu da página do pedido** e foi para uma tela do checkout (`/finalizar/[code]`), com cronômetro de 5 minutos e confirmação animada. O carrinho só esvazia nessa confirmação, com um marcador `{ code, payBy }` guardado no navegador (ADR 013, revisão de dez/2026).
- **Saiu "trocar a forma de pagamento" dentro do pedido** (`POST /api/orders/:code/payments`). Trocar é voltar ao checkout, e pagar de novo cancela o pedido aguardando anterior.
- **`POST /api/orders` devolve só `{ order }`**: o Pix vem dentro de `order.payment.pix`. A tabela de endpoints do plano dizia `{ order, payment }`.
- **`payBy` no pedido** (criação + 5 minutos, calculado, sem coluna nova): a tela e o servidor usam a mesma regra (`src/lib/payment-window.ts`).
- **Postman:** pasta "Pedidos e pagamento" com 11 requisições (pedido, idempotência, mass assignment, validações, listar, ver, 404, simular pagamento e o webhook sem token). O teste do webhook com o token certo ficou de fora: o token é segredo e não entra na collection.
- **Chave do Asaas:** o plano previa uma chave por ambiente; a da máquina local foi reaproveitada na Vercel (ver "Configuração no Asaas"). O token do webhook de produção é novo.
- **Loja:** o bairro passou a ser Vila Clementino (`site.config.ts`, README e seed das cidades).

## Problemas encontrados e soluções

- **Build da Vercel falhava (`Variáveis de ambiente inválidas`):** `ASAAS_API_KEY` e `ASAAS_WEBHOOK_TOKEN` não existiam na Vercel. É a trava do `env.ts` funcionando (falha fechada): o deploy anterior continuou no ar. Solução: criar as duas variáveis em Production e Preview.
- **Mesma falha, outra mensagem (`a chave não é do ambiente de api-sandbox… deve começar com $aact_hmlg_`):** a chave foi copiada do `.env` com a barra (`\$aact_hmlg_...`). No `.env` a barra existe porque o Next expande o `$`; na Vercel ela entra no valor e a trava recusa. Solução: recriar a variável sem a barra.
- **Redeploy publicou o código antigo:** o "Redeploy" repete o commit do deploy escolhido. Foi feito sobre o deploy do PR #25 (`26215a2`), e o site continuou sem `/finalizar`. Solução: refazer sobre o deploy do PR #26 (`98e0059`), sem o cache do build.
- **Os logs colados paravam em `prisma generate`:** o erro vem no fim do log, não no começo. O status do commit pelo GitHub (`gh api .../commits/<sha>/status`) mostra se o deploy da Vercel falhou, e a página do deploy mostra o motivo.

## Aprendizados

- **Conferir a produção por `curl`:** `/finalizar` 404 → 200, `GET /api/webhooks/asaas` 404 → 405 (a rota existe, só aceita POST) e `POST` sem token → 401. O 401 é o resultado certo: sem o token, ninguém marca um pedido como pago.
- **Uma conta sandbox para todos os ambientes** manda todo evento para todos os webhooks. A produção recebe eventos de cobranças criadas no local, e o serviço os ignora (`webhook_ignored`, com o motivo no log) em vez de falhar.
- **Variáveis da Vercel são por ambiente** (Production, Preview, Development). Criar só em Production deixa o staging com o build quebrado.
- **O pedido de teste em produção é um pedido de verdade no banco** (não é `isDemo`), mesmo com o Asaas em sandbox.

## Pendências

- Staging: redeploy com as variáveis, webhook no Asaas com token próprio e o checklist pelo celular.
- Testar em produção o cartão, o tempo esgotado e "pagar de novo cancela o anterior".
- Executar a pasta do Postman e ajustar o que falhar.
- Chaves do Asaas separadas por ambiente.
- **Limite conhecido:** sem agendador, um pedido sem ninguém olhando só é cancelado quando alguém o consulta (SPEC §7).
- **Risco em aberto:** o Asaas desativa a chave sem uso por 3 meses (ver "Configuração no Asaas").
- Em aberto, fora desta etapa: "Comprar agora" levar o carrinho inteiro ao checkout, o CPF na faixa da fatura do cartão, parcelamento, valor mínimo de cobrança e vencimento no mesmo dia (seção "A confirmar no sandbox").
- `package.json` com `"node": ">=24"`: a Vercel pode subir sozinha para uma versão nova do Node. Fixar em `24.x` é uma mudança pequena, ainda não feita.
