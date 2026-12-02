import { describe, it, expect, vi } from 'vitest'
import { iscaDisparada, verificarTurnstile, barrarRobo } from '@/lib/antibot'
import { lerCupom } from '@/lib/cupom'

describe('campo-isca', () => {
  it('ausente ou vazio passa', () => {
    expect(iscaDisparada({ nome: 'Ana' })).toBe(false)
    expect(iscaDisparada({ website: '' })).toBe(false)
    expect(iscaDisparada({ website: '   ' })).toBe(false)
  })
  it('preenchido ou adulterado barra', () => {
    expect(iscaDisparada({ website: 'http://spam' })).toBe(true)
    expect(iscaDisparada({ website: 1 })).toBe(true)
    expect(iscaDisparada({ website: ['x'] })).toBe(true)
  })
  it('corpo que não é objeto barra', () => {
    expect(iscaDisparada(null)).toBe(true)
    expect(iscaDisparada([1, 2])).toBe(true)
    expect(iscaDisparada('x')).toBe(true)
  })
})

describe('turnstile', () => {
  const ok = (success: boolean) => vi.fn(async () => new Response(JSON.stringify({ success }))) as unknown as typeof fetch
  it('sem segredo fica desligado', async () => {
    expect(await verificarTurnstile('t', null, '', ok(true))).toBe('desligado')
  })
  it('token ausente ou de tipo errado é inválido, sem chamar o Cloudflare', async () => {
    const f = ok(true)
    expect(await verificarTurnstile(undefined, null, 's', f)).toBe('invalido')
    expect(await verificarTurnstile(123, null, 's', f)).toBe('invalido')
    expect(f).not.toHaveBeenCalled()
  })
  it('respeita a resposta do siteverify', async () => {
    expect(await verificarTurnstile('t', '1.2.3.4', 's', ok(true))).toBe('ok')
    expect(await verificarTurnstile('t', '1.2.3.4', 's', ok(false))).toBe('invalido')
  })
  it('Cloudflare fora do ar = indisponível (deixa passar)', async () => {
    const quebrado = vi.fn(async () => {
      throw new Error('rede')
    }) as unknown as typeof fetch
    expect(await verificarTurnstile('t', null, 's', quebrado)).toBe('indisponivel')
  })
})

describe('barrarRobo', () => {
  const req = () => new Request('https://azuris.com.br/api/x', { method: 'POST' })
  it('isca preenchida → 400', async () => {
    const r = await barrarRobo(req(), { website: 'x' })
    expect(r?.status).toBe(400)
  })
  it('humano sem captcha configurado → passa', async () => {
    const antes = process.env.TURNSTILE_SECRET_KEY
    delete process.env.TURNSTILE_SECRET_KEY
    vi.spyOn(console, 'warn').mockImplementation(() => {})
    expect(await barrarRobo(req(), { website: '' })).toBeNull()
    if (antes !== undefined) process.env.TURNSTILE_SECRET_KEY = antes
  })
})

describe('cupom de tipo errado não derruba o checkout (robô 01/12/2026)', () => {
  it.each([123, ['a.b'], { x: 1 }, true])('%s → null', (v) => {
    expect(lerCupom(v, 'qualquer')).toBeNull()
  })
})
