// Barreira anti-robô dos checkouts públicos. Duas camadas, as duas checadas no SERVIDOR
// (o robô de 01/12/2026 chamou a API direto, sem passar pelo formulário):
//
// 1. Campo-isca (honeypot): o formulário tem um campo `website` invisível e fora do
//    tab. Humano não vê e não preenche; robô que preenche tudo preenche. Veio
//    preenchido → recusa. Custa zero e vale desde o primeiro deploy.
// 2. Cloudflare Turnstile (captcha): o formulário manda `cf_turnstile_token`, o
//    servidor confere no siteverify. Só vale com TURNSTILE_SECRET_KEY configurada;
//    sem ela a camada fica desligada (log de aviso), pra o deploy não travar venda
//    antes das chaves existirem.
//
// Se o Cloudflare estiver fora do ar, a camada 2 deixa passar (com log) — perder
// venda real por queda de terceiro é pior que um robô a mais; a isca segue ativa.
import { NextResponse } from 'next/server'

export const CAMPO_ISCA = 'website'
export const CAMPO_TOKEN = 'cf_turnstile_token'

const SITEVERIFY = 'https://challenges.cloudflare.com/turnstile/v0/siteverify'
const MSG_ROBO = 'Não foi possível processar a inscrição. Recarregue a página e tente de novo.'
const MSG_CAPTCHA = 'Confirme a verificação anti-robô e tente de novo.'

/** Campo-isca preenchido (ou adulterado) = robô. Ausente ou vazio = ok. */
export function iscaDisparada(body: unknown): boolean {
  if (!body || typeof body !== 'object' || Array.isArray(body)) return true
  const v = (body as Record<string, unknown>)[CAMPO_ISCA]
  if (v === undefined || v === null) return false
  if (typeof v !== 'string') return true
  return v.trim() !== ''
}

export type ResultadoTurnstile = 'ok' | 'invalido' | 'desligado' | 'indisponivel'

/** Confere o token no Cloudflare. `fetchImpl` existe pro teste. */
export async function verificarTurnstile(
  token: unknown,
  ip: string | null,
  secret: string | undefined = process.env.TURNSTILE_SECRET_KEY,
  fetchImpl: typeof fetch = fetch
): Promise<ResultadoTurnstile> {
  if (!secret) return 'desligado'
  if (typeof token !== 'string' || token.length === 0 || token.length > 2048) return 'invalido'
  const form = new URLSearchParams({ secret, response: token })
  if (ip) form.set('remoteip', ip)
  try {
    const r = await fetchImpl(SITEVERIFY, { method: 'POST', body: form, signal: AbortSignal.timeout(5000) })
    if (!r.ok) return 'indisponivel'
    const d = (await r.json()) as { success?: boolean }
    return d.success === true ? 'ok' : 'invalido'
  } catch {
    return 'indisponivel'
  }
}

function ipDe(request: Request): string | null {
  const xff = request.headers.get('x-forwarded-for')
  return xff ? xff.split(',')[0].trim() || null : request.headers.get('x-real-ip')
}

/**
 * Chame logo depois de ler o JSON. Devolve a resposta de recusa, ou null se passou.
 * O log leva rota e motivo, nunca dado pessoal.
 */
export async function barrarRobo(request: Request, body: unknown): Promise<NextResponse | null> {
  const rota = new URL(request.url).pathname
  if (iscaDisparada(body)) {
    console.warn(`[antibot] isca disparada em ${rota}`)
    return NextResponse.json({ error: MSG_ROBO }, { status: 400 })
  }
  const token = (body as Record<string, unknown>)[CAMPO_TOKEN]
  const r = await verificarTurnstile(token, ipDe(request))
  if (r === 'invalido') {
    console.warn(`[antibot] turnstile recusou em ${rota}`)
    return NextResponse.json({ error: MSG_CAPTCHA }, { status: 400 })
  }
  if (r === 'indisponivel') console.warn(`[antibot] turnstile indisponível em ${rota} — deixou passar`)
  if (r === 'desligado') console.warn(`[antibot] TURNSTILE_SECRET_KEY ausente — captcha desligado (${rota})`)
  return null
}
