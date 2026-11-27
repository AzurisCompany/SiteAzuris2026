# ETT no gateway — ativação (R$97), Dedicação (R$37/mês) e Aceleração (R$0)

Três produtos do English Talk Time passando pelo checkout da Azuris. Preços e copy
vêm da home do englishtalktime.com.br.

| Produto | URL | Preço | Natureza |
|---|---|---|---|
| Ativação acompanhada (era "Adesão") | `/ett/ativacao` | R$ 97 | cobrança **única**, é o 1º mês (PIX ou cartão 1–3x) |
| Trilha de Dedicação | `/ett/assinatura` | R$ 37/mês ou R$ 370/ano | **recorrente** (subscription no Asaas) |
| Trilha de Aceleração | `/ett/aceleracao` | R$ 0 | inscrição **gratuita** (sem CPF, sem Asaas) |

## Mudança de 09/11/2026

- A "Adesão" de R$67 virou **Ativação acompanhada de R$97**: 30 dias com todas as
  ferramentas + 2 sessões individuais de orientação de 1h. **Slug continua
  `ett-adesao`** (mesmo histórico de vendas, mesma aba) e a API continua
  `/api/ett/adesao/inscricao`. `/ett/adesao` → 307 pra `/ett/ativacao` (next.config,
  query string preservada). `/ett/dedicacao` → `/ett/assinatura`.
- **Trilha de Aceleração** nova: produto `ett-aceleracao`, tipo único `aceleracao`
  (R$0). Página tolerante: sem o tipo ativo no banco, mostra "abrem em breve" + WhatsApp.
  Seed em `sql/admin-migration.sql` e no `POST /api/admin/migrate`. Não manda e-mail
  (fluxo gratuito não manda, igual GU associado).
- As duas trilhas mostram "Antes, a ativação" no topo. **Não é trava de código**: quem
  entrou antes da ativação existir está isento e não teria a compra no banco — conferir
  é operação.
- A isenção ("quem já está numa trilha gratuita não passa a pagar") ficou só na ativação.

Ambas `noindex` — a página indexável é o site do ETT; estas são só checkout.

## Adesão: caminho já existente

Nada novo de infraestrutura. Entrou como mais um registro em
`src/lib/produtos.ts` (`ett-adesao`) e usa o `processarCheckout()` compartilhado
([`CHECKOUT-ASAAS-REPRODUCAO.md`](./CHECKOUT-ASAAS-REPRODUCAO.md)):

- `POST /api/ett/adesao/inscricao` → 19 linhas chamando `processarCheckout('ett-adesao', body)`.
- Página usa o `InscricaoForm` do DSS, agora com prop `enderecoObrigatorioPJ`
  (default `true`, como era). O ETT passa `false`: é produto de pessoa física, e
  travar por endereço custaria conversão numa compra de R$67.
- Cai na aba **ETT Adesão** de `/admin/vendas` e no CSV de contatos, como qualquer
  outro produto. Também dá pra faturar à mão em `/admin/cobranca` (opção "ETT Adesão").

## Assinatura: o primeiro recorrente público

Este é o único checkout **público** que cria uma `subscription` no Asaas em vez de
uma cobrança. O que muda:

1. `POST /api/ett/assinatura` (rota nova, pública) valida → grava em `assinaturas`
   com `produto_slug='ett-assinatura'` → cria o customer + a subscription → devolve
   o link da **primeira cobrança**.
2. Criar subscription **não devolve `invoiceUrl`**. Por isso existe
   `getSubscriptionPayments()` em `lib/asaas.ts`: sem essa busca, o cliente assinaria
   e sairia da tela sem nada pra pagar.
