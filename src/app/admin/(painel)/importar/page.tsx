import Link from 'next/link'
import { cobrancasForaDoBanco, type CobrancaFora } from '@/lib/importar-asaas'
import { brl } from '@/lib/admin-queries'
import ImportarButton from './ImportarButton'
import { exigirAdmin } from '@/lib/admin-auth'

export const dynamic = 'force-dynamic'

function fmtYmd(ymd: string | null): string {
  if (!ymd) return '—'
  const [y, m, d] = ymd.split('-')
  if (!y || !m || !d) return ymd
  return `${d}/${m}/${y.slice(2)}`
}

const STATUS_BADGE: Record<string, { txt: string; cls: string }> = {
  paid: { txt: 'pago', cls: 'bg-[var(--accent-emerald)]/12 text-[var(--accent-emerald)]' },
  pending: { txt: 'pendente', cls: 'bg-orange-400/12 text-orange-400' },
  overdue: { txt: 'vencido', cls: 'bg-red-500/12 text-red-300' },
  cancelled: { txt: 'cancelado', cls: 'bg-[var(--azuris-surface)] text-[var(--text-muted)]' },
  refunded: { txt: 'estornado', cls: 'bg-red-500/12 text-red-300' },
}

const BILLING_LABEL: Record<string, string> = {
  PIX: 'PIX',
  CREDIT_CARD: 'Cartão',
  BOLETO: 'Boleto',
  UNDEFINED: 'A escolher',
}

function Linha({ c }: { c: CobrancaFora }) {
  const badge = STATUS_BADGE[c.statusNorm] ?? { txt: c.statusNorm, cls: 'bg-[var(--azuris-surface)] text-[var(--text-muted)]' }
  const parcelado = c.tipo === 'parcelado'
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-[var(--azuris-surface)] px-4 py-3 text-sm">
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-2">
          <span className="font-medium">{c.clienteNome ?? '— sem cliente'}</span>
          <span className={`rounded-full px-2 py-0.5 text-xs font-semibold ${badge.cls}`}>{badge.txt}</span>
          {parcelado && (
            <span className="rounded-full bg-[var(--azuris-cyan)]/12 px-2 py-0.5 text-xs font-semibold text-[var(--azuris-cyan)]">
              {c.parcelas}x · {c.statusLabel}
            </span>
          )}
        </div>
        <div className="mt-0.5 truncate text-xs text-[var(--text-muted)]">
          {c.descricao ?? 'sem descrição'}
        </div>
        <div className="mt-0.5 text-xs text-[var(--text-muted)]">
          {c.clienteEmail ?? ''}
          {c.clienteDoc ? ` · ${c.clienteDoc}` : ''}
          {parcelado ? ` · parcelamento ${c.importId}` : ` · fatura ${c.importId}`}
        </div>
      </div>
      <div className="flex items-center gap-4">
        <div className="text-right">
          <div className="font-semibold">{brl(c.valorCentavos)}</div>
          <div className="text-xs text-[var(--text-muted)]">
            {parcelado ? 'total · ' : ''}
            {BILLING_LABEL[c.billingType] ?? c.billingType} · venc. {fmtYmd(c.dueDate)}
          </div>
        </div>
        <ImportarButton tipo={c.tipo} importId={c.importId} parcelas={c.parcelas} />
      </div>
    </div>
  )
}

// Piso padrão: só cobranças criadas a partir de 06/2026 (não olhamos histórico antigo).
const DESDE_PADRAO = '2026-06-01'

