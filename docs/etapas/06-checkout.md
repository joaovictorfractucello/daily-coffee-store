# Etapa 6 — Checkout e pagamento

> Local no repositório: `docs/etapas/06-checkout.md`
> Status: **em andamento** (plano aprovado)

---

# Parte 1 — Plano

## Objetivo

Fechar o fluxo de compra: **checkout → pedido → pagamento → pedido pago → histórico**. O cliente escolhe entre entrega e retirada, paga com Pix ou cartão pelo Asaas (sandbox) e acompanha o pedido na conta.

## Escopo

- Modelo de pedidos e pagamentos (`Order`, `OrderItem`, `OrderStatusHistory`, `Payment`, `WebhookEvent`), além de `phone` e `asaasCustomerId` no `User`
- Asaas atrás da interface `PaymentGateway`: cliente, cobrança, QR do Pix, remoção e confirmação no sandbox
- Máquina de estados do pedido (tabela completa do SPEC §2, incluindo as transições do admin, usadas na Etapa 7)
- Criar pedido, trocar a forma de pagamento, listar e ver pedidos (sempre do próprio usuário)
- Webhook do Asaas: autenticado, idempotente e a única fonte do status `PAID`
- Botão "Simular pagamento" no Pix, **só no sandbox**, para a demo funcionar sem ninguém da loja agir
- Telas: `/finalizar` (checkout), `/conta/pedidos` e `/conta/pedidos/[code]`; "Pedidos" deixa de ser "Em breve" no menu da conta e na barra de baixo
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
| Pix na **página do pedido** (QR, copia e cola, prazo, status atualizado sozinho) | O Pix é pago fora do site, no app do banco: a página sobrevive à troca de app e à recarga. Padrão de mercado (Mercado Livre, iFood, Amazon) |
| **Cobrança criada no Asaas antes de gravar o pedido** | Se o Asaas falhar, nada é gravado e o carrinho continua. Não existe pedido sem cobrança, que nenhum evento cancelaria |
| `checkoutKey` por checkout, única por pessoa | Clique duplo em "Pagar" não cria dois pedidos |
| No máximo **uma tentativa pendente** por pedido (`openSlot` com índice único) | Trocar de Pix para cartão nunca deixa duas cobranças pagáveis |
| Webhook: token comparado por hash e `timingSafeEqual`; **um token por ambiente** | Token de outro tamanho não derruba a rota (401, não 500); token vazado do local não forja eventos na produção |
| Webhook responde **200 para tudo, menos falha passageira** | O Asaas trata qualquer resposta diferente de 200 como falha e pausa a fila depois de 15; um evento estranho travaria todos os pedidos |
| Idempotência com `skipDuplicates` no `eventId`, e status trocado com "confere e troca" (`updateMany where status`) | No Postgres, o erro de chave duplicada aborta a transação; e dois eventos ao mesmo tempo não podem gravar "pago" duas vezes |
| Pix vencido: **apaga a cobrança no Asaas antes de cancelar** | O QR do Pix continua pagável depois do vencimento; sem isso, daria para pagar um pedido cancelado |
| O `payload` do `WebhookEvent` guarda só os campos lidos | O corpo pode trazer o token do cartão, que permite cobrar de novo |
| CPF separado da entrada no controller e entregue só ao gateway; respostas do Asaas lidas pegando só o necessário | O CPF nunca chega a uma chamada do Prisma (o erro imprime os argumentos) nem ao log |
| Trava do sandbox no `env.ts`: host exato do Asaas e prefixo da chave combinando (`$aact_hmlg_`) | A simulação e o cartão de teste nunca aparecem com uma chave real |
| Simular pagamento **não muda o status** | Só pede ao Asaas sandbox para confirmar; quem marca `PAID` continua sendo o webhook |
| Página do pedido consulta o status a cada ~4 s, para com a aba escondida e espaça depois de ~15 min | Não manter o Neon acordado à toa (horas gratuitas) |

---

## Tarefas (`feature/checkout-*`, PR para a `develop`)

- [ ] `feature/checkout-docs`: este documento, SPEC, `data-model.md` e ADR 013
- [ ] `feature/checkout-orders`: migration, `PaymentGateway` (Asaas), máquina de estados, `orderService`, webhook e rotas, com testes
- [ ] `feature/checkout-ui`: `/finalizar`, páginas de pedidos, menu da conta e barra de baixo
- [ ] Postman (pasta "Pedidos e pagamento"), checklist e registro da etapa (Parte 2)

---

## Endpoints

| Método | Rota | Acesso | Resposta |
|---|---|---|---|
| POST | `/api/orders` | Logado | `201 { order, payment }` · `409 CART_ITEMS_UNAVAILABLE` (ids em `details`) · `404` endereço · `422 DELIVERY_UNAVAILABLE / CUSTOMER_REJECTED / CPF_REQUIRED` · `503 PAYMENT_UNAVAILABLE` |
| GET | `/api/orders` | Logado | `200 { orders }` |
| GET | `/api/orders/:code` | Dono | `200 { order }` · `404` |
| POST | `/api/orders/:code/payments` | Dono | `201 { payment }` · `404` · `409` (pedido que não está aguardando) |
| POST | `/api/orders/:code/simulate-payment` | Dono, só no sandbox | `202` · `404` · `409` |
| POST | `/api/webhooks/asaas` | Token do Asaas | `200` · `401` |

Limites de tentativas (`429` com `Retry-After`): criar pedido e nova tentativa, 10 a cada 15 minutos por pessoa; simular pagamento, 10 por hora por pessoa.

---

## Configuração no Asaas (feita pelo dono da conta)

1. Conta sandbox e chave da API
2. Chave Pix no sandbox (sem ela, o QR vale só até 23h59 do dia)
3. Domínio da produção nos dados da conta (permite devolver a pessoa ao site depois do cartão)
4. Personalização da fatura: logo e cores (pode depender de a conta ser PJ)
5. Webhooks com o token de cada ambiente, assinando só os eventos `PAYMENT_*` tratados (local por túnel)
6. Variáveis `ASAAS_API_KEY`, `ASAAS_API_URL` e `ASAAS_WEBHOOK_TOKEN` no `.env` local e na Vercel

## A confirmar no sandbox

- Valor mínimo de cobrança (o produto mais barato custa R$ 7,00): se houver, vira regra com teste
- Vencimento no mesmo dia
- `POST /v3/sandbox/payment/{id}/confirm` (a documentação do Asaas se contradiz)
- Números do cartão de teste

---

## Checklist manual

- [ ] Checkout com entrega e com retirada
- [ ] Primeiro pedido pede o CPF; o segundo não
- [ ] Pix: QR, copiar código, simular, status vira "Pago" sozinho
- [ ] Cartão: cartão de teste na fatura do Asaas, volta ao site, pedido pago
- [ ] Trocar a forma de pagamento
- [ ] Item desativado no meio do checkout sai do carrinho com aviso
- [ ] Pedido de outra pessoa responde `404`
- [ ] Lista de pedidos, detalhe e estado vazio
- [ ] Celular e desktop; sem erro no console
- [ ] Os mesmos testes no staging, pelo celular

---

## Critério de pronto

- Compra completa com Pix e com cartão em local, staging e produção (sandbox)
- Testes unitários das regras (máquina de estados, pedido, webhook) e Postman cobrindo as rotas
- Webhooks configurados por ambiente, sem fila pausada no painel do Asaas
