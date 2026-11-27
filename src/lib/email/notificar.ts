// A BORDA do e-mail: quem decide se manda, garante que manda uma vez só, e nunca
// deixa uma falha de e-mail derrubar o que importa (o webhook do Asaas).
//
// Regra da casa: e-mail é efeito colateral. Toda função aqui engole o próprio
// erro e loga — quem chama não precisa de try/catch nem de await pra correção.

import { reservarEnvioConfirmacao, liberarEnvioConfirmacao, type InscricaoRow } from '@/lib/db'
import { conteudoCompraConfirmada, conteudoInscricaoGratuita } from '@/lib/email/conteudo'
import { baseUrl, enviarAvisoVenda, enviarCompraConfirmada } from '@/lib/email/enviar'
import { conteudoAvisoVenda, deveAvisar } from '@/lib/email/aviso-venda'

/**
 * Manda a confirmação de pagamento de uma inscrição já marcada como paga.
 * Idempotente por `email_confirmacao_em` — chamar de novo não manda de novo.
 */
export async function notificarPagamentoConfirmado(row: InscricaoRow): Promise<void> {
  try {
    if (row.status !== 'paid') return
    if (!row.email || !row.email.includes('@')) return

    // Reserva ANTES de enviar: dois webhooks simultâneos, um e-mail só.
    if (!(await reservarEnvioConfirmacao(row.id))) return

    // Aviso pra nós (ETT: fulfillment manual). Pega carona na mesma reserva — sai
    // uma vez por pagamento — e não espera nem depende do e-mail do cliente.
    if (deveAvisar(row.curso_slug)) {
      const a = await enviarAvisoVenda(conteudoAvisoVenda(row, baseUrl()))
      if (!a.ok) console.error(`Falha no aviso interno da inscricao ${row.id}: ${a.erro}`)
    }

    const r = await enviarCompraConfirmada({
      para: row.email,
      conteudo: conteudoCompraConfirmada({
        nome: row.nome,
        produtoSlug: row.curso_slug,
        valorCentavos: row.valor_centavos,
        tipoIngresso: row.tipo_ingresso,
        quantidade: row.quantidade,
      }),
    })

    if (r.ok) {
      console.log(`E-mail de confirmação enviado (inscricao ${row.id}, ${row.email}, resend ${r.id})`)
      return
    }

    // Devolve a reserva pra próxima tentativa (o Asaas reenvia o webhook).
    await liberarEnvioConfirmacao(row.id).catch(() => {})
    console.error(`Falha ao enviar confirmação da inscricao ${row.id}: ${r.erro}`)
  } catch (e) {
    console.error('Falha inesperada ao notificar pagamento confirmado:', e)
  }
}

/**
 * Confirmação de inscrição GRATUITA (tipo de R$ 0). Sem Asaas não há webhook, então
 * quem chama é o próprio checkout, logo depois de confirmar a inscrição. Mesma trava
 * de `email_confirmacao_em` — e mesma regra: nunca derruba a inscrição.
 */
export async function notificarInscricaoGratuita(row: Pick<InscricaoRow, 'id' | 'email' | 'nome' | 'curso_slug'>): Promise<void> {
  try {
    if (!row.email || !row.email.includes('@')) return
    if (!(await reservarEnvioConfirmacao(row.id))) return

    const r = await enviarCompraConfirmada({
      para: row.email,
      conteudo: conteudoInscricaoGratuita({ nome: row.nome, produtoSlug: row.curso_slug }),
    })

    if (r.ok) {
      console.log(`E-mail de inscrição gratuita enviado (inscricao ${row.id}, ${row.email}, resend ${r.id})`)
      return
    }
    await liberarEnvioConfirmacao(row.id).catch(() => {})
    console.error(`Falha ao enviar confirmação gratuita da inscricao ${row.id}: ${r.erro}`)
  } catch (e) {
    console.error('Falha inesperada ao notificar inscrição gratuita:', e)
  }
}
