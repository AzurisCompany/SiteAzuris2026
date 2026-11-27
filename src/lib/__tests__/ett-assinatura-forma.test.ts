import { describe, it, expect, vi, beforeEach } from 'vitest'

// Rota pública da Trilha de Dedicação: PIX/cartão viram subscription com o billingType
// certo; anual no cartão vira cobrança parcelada (o Asaas não parcela assinatura).
const criarCobranca = vi.fn()
const createSubscription = vi.fn()
const criarAssinatura = vi.fn()

vi.mock('@/lib/db', () => ({
  criarAssinatura: (...a: unknown[]) => criarAssinatura(...a),
  vincularAssinaturaAsaas: async () => {},
  apagarAssinatura: async () => {},
  assinaturaAtivaDoProduto: async () => null,
}))
vi.mock('@/lib/asaas', () => ({
  findOrCreateCustomer: async () => ({ id: 'cus_1' }),
  createSubscription: (...a: unknown[]) => createSubscription(...a),
  getSubscriptionPayments: async () => [{ status: 'PENDING', invoiceUrl: 'https://asaas/fatura-sub' }],
}))
vi.mock('@/lib/cobranca-pipeline', () => ({ criarCobranca: (...a: unknown[]) => criarCobranca(...a) }))

const { POST } = await import('@/app/api/ett/assinatura/route')

const BASE = { nome: 'Fulana Teste', email: 'f@t.com', cpf_cnpj: '52998224725', telefone: '41999999999', consentimento: true }
const post = (extra: Record<string, unknown>) =>
  POST(new Request('http://x/api/ett/assinatura', { method: 'POST', body: JSON.stringify({ ...BASE, ...extra }) }))

beforeEach(() => {
  criarCobranca.mockReset()
  createSubscription.mockReset().mockResolvedValue({ id: 'sub_1' })
  criarAssinatura.mockReset().mockResolvedValue({ id: 7 })
})

describe('POST /api/ett/assinatura — forma de pagamento', () => {
  it('mensal no PIX: subscription PIX de R$37', async () => {
    const r = await post({ plano: 'mensal', forma: 'pix' })
    expect(r.status).toBe(200)
    expect(createSubscription).toHaveBeenCalledWith(expect.objectContaining({ billingType: 'PIX', valueReais: 37, cycle: 'MONTHLY' }))
    expect(criarAssinatura).toHaveBeenCalledWith(expect.objectContaining({ billing_type: 'PIX', valor_centavos: 3700 }))
  })

  it('mensal no cartão: subscription CREDIT_CARD de R$38,11', async () => {
    await post({ plano: 'mensal', forma: 'cartao' })
    expect(createSubscription).toHaveBeenCalledWith(expect.objectContaining({ billingType: 'CREDIT_CARD', valueReais: 38.11 }))
  })

  it('form antigo sem `forma` continua funcionando como PIX', async () => {
    await post({ plano: 'anual' })
    expect(createSubscription).toHaveBeenCalledWith(expect.objectContaining({ billingType: 'PIX', valueReais: 370, cycle: 'YEARLY' }))
  })

  it('anual no cartão 12x: cobrança parcelada, sem subscription, na aba da assinatura', async () => {
    criarCobranca.mockResolvedValue({ tipo: 'criada', inscricaoId: 9, payment: { invoiceUrl: 'https://asaas/fatura-12x' } })
    const r = await post({ plano: 'anual', forma: 'cartao', parcelas: 12 })
    expect(await r.json()).toMatchObject({ ok: true, invoiceUrl: 'https://asaas/fatura-12x', valor: 445.8 })
    expect(createSubscription).not.toHaveBeenCalled()
    const arg = criarCobranca.mock.calls[0][0]
    expect(arg.inscricao).toMatchObject({ curso_slug: 'ett-assinatura', installments: 12, valor_centavos: 44580 })
    expect(arg.asaas).toMatchObject({ billingType: 'CREDIT_CARD', installmentCount: 12, installmentValueReais: 37.15 })
  })

  it('recusa boleto e 13x com 400, sem tocar no Asaas', async () => {
    expect((await post({ plano: 'mensal', forma: 'boleto' })).status).toBe(400)
    expect((await post({ plano: 'anual', forma: 'cartao', parcelas: 13 })).status).toBe(400)
    expect(createSubscription).not.toHaveBeenCalled()
    expect(criarCobranca).not.toHaveBeenCalled()
  })

  it('falha do Asaas no anual parcelado vira 502 sem expor o detalhe', async () => {
    criarCobranca.mockResolvedValue({ tipo: 'erro_asaas', mensagem: 'detalhe interno' })
    const r = await post({ plano: 'anual', forma: 'cartao', parcelas: 3 })
    expect(r.status).toBe(502)
    expect(JSON.stringify(await r.json())).not.toContain('detalhe interno')
  })
})
