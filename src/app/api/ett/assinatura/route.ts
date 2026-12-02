// POST /api/ett/assinatura  (público)
// Assinatura da Trilha de Dedicação do ETT: R$37/mês ou R$370/ano ([[ett]]).
//
// Diferente de todo o resto do checkout público, aqui não nasce um pagamento e sim
// uma SUBSCRIPTION no Asaas — ela gera um pagamento por ciclo, e cada ciclo cobrado
// é materializado como venda pelo webhook (db.materializarCicloAssinatura), caindo
// na aba do produto graças ao produto_slug.
//
// Forma de pagamento (26/11/2026, regra em lib/ett.ts → cobrancaEtt): PIX pelo preço
// cheio; cartão com juros pagos pelo cliente; boleto saiu.
//  - Subscription com billingType PIX ou CREDIT_CARD. No cartão, sem tokenizar nada
//    aqui: o cliente digita o cartão na 1ª fatura do Asaas e as próximas cobranças
//    saem sozinhas (comportamento documentado do Asaas para assinatura com cartão).
//  - Anual no cartão NÃO é subscription (o Asaas não parcela assinatura): vira uma
//    cobrança única parcelada 1–12x pelo pipeline comum (criarCobranca), gravada com
//    curso_slug = ETT_ASSINATURA_SLUG para cair na mesma aba do painel.
import { NextResponse } from 'next/server'
import {
  criarAssinatura,
  vincularAssinaturaAsaas,
  apagarAssinatura,
  assinaturaAtivaDoProduto,
} from '@/lib/db'
import { findOrCreateCustomer, createSubscription, getSubscriptionPayments } from '@/lib/asaas'
import { cpfCnpjValido } from '@/lib/validacao-doc'
import { onlyDigits, todayPlusDays } from '@/lib/format'
import { getPlanoEtt, cobrancaEtt, ETT_ASSINATURA_SLUG, type CobrancaEtt } from '@/lib/ett'
import { criarCobranca } from '@/lib/cobranca-pipeline'
import { barrarRobo } from '@/lib/antibot'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

interface Body {
  nome?: string
  email?: string
  cpf_cnpj?: string
  telefone?: string
  /** id do plano ([[ett]]) — o VALOR vem daqui pelo servidor, nunca do client */
  plano?: string
  /** 'pix' | 'cartao' — ausente = 'pix' (form antigo em cache não quebra) */
  forma?: string
  /** só no anual com cartão (1–12) */
  parcelas?: number
  consentimento?: boolean
}

/** Link da cobrança que o cliente ainda pode pagar (a do ciclo corrente). */
async function linkPrimeiraCobranca(subscriptionId: string): Promise<string | null> {
  try {
    const pagamentos = await getSubscriptionPayments(subscriptionId)
    const pagavel = pagamentos.find(
      (p) => (p.status === 'PENDING' || p.status === 'OVERDUE') && !!p.invoiceUrl
    )
    return pagavel?.invoiceUrl ?? null
  } catch (e) {
    // Assinatura já existe no Asaas; só não conseguimos o link agora.
    console.error('Falha ao buscar cobranças da assinatura:', e)
    return null
  }
}

