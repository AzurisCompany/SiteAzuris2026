import { listarTipos, type TipoIngresso } from '@/lib/tipos-ingresso'
import { labelProduto, CHECKOUT_URL } from '@/lib/admin-queries'
import { EVENTO_GU_SLUG } from '@/app/gubigdata/evento'
import { CAFE_SLUG } from '@/app/cafe-networking/evento'
import IngressosManager from './IngressosManager'
import { exigirAdmin } from '@/lib/admin-auth'

export const dynamic = 'force-dynamic'

// Produtos cujo checkout consome o catálogo de tipos. O `checkout` é a base do
// link `?tipo=` dos ingressos ocultos.
const PRODUTOS_COM_TIPOS: Array<{ slug: string; nome: string; checkout: string }> = [
  // FullPass com vendas encerradas (08/10/2026): fica na lista pros tipos antigos, sem checkout no ar.
  { slug: 'dss-2026', nome: labelProduto('dss-2026'), checkout: '/dssbr-2026/inscricao' },
  { slug: EVENTO_GU_SLUG, nome: labelProduto(EVENTO_GU_SLUG), checkout: CHECKOUT_URL[EVENTO_GU_SLUG] },
  { slug: CAFE_SLUG, nome: labelProduto(CAFE_SLUG), checkout: CHECKOUT_URL[CAFE_SLUG] },
  { slug: 'camiseta-dss-2026', nome: labelProduto('camiseta-dss-2026'), checkout: CHECKOUT_URL['camiseta-dss-2026'] },
  { slug: 'camiseta-congressista-dss-2026', nome: labelProduto('camiseta-congressista-dss-2026'), checkout: CHECKOUT_URL['camiseta-congressista-dss-2026'] },
  { slug: 'dss-2027-preload', nome: labelProduto('dss-2027-preload'), checkout: CHECKOUT_URL['dss-2027-preload'] },
]

export default async function IngressosPage() {
  await exigirAdmin()
  let tipos: TipoIngresso[] = []
  let erro: string | null = null
  try {
    tipos = await listarTipos()
  } catch (e) {
    erro = e instanceof Error ? e.message : 'Erro ao consultar o banco.'
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold">Tipos de ingresso</h1>
        <p className="mt-1 text-sm text-[var(--text-muted)]">
          Cadastre as variantes de um produto (ex.: Estudante, Profissional, VIP, Gratuito). Os checkouts (DSSBR, GU BigData)
          mostram os tipos <strong>ativos</strong> e cobram o valor que você definir aqui. Preço R$ 0,00 = ingresso gratuito
          (só cadastra, sem cobrança). Sem nenhum tipo, o checkout usa o preço único padrão. Tipo{' '}
          <strong>oculto</strong> não aparece na lista: só compra quem recebe o link.
        </p>
      </div>

      {erro && (
        <div className="rounded-lg border border-red-500/30 bg-red-500/10 px-4 py-3 text-sm text-red-300">
          Falha ao carregar: {erro}. Rodou a migration? (POST /api/admin/migrate)
        </div>
      )}

      <IngressosManager tiposIniciais={tipos} produtos={PRODUTOS_COM_TIPOS} />
    </div>
  )
}