3. **Forma de pagamento escolhida na NOSSA tela (desde 26/11/2026)** — PIX pelo preço
   cheio, cartão com os juros pagos pelo cliente, boleto fora. Regra única em
   `cobrancaEtt()` (`src/lib/ett.ts`), a mesma que a tela usa pra mostrar o preço:

   | Plano | PIX | Cartão |
   |---|---|---|
   | Mensal | subscription PIX · R$ 37/mês | subscription CREDIT_CARD · **R$ 38,11/mês** (37 + 2,99%), renova sozinha |
   | Anual | subscription PIX · R$ 370/ano | **cobrança única parcelada 1–12x**, Price 2,99% a.m. (12 × R$ 37,15 = R$ 445,80) |

   - Cartão na subscription **sem tokenizar**: o cliente digita o cartão na 1ª fatura
     do Asaas e as próximas cobranças saem sozinhas (comportamento documentado do Asaas).
     Antes era `UNDEFINED` (PIX/boleto/cartão pelo mesmo preço).
   - Anual no cartão **não é subscription** (o Asaas não parcela assinatura): vai pelo
     `criarCobranca` com `curso_slug = 'ett-assinatura'` (mesma aba do painel),
     `tipo_ingresso = 'anual-cartao'`. **Não renova sozinho** — no ano seguinte é contato.
     Não usa o `processarCheckout` de propósito: a regra "1 compra paga por CPF" de lá
     barraria a renovação.
   - Form antigo em cache (sem `forma`) cai em PIX — não quebra.
   - Taxa = `TAXA_JUROS_AM` de `lib/parcelamento.ts`: mudou lá, muda aqui.
4. Cada ciclo cobrado vira uma venda pelo webhook (`materializarCicloAssinatura`),
   agora com `curso_slug = COALESCE(a.produto_slug, 'assinatura')` — é isso que dá
   aba própria **ETT Assinatura**, separada das recorrências avulsas criadas no admin.

### Trava de duplicidade

`assinaturaAtivaDoProduto(produto, email)` barra a segunda assinatura do mesmo
e-mail: quem clica duas vezes recebe o link da cobrança em aberto, não uma segunda
recorrência cobrando todo mês. Comparação de e-mail é case-insensitive.

### Rollback

A linha em `assinaturas` nasce **antes** do Asaas. Se o Asaas falhar, a linha é
apagada — senão a trava de duplicidade barraria o cliente por uma assinatura que
não existe em lugar nenhum. Verificado localmente (sem chave Asaas: 502 e zero
linhas órfãs).

### Preço no servidor

`src/lib/ett.ts` é a fonte da verdade: o client manda `plano: 'mensal' | 'anual'`,
o valor e o `cycle` saem daqui. Plano fora da lista → 400.

O **anual é derivado da mensalidade** (`MENSAL_CENTAVOS * 10`), não digitado: a
promessa da home é "dois meses de desconto", e com dois números soltos o próximo
reajuste quebrava a conta em silêncio. Mensalidade a R$37 → anual R$370.

## Migração

```sql
ALTER TABLE assinaturas ADD COLUMN IF NOT EXISTS produto_slug TEXT;
CREATE INDEX IF NOT EXISTS idx_assinaturas_produto_email ON assinaturas(produto_slug, email);
```

Aditiva e idempotente, em `sql/admin-migration.sql` e no `STATEMENTS` de
`POST /api/admin/migrate`. **Ordem: deploy primeiro, migração depois** — o statement
novo só existe no código deployado. Entre uma coisa e outra, criar assinatura pelo
admin quebra (coluna inexistente); é questão de minutos, mas é bom saber.

## O que ainda não existe

- **Nenhum PIX real de ponta a ponta** em nenhum dos dois — mesma pendência dos
  outros produtos.
- **Cancelamento self-service:** o cliente cancela falando com a gente; o botão de
  cancelar vive no `/admin/assinaturas`.
- **Fulfillment manual:** pagar não libera nada automaticamente. Quem coloca a
  pessoa no ETT Player / nos encontros é operação, como no combo do One Day.
- **Nota fiscal:** o form da assinatura não coleta endereço. PJ que precisar de nota
  entra pelo WhatsApp.