export async function POST(request: Request) {
  let b: Body
  try {
    b = (await request.json()) as Body
  } catch {
    return NextResponse.json({ error: 'JSON inválido' }, { status: 400 })
  }
  const robo = await barrarRobo(request, b)
  if (robo) return robo

  const plano = getPlanoEtt(b.plano)
  if (!plano) return NextResponse.json({ error: 'Plano inválido' }, { status: 400 })
  const cobranca = cobrancaEtt(b.plano, b.forma ?? 'pix', b.parcelas)
  if (!cobranca) return NextResponse.json({ error: 'Forma de pagamento ou parcelamento inválido' }, { status: 400 })
  if (!b.nome || b.nome.trim().length < 3) return NextResponse.json({ error: 'Nome inválido' }, { status: 400 })
  if (!b.email || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(b.email)) {
    return NextResponse.json({ error: 'E-mail inválido' }, { status: 400 })
  }
  const cpf = onlyDigits(b.cpf_cnpj)
  if (!cpfCnpjValido(cpf)) {
    return NextResponse.json({ error: 'CPF/CNPJ inválido (dígito verificador não confere)' }, { status: 400 })
  }
  const tel = onlyDigits(b.telefone)
  if (tel.length !== 10 && tel.length !== 11) {
    return NextResponse.json({ error: 'Telefone inválido (DDD + número, 10 ou 11 dígitos)' }, { status: 400 })
  }
  if (b.consentimento !== true) {
    return NextResponse.json({ error: 'É necessário aceitar os termos de uso dos dados (LGPD)' }, { status: 400 })
  }

  const nome = b.nome.trim()
  const email = b.email.trim().toLowerCase()

  // Já assina? Devolve a cobrança em aberto em vez de criar uma segunda recorrência.
  const existente = await assinaturaAtivaDoProduto(ETT_ASSINATURA_SLUG, email)
  if (existente) {
    const url = existente.asaas_subscription_id ? await linkPrimeiraCobranca(existente.asaas_subscription_id) : null
    return NextResponse.json({ ok: true, duplicada: true, invoiceUrl: url, id: existente.id })
  }

  if (cobranca.modo === 'parcelado') return anualNoCartao(cobranca, { nome, email, cpf, tel })
  const valorReais = cobranca.valorCentavos / 100

  // 1. Registra a assinatura antes do Asaas (mesma ordem do fluxo do admin).
  let assinId: number
  try {
    const a = await criarAssinatura({
      produto_slug: ETT_ASSINATURA_SLUG,
      nome,
      email,
      cpf_cnpj: cpf,
      telefone: tel,
      billing_type: cobranca.billingType,
      valor_centavos: cobranca.valorCentavos,
      cycle: cobranca.cycle,
      descricao: cobranca.descricao,
    })
    assinId = a.id
  } catch (e) {
    console.error('Falha ao registrar assinatura ETT:', e)
    return NextResponse.json({ error: 'Falha ao registrar a assinatura. Tenta de novo.' }, { status: 500 })
  }

  // 2+3. Cliente + subscription no Asaas. Se qualquer um falhar, some com a linha
  // órfã — senão a trava de duplicidade barra o cliente numa assinatura que não existe.
  try {
    const customer = await findOrCreateCustomer({
      name: nome,
      email,
      cpfCnpj: cpf,
      mobilePhone: tel,
    })
    const sub = await createSubscription({
      customerId: customer.id,
      billingType: cobranca.billingType,
      valueReais: valorReais,
      cycle: cobranca.cycle,
      nextDueDate: todayPlusDays(3),
      description: cobranca.descricao,
      externalReference: `${ETT_ASSINATURA_SLUG}:${assinId}`,
    })
    await vincularAssinaturaAsaas(assinId, { asaas_subscription_id: sub.id, asaas_customer_id: customer.id })
    const invoiceUrl = await linkPrimeiraCobranca(sub.id)
    return NextResponse.json({ ok: true, id: assinId, invoiceUrl, valor: valorReais })
  } catch (e) {
    await apagarAssinatura(assinId).catch(() => {})
    // Detalhe do Asaas fica no log: esta rota é pública, e a mensagem crua expõe
    // endpoint e documento na tela do cliente (no admin a gente devolve crua).
    console.error('Falha ao criar assinatura ETT no Asaas:', e)
    return NextResponse.json(
      { error: 'Não conseguimos criar sua assinatura agora. Tenta de novo em instantes.' },
      { status: 502 }
    )
  }
}

/**
 * Anual no cartão: cobrança única parcelada (1–12x, juros pagos pelo cliente). Mesmo
 * pipeline dos outros checkouts — anti-duplicação (10 min), inscrição pending antes do
 * Asaas, rollback se o Asaas falhar. NÃO passa pelo processarCheckout de propósito: lá
 * vale "1 compra paga por CPF por produto", e isso barraria a renovação do ano seguinte.
 */
async function anualNoCartao(
  c: Extract<CobrancaEtt, { modo: 'parcelado' }>,
  p: { nome: string; email: string; cpf: string; tel: string }
) {
  const r = await criarCobranca({
    dedupe: { curso_slug: ETT_ASSINATURA_SLUG, cpf_cnpj: p.cpf, valor_centavos: c.totalCentavos,
              billing_type: 'CREDIT_CARD' },
    inscricao: {
      curso_slug: ETT_ASSINATURA_SLUG, lote: 'unico', tipo_ingresso: 'anual-cartao',
      nome: p.nome, email: p.email, cpf_cnpj: p.cpf, telefone: p.tel,
      billing_type: 'CREDIT_CARD', valor_centavos: c.totalCentavos, installments: c.parcelas,
      utm_source: null, utm_medium: null, utm_campaign: null, utm_content: null, utm_term: null,
      empresa: null, cargo: null, pessoa_tipo: p.cpf.length === 14 ? 'PJ' : 'PF',
      razao_social: null, nf_endereco: null, como_conheceu: null,
      consentimento_lgpd: true, consentimento_em: new Date().toISOString(),
    },
    customer: { name: p.nome, email: p.email, cpfCnpj: p.cpf, mobilePhone: p.tel },
    asaas: {
      billingType: 'CREDIT_CARD',
      valueReais: c.totalCentavos / 100,
      description: c.descricao,
      externalReference: `${ETT_ASSINATURA_SLUG}:anual-cartao`,
      dueDate: todayPlusDays(3),
      installmentCount: c.parcelas > 1 ? c.parcelas : undefined,
      installmentValueReais: c.parcelas > 1 ? c.valorParcelaReais : undefined,
    },
  })
  if (r.tipo === 'duplicada') {
    return NextResponse.json({ ok: true, invoiceUrl: r.inscricao.asaas_invoice_url,
                               valor: r.inscricao.valor_centavos / 100, duplicada: true })
  }
  if (r.tipo === 'erro_db') {
    return NextResponse.json({ error: 'Falha ao registrar o pedido. Tenta de novo.' }, { status: 500 })
  }
  if (r.tipo === 'erro_asaas') {
    console.error('Falha ao criar cobrança anual ETT no Asaas:', r.mensagem)
    return NextResponse.json(
      { error: 'Não conseguimos criar sua cobrança agora. Tenta de novo em instantes.' },
      { status: 502 }
    )
  }
  return NextResponse.json({ ok: true, id: r.inscricaoId, invoiceUrl: r.payment.invoiceUrl,
                             valor: c.totalCentavos / 100 })
}
