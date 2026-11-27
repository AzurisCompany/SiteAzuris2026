import { describe, expect, it } from 'vitest'
import { conteudoAvisoVenda, deveAvisar, rotuloProduto, type DadosAviso } from '@/lib/email/aviso-venda'

const base: DadosAviso = {
  id: 501, curso_slug: 'ett-adesao', tipo_ingresso: null, nome: 'Maria Souza',
  email: 'maria@exemplo.com', telefone: '41999990000', cpf_cnpj: '12345678900',
  billing_type: 'PIX', valor_centavos: 9700, installments: 1, como_conheceu: null,
}

describe('aviso interno de venda', () => {
  it('avisa só da ativação e da Dedicação do ETT', () => {
    expect(deveAvisar('ett-adesao')).toBe(true)
    expect(deveAvisar('ett-assinatura')).toBe(true)
    expect(deveAvisar('ett-aceleracao')).toBe(false)
    expect(deveAvisar('dss-2026')).toBe(false)
  })

  it('distingue mensal, anual e anual no cartão', () => {
    const a = { curso_slug: 'ett-assinatura', tipo_ingresso: null }
    expect(rotuloProduto({ ...a, como_conheceu: 'Assinatura: ETT — Trilha de Dedicação (mensal)' })).toBe('ETT — Dedicação mensal')
    expect(rotuloProduto({ ...a, como_conheceu: 'Assinatura: ETT — Trilha de Dedicação (anual)' })).toBe('ETT — Dedicação anual')
    expect(rotuloProduto({ ...a, tipo_ingresso: 'anual-cartao', como_conheceu: null })).toBe('ETT — Dedicação anual (cartão)')
  })

  it('traz contato, valor e link da venda', () => {
    const { assunto, texto } = conteudoAvisoVenda(base, 'https://azuris.com.br')
    expect(assunto).toBe('💰 ETT — Ativação acompanhada: Maria Souza — R$ 97,00')
    expect(texto).toContain('maria@exemplo.com')
    expect(texto).toContain('41999990000')
    expect(texto).toContain('R$ 97,00 no PIX')
    expect(texto).toContain('https://azuris.com.br/admin/vendas/501')
  })

  it('marca teste e parcelas', () => {
    const { assunto, texto } = conteudoAvisoVenda(
      { ...base, is_teste: true, billing_type: 'CREDIT_CARD', installments: 3, valor_centavos: 10280 }, 'x')
    expect(assunto.startsWith('[TESTE] ')).toBe(true)
    expect(texto).toContain('no cartão em 3x')
  })
})