export default async function ImportarPage({
  searchParams,
}: {
  searchParams: Promise<{ desde?: string }>
}) {
  await exigirAdmin()
  const sp = await searchParams
  const desde = /^\d{4}-\d{2}-\d{2}$/.test(sp.desde ?? '') ? (sp.desde as string) : DESDE_PADRAO

  let dados: Awaited<ReturnType<typeof cobrancasForaDoBanco>> | null = null
  let erro: string | null = null
  try {
    dados = await cobrancasForaDoBanco({ desde })
  } catch (e) {
    erro = e instanceof Error ? e.message : 'erro ao consultar o Asaas'
  }

  return (
    <div className="space-y-6">
      <div>
        <div className="flex items-center gap-2 text-sm text-[var(--text-muted)]">
          <Link href="/admin/saude" className="hover:text-[var(--azuris-cyan)]">
            ← Saúde &amp; reconciliação
          </Link>
        </div>
        <h1 className="mt-1 text-2xl font-bold">Importar cobranças do Asaas</h1>
        <p className="mt-1 text-sm text-[var(--text-muted)]">
          Cobranças que existem no Asaas mas não no nosso banco — normalmente criadas direto no painel.
          Importa cada uma como venda avulsa (bucket <span className="font-mono text-xs">avulso-asaas</span>),
          já com status, valor e líquido reais. Idempotente: reimportar não duplica.
        </p>
        <div className="mt-3 flex flex-wrap items-center gap-2 text-xs">
          <span className="text-[var(--text-muted)]">Criadas a partir de:</span>
          {[
            { label: 'jun/2026', v: '2026-06-01' },
            { label: 'jul/2026', v: '2026-07-01' },
            { label: '2026', v: '2026-01-01' },
          ].map((o) => (
            <Link
              key={o.v}
              href={`/admin/importar?desde=${o.v}`}
              className={`rounded-full border px-3 py-1 font-semibold transition-colors ${
                desde === o.v
                  ? 'border-[var(--azuris-cyan)]/50 bg-[var(--azuris-cyan)]/10 text-[var(--azuris-cyan)]'
                  : 'border-[var(--azuris-surface)] text-[var(--text-muted)] hover:border-[var(--azuris-cyan)]/40 hover:text-[var(--azuris-cyan)]'
              }`}
            >
              {o.label}
            </Link>
          ))}
          <span className="text-[var(--text-muted)]">· filtro atual: {fmtYmd(desde)}</span>
        </div>
      </div>

      {erro && (
        <div className="rounded-lg border border-red-500/30 bg-red-500/10 px-4 py-3 text-sm text-red-300">
          Não consegui puxar as cobranças do Asaas: {erro}
        </div>
      )}

      {dados && (
        <>
          <div className="flex flex-wrap items-center gap-3 text-sm text-[var(--text-muted)]">
            <span className="rounded-full bg-[var(--azuris-surface)] px-3 py-1">
              {dados.total} fora do banco
            </span>
            <span>{dados.escaneadas} escaneadas no Asaas (desde {fmtYmd(desde)})</span>
            {dados.truncado && (
              <span className="text-orange-400">⚠️ escaneamento truncado — pode haver mais além das primeiras páginas</span>
            )}
            {dados.total > dados.itens.length && (
              <span>mostrando as {dados.itens.length} primeiras</span>
            )}
          </div>

          {dados.itens.length === 0 ? (
            <div className="rounded-2xl border border-[var(--azuris-surface)] bg-[var(--azuris-deep)] p-6 text-center text-sm text-[var(--accent-emerald)]">
              ✓ Tudo mapeado — nenhuma cobrança do Asaas fora do banco.
            </div>
          ) : (
            <div className="space-y-2">
              {dados.itens.map((c) => (
                <Linha key={c.importId} c={c} />
              ))}
            </div>
          )}

          <p className="text-xs text-[var(--text-muted)]">
            ℹ️ Parceladas no cartão são <strong>agrupadas por parcelamento</strong> e importadas como
            <strong> uma venda só</strong> (valor = soma das parcelas). O selo{' '}
            <span className="font-mono">Nx · P/T pagas</span> mostra quantas parcelas já compensaram. Para
            evitar cobranças fora do sistema no futuro, crie avulsas pelo{' '}
            <Link href="/admin/cobranca" className="text-[var(--azuris-cyan)] hover:underline">/admin/cobranca</Link>{' '}
            em vez do painel do Asaas.
          </p>
        </>
      )}
    </div>
  )
}
