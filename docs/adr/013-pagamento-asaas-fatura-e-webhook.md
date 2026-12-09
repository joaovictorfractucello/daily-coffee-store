# ADR 013 — Pagamento no Asaas: fatura hospedada e webhook

- **Status:** Aceita (implementação na Etapa 6)
- **Data:** 2026-11-27
- **Origem:** SPEC §7 "Pagamento"; detalha o [ADR 006](006-pix-e-cartao-sem-boleto.md)

## Contexto

O ADR 006 escolheu Pix e cartão pelo Asaas, com o cartão fora do nosso servidor. Faltava decidir como isso aparece para o cliente e de onde vem a confirmação.

- O Asaas **não oferece campos de cartão em iframe** (tokenização no navegador). Para capturar o cartão num formulário do próprio site, ele recomenda a certificação PCI SAQ-D, porque o número passaria pelo servidor.
- O Pix é pago fora do site, no app do banco, e pode levar minutos.
- O projeto é de portfólio: o fluxo precisa ser real, mas sem cobrança de verdade, e quem testa a demo (recrutadores) não consegue pagar um Pix de sandbox no banco.

## Decisão

- **Cartão na fatura hospedada do Asaas** (`invoiceUrl`), personalizada com o logo e as cores da loja. Na produção, o Asaas devolve a pessoa à página do pedido (`callback.successUrl`, domínio registrado na conta).
- **Pix na página do pedido**: QR e copia e cola guardados na criação da cobrança, status consultado a cada poucos segundos.
- **O webhook é a única fonte do status `PAID`.** Autenticado por token (um por ambiente), idempotente pelo id do evento e com troca de status "confere e troca". Responde 200 para tudo, menos falha passageira, para o Asaas não pausar a fila.
- **Asaas sandbox em todos os ambientes**, inclusive produção, numa conta só. Cada ambiente cadastra o próprio webhook e ignora as cobranças que não estão no seu banco.
- **"Simular pagamento" no Pix, só no sandbox:** pede ao Asaas a confirmação da cobrança; o webhook faz o resto. Uma trava no `env.ts` (host e prefixo da chave) impede que isso exista com uma chave real.

## Alternativas consideradas

- **Formulário de cartão próprio enviando à API do Asaas:** visual integrado, mas o cartão passa pelo nosso servidor (SAQ-D). Qualquer log descuidado ou XSS vira vazamento de cartão.
- **Trocar para um provedor com campos em iframe** (Mercado Pago Bricks, Stripe Elements): cartão no nosso modal sem tocar no número, mas troca a decisão do Asaas, que o dono do projeto já domina.
- **Pix num modal no checkout:** parece mais rápido, mas ao fechar ou recarregar a pessoa perde o QR.
- **Uma conta sandbox por ambiente:** isola eventos e domínios, mas dobra a configuração.

## Consequências

- **Ganha:** nenhum dado de cartão sob nossa responsabilidade; confirmação vinda de uma fonte que o navegador não controla; demo completa sem ninguém da loja agir.
- **Perde:** o cliente sai do site para pagar com cartão, numa página com o visual do Asaas; no staging e no local, a volta depois do cartão é manual (só o domínio da produção está registrado); a produção recebe eventos dos testes do staging e precisa ignorá-los.
- **Rever** se a página do Asaas prejudicar a conversão ou o visual: o caminho é um provedor com campos de cartão em iframe, num ADR novo.

## Revisão (dez/2026): pagamento na tela do checkout, com prazo

Pagar pela página do pedido parecia sair da compra, e o carrinho esvaziava antes do pagamento. Passa a valer o modelo dos apps de delivery:

- **Pix numa tela própria do checkout** (`/finalizar/[code]`), que vira a confirmação. Continua sendo uma página com endereço, e não um modal: sobrevive à troca para o app do banco e à recarga.
- **O carrinho só esvazia na confirmação.**
- **Prazo de 5 minutos por pedido** e **um pedido aguardando por pessoa**. Cancelar sempre apaga a cobrança no Asaas antes; se ele recusar, vale o webhook.
- **Sem agendador:** o prazo é aplicado quando o pedido é consultado ou quando a pessoa faz outro (ver SPEC §7).
- Sai a troca de forma de pagamento dentro do pedido (`POST /api/orders/:code/payments`).

O resto da decisão (fatura hospedada no cartão e webhook como única fonte do `PAID`) não muda.
