// Aviso INTERNO de venda: quando alguém paga, um e-mail curto vai pra nós (destino
// dos alertas: EMAIL_ALERTAS, senão EMAIL_RESPONDER_PARA). Pedido do Binhara em
// 27/11/2026 para o ETT, que tem fulfillment MANUAL: sem o aviso, a conta do aluno
// só é aberta quando alguém lembra de olhar o painel.
//
// Módulo puro (sem Resend, sem env, sem DB), como conteudo.ts. Quer avisar de outro
// produto? Põe o slug em PRODUTOS_COM_AVISO.

import { ETT_ASSINATURA_SLUG } from '@/lib/ett'
import { valorBRL } from '@/lib/email/conteudo'

/** curso_slug que geram aviso interno a cada pagamento confirmado. */
export const PRODUTOS_COM_AVISO: ReadonlySet<string> = new Set([
  'ett-adesao', // ativação acompanhada R$97
  ETT_ASSINATURA_SLUG, // Trilha de Dedicação: cada ciclo pago (mensal, anual, renovação)
])

export interface DadosAviso {
  id: number
  curso_slug: string
  tipo_ingresso: string | null
  nome: string
  email: string
  telefone: string | null
  cpf_cnpj: string
  billing_type: string
  valor_centavos: number
  installments: number
  como_conheceu: string | null
  /** venda marcada como teste no painel: o assunto avisa */
  is_teste?: boolean
}

export function deveAvisar(cursoSlug: string): boolean {
  return PRODUTOS_COM_AVISO.has(cursoSlug)
}

/** Nome do produto como a gente fala dele, não o slug. */
export function rotuloProduto(d: Pick<DadosAviso, 'curso_slug' | 'tipo_ingresso' | 'como_conheceu'>): string {
  if (d.curso_slug === 'ett-adesao') return 'ETT — Ativação acompanhada'
  if (d.curso_slug === ETT_ASSINATURA_SLUG) {
    // Anual no cartão é cobrança parcelada (tipo 'anual-cartao'); os ciclos de
    // assinatura carregam a descrição do plano em como_conheceu ("Assinatura: …(mensal)").
    if (d.tipo_ingresso === 'anual-cartao') return 'ETT — Dedicação anual (cartão)'
    const desc = (d.como_conheceu ?? '').toLowerCase()
    if (desc.includes('(anual)')) return 'ETT — Dedicação anual'
    if (desc.includes('(mensal)')) return 'ETT — Dedicação mensal'
    return 'ETT — Dedicação'
  }
  return d.curso_slug
}

const MEIO: Record<string, string> = { PIX: 'PIX', CREDIT_CARD: 'cartão', BOLETO: 'boleto' }

export function conteudoAvisoVenda(d: DadosAviso, urlAdmin: string): { assunto: string; texto: string } {
  const produto = rotuloProduto(d)
  const meio = MEIO[d.billing_type] ?? d.billing_type
  const parcelas = d.installments > 1 ? ` em ${d.installments}x` : ''
  const linhas = [
    `${produto} — pagamento confirmado`,
    '',
    `Nome: ${d.nome}`,
    `E-mail: ${d.email}`,
    `WhatsApp: ${d.telefone ?? '—'}`,
    `CPF/CNPJ: ${d.cpf_cnpj}`,
    `Valor: ${valorBRL(d.valor_centavos)} no ${meio}${parcelas}`,
    '',
    `Venda #${d.id}: ${urlAdmin}/admin/vendas/${d.id}`,
  ]
  return {
    assunto: `${d.is_teste ? '[TESTE] ' : ''}💰 ${produto}: ${d.nome} — ${valorBRL(d.valor_centavos)}`,
    texto: linhas.join('\n'),
  }
}
