import Link from "next/link";
import { ArrowRight, Check } from "lucide-react";
import { getProduto } from "@/lib/produtos";
import { economiaAnualCentavos, getPlanoEtt, mensalCartaoCentavos } from "@/lib/ett";

// Planos do English Talk Time na página /produtos/english-talk-time.
// Preços lidos da MESMA fonte dos checkouts — registry 'ett-adesao' (ativação) e
// lib/ett (Dedicação) — pra vitrine e checkout nunca desencontrarem. Nada de número
// fixo aqui.

const brl = (centavos: number) =>
  `R$ ${(centavos / 100).toFixed(2).replace(".", ",").replace(",00", "")}`;

export function EttPlanos() {
  const ativacao = getProduto("ett-adesao");
  const mensal = getPlanoEtt("mensal")!;
  const anual = getPlanoEtt("anual")!;
  const economia = economiaAnualCentavos();

  return (
    <div id="planos" className="mt-16 scroll-mt-24">
      <div className="text-xs uppercase tracking-wider text-cyan-brand mb-2">
        Planos e assinatura
      </div>
      <h2 className="text-2xl md:text-3xl font-semibold">
        Comece pela ativação. No dia 31, escolha a trilha.
      </h2>
      <p className="mt-3 text-foam/70 max-w-3xl leading-relaxed">
        A ativação é o seu 1º mês, com orientação individual. Depois dela, ou você
        assina a Dedicação, ou cumpre a meta de 1h por dia e não paga
        mensalidade. Os encontros ao vivo continuam abertos a todos.
      </p>

      {/* Passo 1 — ativação */}
      <div className="mt-8 rounded-2xl border border-cyan-brand/40 bg-deep p-6 md:p-7">
        <div className="flex flex-wrap items-start justify-between gap-6">
          <div className="max-w-xl">
            <div className="text-xs uppercase tracking-wider text-foam/40 mb-1">
              Passo 1 · pagamento único
            </div>
            <h3 className="text-xl font-semibold">Ativação acompanhada</h3>
            <ul className="mt-3 space-y-1.5 text-sm text-foam/75">
              {[
                "30 dias com todas as ferramentas do ETT Player",
                "2 sessões individuais de 1h de orientação",
                "Level Check + plano de prática montado com você",
              ].map((t) => (
                <li key={t} className="flex gap-2">
                  <Check className="size-4 text-cyan-brand shrink-0 mt-0.5" /> {t}
                </li>
              ))}
            </ul>
          </div>
          <div className="md:text-right">
            <div className="text-3xl font-bold">{brl(ativacao.precoCentavos)}</div>
            <div className="text-xs text-foam/50">uma vez · não vira mensalidade</div>
            <Link
              href="/ett/ativacao"
              className="mt-4 inline-flex items-center gap-2 rounded-xl bg-cyan-brand px-5 py-2.5 text-sm font-semibold text-ink transition-colors hover:bg-mist"
            >
              Fazer a ativação <ArrowRight className="size-4" />
            </Link>
          </div>
        </div>
      </div>

      {/* Passo 2 — trilhas */}
      <div className="mt-4 text-xs uppercase tracking-wider text-foam/40">
        Passo 2 · a partir do dia 31
      </div>
      <div className="mt-3 grid grid-cols-1 md:grid-cols-3 gap-4">
        <PlanoCard
          titulo="Dedicação · mensal"
          preco={brl(mensal.valorCentavos)}
          unidade="por mês no PIX"
          detalhe={`No cartão, ${brl(mensalCartaoCentavos())}/mês e renova sozinho. Cancele quando quiser.`}
          href="/ett/assinatura?plano=mensal"
          cta="Assinar mensal"
        />
        <PlanoCard
          destaque={economia > 0 ? `Economize ${brl(economia)}` : undefined}
          titulo="Dedicação · anual"
          preco={brl(anual.valorCentavos)}
          unidade="por ano no PIX"
          detalhe="Equivale a 10 meses. No cartão, em até 12x com juros."
          href="/ett/assinatura?plano=anual"
          cta="Assinar anual"
        />
        <PlanoCard
          titulo="Aceleração"
          preco="R$ 0"
          unidade="sem mensalidade"
          detalhe="Para quem cumpre a meta de 1h de prática por dia, acompanhada pelo WhatsApp."
          href="/ett/aceleracao"
          cta="Entrar na Aceleração"
          secundario
        />
      </div>
    </div>
  );
}

function PlanoCard(props: {
  titulo: string;
  preco: string;
  unidade: string;
  detalhe: string;
  href: string;
  cta: string;
  destaque?: string;
  secundario?: boolean;
}) {
  return (
    <div className="relative flex flex-col rounded-2xl border border-slate/60 bg-deep p-6">
      {props.destaque ? (
        <span className="absolute -top-2.5 right-4 rounded-full border border-amber-accent/30 bg-amber-accent/10 px-2 py-0.5 text-xs text-amber-accent">
          {props.destaque}
        </span>
      ) : null}
      <h3 className="font-semibold">{props.titulo}</h3>
      <div className="mt-3 text-3xl font-bold">{props.preco}</div>
      <div className="text-xs text-foam/50">{props.unidade}</div>
      <p className="mt-3 text-sm text-foam/70 leading-relaxed flex-1">{props.detalhe}</p>
      <Link
        href={props.href}
        className={
          props.secundario
            ? "mt-5 inline-flex items-center justify-center gap-2 rounded-xl border border-slate/60 px-5 py-2.5 text-sm font-semibold text-foam/80 hover:border-cyan-brand/60 hover:text-foam transition-colors"
            : "mt-5 inline-flex items-center justify-center gap-2 rounded-xl bg-cyan-brand px-5 py-2.5 text-sm font-semibold text-ink transition-colors hover:bg-mist"
        }
      >
        {props.cta} <ArrowRight className="size-4" />
      </Link>
    </div>
  );
}
