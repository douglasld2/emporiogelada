# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

Cliente de Juiz de Fora, maior de 18 anos, que compra pelo celular para receber em casa ou que usa o site para descobrir as lojas físicas (São Pedro e Cascatinha). Compradores de outras cidades, atendidos por transportadora, são secundários.

A equipe da loja usa o painel `/admin` para catálogo, pedidos, cupons, promoções, cashback, indicação e suporte.

## Product Purpose

Loja online de bebidas e tabacaria: o cliente encontra um produto, calcula o frete, paga pelo Mercado Pago e acompanha o pedido. Também leva o cliente local às lojas físicas (cardápio online, rota e horário).

## Positioning

Curadoria própria desde 2016, com duas lojas físicas em Juiz de Fora.

## Capabilities and Constraints

- Hierarquia do catálogo: Grupo → Subgrupo (coleção) → Produto; kits são vendidos como um único item.
- Pagamento somente via Mercado Pago (redirecionamento). Preço, desconto e frete são sempre definidos no servidor.
- Frete via Melhor Envio, com Correios e Loggi opcionais.
- Cupons, promoções, cashback e programa de indicação.
- Verificação de idade (+18) a cada sessão; aviso legal obrigatório no rodapé.
- Conteúdo em português do Brasil e preços em reais.

## Brand Commitments

- Nome: Empório Gelada. Logo em `client/public/logo.png`.
- Identidade preta e dourada (`#000000`, `#c9a96e`) com bordô (`#8b1a1a`) para promoções, Playfair Display nos títulos e Montserrat no texto.
- Todas as páginas da loja usam o fundo escuro (decisão do dono, dezembro de 2026). Revisões refinam essa identidade, sem substituí-la.

## Evidence on Hand

- Fotos reais dos produtos, geralmente recortadas em fundo preto.
- Endereços, horários e cardápios das duas lojas em `client/src/pages/home.tsx`.
- Não há depoimentos, avaliações nem números de vendas. Não inventar.

## Product Principles

1. O celular vem primeiro: escolher e pagar com uma mão só.
2. A foto do produto e o preço aparecem antes de qualquer decoração.
3. O total mostrado é sempre o total cobrado.
4. As lojas físicas fazem parte da compra, não são nota de rodapé.
