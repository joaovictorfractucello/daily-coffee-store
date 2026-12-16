# Modelo de dados — Daily Coffee
 
> Local no repositório: `docs/data-model.md`.
> Referência para o `schema.prisma`. Toda mudança no schema deve ser refletida aqui.
 
---
 
## 1. Princípios
 
1. **Dinheiro em centavos (inteiro).** `R$ 14,00` = `1400`. Evita erros de arredondamento de números decimais. A formatação em reais acontece só na interface.
2. **Snapshot no pedido.** Nome e preço do produto, endereço e telefone são **copiados** para o pedido no momento da compra. Mudanças futuras no produto ou no cadastro não alteram pedidos antigos.
3. **Produtos não são apagados.** São desativados (`isActive = false`), porque pedidos antigos apontam para eles (*soft delete*).
4. **Tokens salvos com hash.** Sessões e tokens de e-mail guardam apenas o hash. Um vazamento do banco não permite usar os tokens.
5. **Webhook idempotente.** Cada evento do Asaas é registrado pelo ID; eventos repetidos são ignorados.
6. **Mínimo de dados pessoais.** CPF **não** é armazenado no banco (ver seção 5).
---
 
## 2. Enums
 
| Enum | Valores |
|---|---|
| `Role` | `CUSTOMER`, `ADMIN`, `DEMO_ADMIN` |
| `EmailTokenType` | `EMAIL_VERIFICATION`, `PASSWORD_RESET` |
| `ProductCategory` | `CAFES`, `BEBIDAS_GELADAS`, `SALGADOS`, `DOCES` |
| `AddressLabel` | `HOME`, `WORK`, `OTHER` |
| `FulfillmentType` | `DELIVERY`, `PICKUP` |
| `OrderStatus` | `AWAITING_PAYMENT`, `PAID`, `PREPARING`, `OUT_FOR_DELIVERY`, `READY_FOR_PICKUP`, `DELIVERED`, `CANCELLED` |
| `PaymentMethod` | `PIX`, `CREDIT_CARD` |
| `PaymentStatus` | `PENDING`, `CONFIRMED`, `FAILED`, `EXPIRED`, `CANCELLED` (tentativa substituída por outra ou removida no Asaas) |
 
Nova categoria = alteração no enum + migration (aceitável: o cardápio muda pouco).
 
---
 
## 3. Tabelas
 
### Usuários e autenticação
 
**User**
| Campo | Observação |
|---|---|
| `id` | |
| `name` | |
| `email` | único |
| `phone` | opcional no cadastro; obrigatório no primeiro checkout |
| `passwordHash` | opcional (quem usa só Google não tem senha) |
| `emailVerifiedAt` | vazio = e-mail não verificado |
| `role` | `Role`, padrão `CUSTOMER` |
| `asaasCustomerId` | opcional, único; criado na primeira compra |
| `isDemo` | dado fictício do seed |
| `createdAt`, `updatedAt` | |
 
**Session**
| Campo | Observação |
|---|---|
| `id` | hash do token de sessão |
| `userId` | |
| `expiresAt` | |
| `createdAt` | |
 
**OAuthAccount**
| Campo | Observação |
|---|---|
| `provider` | ex.: `google` |
| `providerUserId` | id do usuário no provedor |
| `userId` | |
| | único: `provider` + `providerUserId` |
 
**EmailToken**
| Campo | Observação |
|---|---|
| `tokenHash` | único |
| `userId` | |
| `type` | `EmailTokenType` |
| `expiresAt` | |
| `usedAt` | preenchido ao usar (uso único) |
 
**RateLimit** (limite de tentativas, [ADR 011](adr/011-rate-limit-no-postgres.md))
| Campo | Observação |
|---|---|
| `key` | único; regra + hash do identificador (IP, e-mail), nunca o valor em texto |
| `count` | tentativas na janela atual |
| `resetAt` | fim da janela; depois dele a contagem recomeça |

### Catálogo e entrega
 
**Product**
| Campo | Observação |
|---|---|
| `id` | |
| `name` | |
| `slug` | único (URL do produto) |
| `description` | |
| `priceInCents` | |
| `imageUrl` | URL do Cloudinary ou imagem local do seed |
| `category` | `ProductCategory` |
| `isActive` | desativar em vez de apagar |
| `isFeatured` | aparece nos destaques ("Mais pedidos") da home; padrão `false` |
| `createdAt`, `updatedAt` | |
 
**DeliveryCity** (cidades atendidas, [ADR 012](adr/012-taxa-de-entrega-por-cidade.md))
| Campo | Observação |
|---|---|
| `id` | |
| `name`, `state` | único: `name` + `state` (ex.: "Santo André", "SP") |
| `deliveryFeeInCents` | |
| `isActive` | desativar em vez de apagar |
 
