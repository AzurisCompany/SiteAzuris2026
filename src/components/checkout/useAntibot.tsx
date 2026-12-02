'use client'
// Lado do navegador da barreira anti-robô ([[antibot]]): o campo-isca invisível e o
// widget do Cloudflare Turnstile. Uso em qualquer formulário de checkout:
//
//   const antibot = useAntibot()
//   ... {antibot.campos} perto do botão
//   ... no submit: if (!antibot.pronto) { setErro(antibot.aviso); return }
//   ... no body:   ...antibot.payload
//   ... se a API recusar: antibot.reset()   (token do Turnstile é de uso único)
//
// Sem NEXT_PUBLIC_TURNSTILE_SITE_KEY o widget não aparece e `pronto` é sempre true —
// sobra só a isca. Não usar "banner"/"ad" em id/class: adblock esconde.
import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react'

const SITE_KEY = process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY ?? ''
const SCRIPT_SRC = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit'

interface Turnstile {
  render: (el: HTMLElement, opts: Record<string, unknown>) => string
  reset: (id?: string) => void
  remove: (id?: string) => void
}
declare global {
  interface Window {
    turnstile?: Turnstile
  }
}

let carregando: Promise<void> | null = null
function carregarScript(): Promise<void> {
  if (window.turnstile) return Promise.resolve()
  if (carregando) return carregando
  carregando = new Promise((ok, falha) => {
    const s = document.createElement('script')
    s.src = SCRIPT_SRC
    s.async = true
    s.defer = true
    s.onload = () => ok()
    s.onerror = () => {
      carregando = null
      falha(new Error('turnstile'))
    }
    document.head.appendChild(s)
  })
  return carregando
}

export interface Antibot {
  campos: ReactNode
  payload: { website: string; cf_turnstile_token?: string }
  pronto: boolean
  aviso: string
  reset: () => void
}

export function useAntibot(): Antibot {
  const [isca, setIsca] = useState('')
  const [token, setToken] = useState('')
  const [falhou, setFalhou] = useState(false)
  const caixa = useRef<HTMLDivElement>(null)
  const widget = useRef<string | null>(null)

  useEffect(() => {
    if (!SITE_KEY) return
    let vivo = true
    carregarScript()
      .then(() => {
        if (!vivo || !caixa.current || !window.turnstile || widget.current) return
        widget.current = window.turnstile.render(caixa.current, {
          sitekey: SITE_KEY,
          language: 'pt-br',
          appearance: 'interaction-only', // só aparece quando o Cloudflare desconfia
          'refresh-expired': 'auto',
          callback: (t: string) => {
            setToken(t)
            setFalhou(false)
          },
          'expired-callback': () => setToken(''),
          'error-callback': () => {
            setToken('')
            setFalhou(true)
          },
        })
      })
      .catch(() => vivo && setFalhou(true))
    return () => {
      vivo = false
      if (widget.current && window.turnstile) window.turnstile.remove(widget.current)
      widget.current = null
    }
  }, [])

  const reset = useCallback(() => {
    if (!SITE_KEY) return
    setToken('')
    if (widget.current && window.turnstile) window.turnstile.reset(widget.current)
  }, [])

  const campos = (
    <>
      {/* Campo-isca: fora da tela, fora do tab, escondido de leitor de tela. */}
      <div aria-hidden="true" style={{ position: 'absolute', left: '-10000px', top: 'auto', width: 1, height: 1, overflow: 'hidden' }}>
        <label>
          Deixe este campo em branco
          <input
            type="text"
            name="website"
            tabIndex={-1}
            autoComplete="off"
            value={isca}
            onChange={(e) => setIsca(e.target.value)}
          />
        </label>
      </div>
      {SITE_KEY ? <div ref={caixa} className="my-2" /> : null}
    </>
  )

  return {
    campos,
    payload: SITE_KEY ? { website: isca, cf_turnstile_token: token } : { website: isca },
    pronto: !SITE_KEY || token !== '',
    aviso: falhou
      ? 'A verificação anti-robô não carregou. Desative o bloqueador de anúncios ou recarregue a página.'
      : 'Aguarde um instante: estamos confirmando que você não é um robô. Depois clique de novo.',
    reset,
  }
}
