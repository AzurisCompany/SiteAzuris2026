import { describe, it, expect } from 'vitest'
import {
  PLANOS_ETT, getPlanoEtt, economiaAnualCentavos, ETT_ASSINATURA_SLUG,
  cobrancaEtt, mensalCartaoCentavos, parcelasAnual, MAX_PARCELAS_ANUAL,
} from '@/lib/ett'
import { PRODUTOS } from '@/lib/produtos'
import { PRODUTO_TAB } from '@/lib/admin-queries'

describe('planos da assinatura do ETT', () => {
  it('mensal e anual são os preços anunciados na home do ETT', () => {
    expect(getPlanoEtt('mensal')?.valorCentavos).toBe(3700)
    expect(getPlanoEtt('anual')?.valorCentavos).toBe(37000)
  })

  it('cada plano tem o ciclo certo no Asaas — trocar isso muda a frequência da cobrança', () => {
    expect(getPlanoEtt('mensal')?.cycle).toBe('MONTHLY')
    expect(getPlanoEtt('anual')?.cycle).toBe('YEARLY')
  })

  it('recusa plano fora da lista — o id vem do client, o preço não', () => {
    expect(getPlanoEtt('gratis')).toBeNull()
    expect(getPlanoEtt('')).toBeNull()
    expect(getPlanoEtt(undefined)).toBeNull()
    expect(getPlanoEtt('MENSAL')).toBeNull() // case-sensitive de propósito
  })

  it('o anual economiza exatamente 2 mensalidades', () => {
    const mensal = getPlanoEtt('mensal')!.valorCentavos
    expect(economiaAnualCentavos()).toBe(2 * mensal)
    // A promessa da home é "dois meses de desconto": anual = 10 mensalidades.
    expect(getPlanoEtt('anual')!.valorCentavos).toBe(10 * mensal)
  })

  it('toda descrição vai identificável na fatura do cliente', () => {
    for (const p of PLANOS_ETT) {
      expect(p.descricao).toContain('ETT')
      expect(p.descricao.length).toBeGreaterThan(10)
    }
  })
})

describe('produtos do ETT no painel', () => {
  it('ativação acompanhada é cobrança única de R$97, sem desconto e sem âncora', () => {
    const p = PRODUTOS['ett-adesao']
    expect(p.precoCentavos).toBe(9700)
    expect(p.pixDescontoPct).toBe(0)
    expect(p.cartaoAcrescimoPct).toBe(0)
    expect(p.precoDeVendaCentavos).toBe(0)
  })

  it('adesão não trava PJ por endereço — é produto de pessoa física', () => {
    expect(PRODUTOS['ett-adesao'].enderecoObrigatorioPJ).toBe(false)
  })

  it('os três slugs têm aba no painel — senão a venda cai numa aba sem nome', () => {
    expect(PRODUTO_TAB['ett-adesao']).toBeTruthy()
    expect(PRODUTO_TAB[ETT_ASSINATURA_SLUG]).toBeTruthy()
    expect(PRODUTO_TAB['ett-aceleracao']).toBeTruthy()
  })

  it('Trilha de Aceleração não cobra nada — preço zero no registry', () => {
    const p = PRODUTOS['ett-aceleracao']
    expect(p.precoCentavos).toBe(0)
    expect(p.precoDeVendaCentavos).toBe(0)
    expect(p.telefoneObrigatorio).toBe(true)
  })
})

describe('forma de pagamento da Trilha de Dedicação (26/11/2026)', () => {
  it('PIX é o preço cheio, em assinatura, nos dois planos', () => {
    expect(cobrancaEtt('mensal', 'pix')).toMatchObject({ modo: 'assinatura', billingType: 'PIX', valorCentavos: 3700, cycle: 'MONTHLY' })
    expect(cobrancaEtt('anual', 'pix')).toMatchObject({ modo: 'assinatura', billingType: 'PIX', valorCentavos: 37000, cycle: 'YEARLY' })
  })

  it('mensal no cartão = R$37 + 2,99% (R$38,11), assinatura que renova no cartão', () => {
    expect(mensalCartaoCentavos()).toBe(3811)
    expect(cobrancaEtt('mensal', 'cartao')).toMatchObject({ modo: 'assinatura', billingType: 'CREDIT_CARD', valorCentavos: 3811 })
  })

  it('anual no cartão = cobrança parcelada 1–12x com juros pagos pelo cliente', () => {
    expect(cobrancaEtt('anual', 'cartao', 1)).toMatchObject({ modo: 'parcelado', parcelas: 1, totalCentavos: 37000 })
    expect(cobrancaEtt('anual', 'cartao', 12)).toMatchObject({ parcelas: 12, valorParcelaReais: 37.15, totalCentavos: 44580 })
    expect(cobrancaEtt('anual', 'cartao', 5)).toMatchObject({ valorParcelaReais: 80.77, totalCentavos: 40385 })
    expect(cobrancaEtt('anual', 'cartao')).toMatchObject({ parcelas: 1 }) // sem parcelas = à vista
  })

  it('recusa o que não foi decidido: boleto, 13x, 0x, parcela quebrada, plano inexistente', () => {
    expect(cobrancaEtt('mensal', 'boleto')).toBeNull()
    expect(cobrancaEtt('anual', 'cartao', MAX_PARCELAS_ANUAL + 1)).toBeNull()
    expect(cobrancaEtt('anual', 'cartao', 0)).toBeNull()
    expect(cobrancaEtt('anual', 'cartao', 2.5)).toBeNull()
    expect(cobrancaEtt('semestral', 'pix')).toBeNull()
  })

  it('as opções da tela batem com o que o servidor cobra', () => {
    for (const o of parcelasAnual()) {
      const c = cobrancaEtt('anual', 'cartao', o.n)
      expect(c && c.modo === 'parcelado' && c.totalCentavos).toBe(Math.round(o.totalReais * 100))
    }
  })
})