**Address** (endereços salvos do cliente)
| Campo | Observação |
|---|---|
| `id`, `userId` | |
| `cep`, `street`, `number`, `complement` | |
| `neighborhoodName`, `city`, `state` | como vieram do ViaCEP (o bairro pode ser corrigido pela pessoa) |
| `deliveryCityId` | cidade atendida correspondente (define a taxa) |
| `label` | `AddressLabel`, padrão `OTHER` (Casa, Trabalho ou Outro) |
| `customLabel` | opcional, até 30 caracteres; só com `OTHER` (ex.: "Casa da mãe") |
| `isDefault` | um por pessoa |
| `createdAt`, `updatedAt` | |
| | até 10 por pessoa |
 
### Pedidos e pagamento
 
**Order**
| Campo | Observação |
|---|---|
| `id` | |
| `number` | único e sequencial (autoincremento); número da loja inteira, não por cliente. Na URL e na API vai o código `DC-000123`; na tela e na fatura, "Pedido #123" |
| `userId` | |
| `status` | `OrderStatus` |
| `fulfillmentType` | `FulfillmentType` |
| `subtotalInCents`, `deliveryFeeInCents`, `totalInCents` | calculados no servidor |
| `customerPhone` | snapshot |
| `deliveryCep`, `deliveryStreet`, `deliveryNumber`, `deliveryComplement`, `deliveryNeighborhood`, `deliveryCity`, `deliveryState` | snapshot do endereço; vazios quando for retirada |
| `checkoutKey` | gerada pela tela a cada checkout; único: `userId` + `checkoutKey` (clique duplo não cria dois pedidos) |
| `isDemo` | |
| `createdAt`, `updatedAt`, `paidAt` | |
| | índice por `userId` + `createdAt`; apagar o usuário com pedidos é bloqueado |
| | em `AWAITING_PAYMENT`, vence 5 minutos depois de `createdAt` (calculado, sem coluna); um pedido aguardando por pessoa |
 
**OrderItem**
| Campo | Observação |
|---|---|
| `id`, `orderId`, `productId` | |
| `productName` | snapshot |
| `unitPriceInCents` | snapshot |
| `quantity` | |
 
**OrderStatusHistory** (linha do tempo do pedido)
| Campo | Observação |
|---|---|
| `id`, `orderId` | |
| `fromStatus`, `toStatus` | |
| `changedById` | vazio = mudança feita pelo sistema (webhook) |
| `createdAt` | |
 
**Payment** (tentativas de pagamento; um pedido pode ter várias)
| Campo | Observação |
|---|---|
| `id`, `orderId` | |
| `asaasPaymentId` | único |
| `method` | `PaymentMethod` |
| `status` | `PaymentStatus` |
| `amountInCents` | |
| `invoiceUrl` | fatura do Asaas (onde o cartão é digitado) |
| `pixPayload`, `pixQrCodeImage`, `pixExpiresAt` | só no Pix: copia e cola, QR em base64 e validade, guardados na criação |
| `createdAt`, `updatedAt` | |
| `openSlot` | `true` enquanto pendente, vazio depois; único: `orderId` + `openSlot` (no máximo uma tentativa pendente por pedido, porque o Postgres aceita vários vazios no índice único) |
 
**WebhookEvent** (idempotência)
| Campo | Observação |
|---|---|
| `id` | |
| `eventId` | único (ID do evento enviado pelo Asaas) |
| `type` | |
| `payload` | JSON, só com os campos lidos (nunca o corpo inteiro: ele pode trazer o token do cartão) |
| `processedAt` | |
 
---
 
## 4. Relacionamentos
 
```
User ─┬─< Session
      ├─< OAuthAccount
      ├─< EmailToken
      ├─< Address >── DeliveryCity
      └─< Order ─┬─< OrderItem >── Product
                 ├─< OrderStatusHistory
                 └─< Payment
WebhookEvent (independente)
RateLimit (independente)
```
`─<` = um para muitos.
 
---
 
## 5. Dados pessoais
 
- **CPF:** pedido apenas no **primeiro checkout** e enviado direto ao Asaas para criar o cliente. O banco guarda somente o `asaasCustomerId`. Compras seguintes reutilizam esse ID.
- **CPF nunca aparece em logs.**
- **Dados de cartão nunca passam pelo servidor** (padrão PCI). Pagamento com cartão na fatura do Asaas; Pix exibido no site via QR Code ([ADR 013](adr/013-pagamento-asaas-fatura-e-webhook.md)).
- **Telefone:** salvo no usuário (para preencher automaticamente) e copiado no pedido.
- **Dados de demonstração:** `isDemo` em `User` e `Order`. O `DEMO_ADMIN` só enxerga registros com `isDemo = true`.