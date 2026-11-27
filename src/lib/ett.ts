// English Talk Time — assinatura recorrente (Trilha de Dedicação).
//
// A ativação acompanhada (R$97, era a "adesão") é cobrança única e vive no registry
// comum ([[produtos]], slug 'ett-adesao'), passando pelo checkout genérico. A Trilha
// de Aceleração (R$0) também: 'ett-aceleracao', fluxo gratuito. A MENSALIDADE não passa lá: ela
// vira uma subscription no Asaas, que gera um ciclo por mês. Por isso este arquivo
// separado — é a fonte da verdade do preço e do ciclo, lida SEMPRE no servidor.
//
// Cada ciclo cobrado é materializado como uma venda pelo webhook
// (db.materializarCicloAssinatura), com curso_slug = ETT_ASSINATURA_SLUG — é isso
// que joga a linha na aba "ETT Assinatura" do painel, separada das assinaturas
// avulsas criadas à mão no /admin/assinaturas.
import type { AsaasCycle } from '@/lib/asaas'
import { TAXA_JUROS_AM, valorParcela, totalComJuros } from '@/lib/parcelamento'

/** curso_slug/produto_slug da assinatura do ETT (aba própria no admin). */
export const ETT_ASSINATURA_SLUG = 'ett-assinatura'

export type PlanoEttId = 'mensal' | 'anual'

export interface PlanoEtt {
  id: PlanoEttId
  /** rótulo do card no checkout */
  label: string
  cycle: AsaasCycle
  /** o que se paga por ciclo, em centavos */
  valorCentavos: number
  /** unidade exibida ao lado do preço */
  unidade: string
  /** descrição que vai pra fatura do cliente e pro registro da assinatura */
  descricao: string
  /** linha de apoio embaixo do preço */
  nota: string
}

/** Mensalidade em centavos — o anual é derivado dela pra os dois nunca desencontrarem. */
const MENSAL_CENTAVOS = 3700 // R$ 37,00
/** "Dois meses de desconto" da home = pagar 10 meses. Mexeu na regra? Mexe aqui. */
const MESES_COBRADOS_NO_ANUAL = 10

/**
 * Os dois planos anunciados na home do ETT: R$37/mês ou R$370/ano ("dois meses de
 * desconto"). Mudou o preço lá? Muda aqui — o valor do POST vem daqui, nunca do client.
 */
export const PLANOS_ETT: PlanoEtt[] = [
  {
    id: 'mensal',
    label: 'Mensal',
    cycle: 'MONTHLY',
    valorCentavos: MENSAL_CENTAVOS,
    unidade: 'por mês',
    descricao: 'ETT — Trilha de Dedicação (mensal)',
    nota: 'Renova todo mês. Cancela quando quiser.',
  },
  {
    id: 'anual',
    label: 'Anual',
    cycle: 'YEARLY',
    valorCentavos: MENSAL_CENTAVOS * MESES_COBRADOS_NO_ANUAL,
    unidade: 'por ano',
    descricao: 'ETT — Trilha de Dedicação (anual)',
    nota: `Equivale a ${MESES_COBRADOS_NO_ANUAL} meses — dois meses de desconto.`,
  },
]

/** Plano pelo id vindo do form. Null quando o id não existe (não confiar no client). */
export function getPlanoEtt(id: string | null | undefined): PlanoEtt | null {
  return PLANOS_ETT.find((p) => p.id === id) ?? null
}

/** Economia do anual vs. 12 meses do mensal, em centavos. 0 se não houver os dois. */
export function economiaAnualCentavos(): number {
  const mensal = getPlanoEtt('mensal')
  const anual = getPlanoEtt('anual')
  if (!mensal || !anual) return 0
  return Math.max(0, mensal.valorCentavos * 12 - anual.valorCentavos)
}

// ---------------------------------------------------------------------------
// Forma de pagamento (decisão de 26/11/2026): PIX pelo preço cheio; cartão com os
// juros pagos pelo cliente. Boleto saiu.
//
//   Mensal · PIX    → assinatura PIX, R$37/mês (paga ciclo a ciclo)
//   Mensal · cartão → assinatura CREDIT_CARD, R$37 + 2,99% = R$38,11/mês (renova
//                     sozinha: o cliente digita o cartão na 1ª fatura do Asaas)
//   Anual  · PIX    → assinatura PIX, R$370/ano
//   Anual  · cartão → cobrança ÚNICA parcelada em 1–12x, tabela Price a 2,99% a.m.
//                     (assinatura do Asaas não parcela; por isso não renova sozinha)
//
// A taxa é a mesma TAXA_JUROS_AM dos outros checkouts ([[parcelamento]]): mudou lá,
// muda aqui.
// ---------------------------------------------------------------------------

export type FormaEtt = 'pix' | 'cartao'

/** Teto de parcelas do anual no cartão (12 × R$37,15 ≈ a própria mensalidade). */
export const MAX_PARCELAS_ANUAL = 12

/** Mensalidade no cartão: a do PIX + a taxa de juros de 1 mês, em centavos. */
export function mensalCartaoCentavos(): number {
  return Math.round(MENSAL_CENTAVOS * (1 + TAXA_JUROS_AM))
}

export type CobrancaEtt =
  | {
      modo: 'assinatura'
      billingType: 'PIX' | 'CREDIT_CARD'
      cycle: AsaasCycle
      /** por ciclo */
      valorCentavos: number
      descricao: string
    }
  | {
      modo: 'parcelado'
      billingType: 'CREDIT_CARD'
      parcelas: number
      valorParcelaReais: number
      totalCentavos: number
      descricao: string
    }

/**
 * O que cobrar para (plano, forma, parcelas) vindos do form. Tudo derivado aqui, no
 * servidor — o client só escolhe. Combinação inválida → null (a rota devolve 400).
 * `parcelas` só vale no anual com cartão; nos outros casos é ignorado.
 */
export function cobrancaEtt(
  planoId: string | null | undefined,
  forma: string | null | undefined,
  parcelas?: number
): CobrancaEtt | null {
  const plano = getPlanoEtt(planoId)
  if (!plano || (forma !== 'pix' && forma !== 'cartao')) return null

  if (forma === 'pix') {
    return { modo: 'assinatura', billingType: 'PIX', cycle: plano.cycle,
             valorCentavos: plano.valorCentavos, descricao: plano.descricao }
  }
  if (plano.id === 'mensal') {
    return { modo: 'assinatura', billingType: 'CREDIT_CARD', cycle: plano.cycle,
             valorCentavos: mensalCartaoCentavos(), descricao: `${plano.descricao} — cartão` }
  }
  const n = parcelas ?? 1
  if (!Number.isInteger(n) || n < 1 || n > MAX_PARCELAS_ANUAL) return null
  const totalReais = plano.valorCentavos / 100
  return {
    modo: 'parcelado',
    billingType: 'CREDIT_CARD',
    parcelas: n,
    valorParcelaReais: valorParcela(totalReais, n),
    totalCentavos: Math.round(totalComJuros(totalReais, n) * 100),
    descricao: `${plano.descricao} — cartão ${n}x`,
  }
}

/** Opções de parcelamento do anual no cartão, para a tela (mesma conta do servidor). */
export function parcelasAnual(): { n: number; parcelaReais: number; totalReais: number }[] {
  const total = getPlanoEtt('anual')!.valorCentavos / 100
  return Array.from({ length: MAX_PARCELAS_ANUAL }, (_, i) => i + 1).map((n) => ({
    n, parcelaReais: valorParcela(total, n), totalReais: totalComJuros(total, n),
  }))
}
