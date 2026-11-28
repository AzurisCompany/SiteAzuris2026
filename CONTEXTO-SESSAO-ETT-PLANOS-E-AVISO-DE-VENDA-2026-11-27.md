# Sessão 27/11/2026 — ETT: planos na página do produto, aviso de isenção fora, aviso interno de venda

## Estado no fim da sessão

| o quê | estado |
|---|---|
| Dedicação: PIX preço cheio + cartão com juros do cliente (`634160a`, de 26/11) | **EM PROD** (`1895i7tj2`, 26/11 22:48), conferido no ar em 27/11 |
| Seção `#planos` em `/produtos/english-talk-time` + `?plano=` no checkout (`05f29ee`) | **EM PROD** (`mg2ymtcjp`), conferido no ar |
| Aviso de isenção removido de `/ett/ativacao` (`f292afe`) | **EM PROD** (`1m2ggc7f1`), conferido no ar |
| Aviso interno por e-mail a cada pagamento do ETT (`5e49e77`) | **COMMITADO, NÃO DEPLOYADO**: o modo auto negou o deploy |
| push | feito até `f292afe`. O `5e49e77` e o commit deste contexto ainda **não** foram pro GitHub |

Para publicar o que falta: `! cd web && npx vercel --prod --yes && git push`

## 1. Releitura

`main` estava 1 commit à frente do `origin` (`634160a`, de 26/11), que já estava no ar sem o push. Isso não estava
registrado na memória e foi anotado em `project_sessao_20261126`.

## 2. Planos na página do produto

Pedido: *"criar os checkouts do inglês… atualize a página /produtos/english-talk-time e coloque aqui as assinaturas"*.

Os três checkouts já existiam: `/ett/ativacao` (R$97), `/ett/assinatura` (R$37/mês ou R$370/ano) e `/ett/aceleracao`
(R$0). Não foi criado checkout novo. O que faltava era a página de produto mostrar e linkar esses checkouts.

- `src/components/produtos/EttPlanos.tsx`: passo 1 é a ativação. O passo 2, a partir do dia 31, tem três cards:
  Dedicação mensal (R$37 no PIX, R$38,11 no cartão), Dedicação anual (R$370, selo "Economize R$74") e Aceleração (R$0).
  **Os preços são lidos de `getProduto('ett-adesao')` e de `lib/ett`**, e nenhum número fica fixo na vitrine.
- `src/app/produtos/[slug]/page.tsx`: `temPlanos = slug === 'english-talk-time'`. Só o ETT renderiza a seção e
  ganha o botão "Ver planos e assinatura" ao lado do CTA principal.
- `/ett/assinatura?plano=mensal|anual` pré-seleciona o plano (prop `planoInicial` em `AssinaturaEttForm`). Um id
  inválido cai no mensal.

## 3. Aviso de isenção fora da ativação

Pedido: remover *"Quem já está numa trilha gratuita não passa a pagar. Se você se cadastrou antes desta página
mudar, está isento da ativação. Não existe cobrança retroativa."* de `/ett/ativacao`. A prop `isencao` saiu do
`EttShell`, que era usado só pela ativação. O "sem cobrança retroativa" da Aceleração, que fala da bolsa em pausa,
é outro assunto e ficou.

## 4. Aviso interno de venda (não deployado)

Pedido: *"quero receber email de todos que fizerem o pagamento da ativação do inglês e da adesão do plano mensal"*.

- `src/lib/email/aviso-venda.ts` (módulo puro): `PRODUTOS_COM_AVISO = {'ett-adesao', 'ett-assinatura'}`,
  `rotuloProduto()` (mensal, anual ou anual no cartão), `conteudoAvisoVenda()` (assunto `💰 <produto>: <nome> — R$ x`,
  com `[TESTE]` quando `is_teste`; corpo com nome, e-mail, WhatsApp, CPF, valor/meio/parcelas e link `/admin/vendas/<id>`).
- `enviarAvisoVenda()` em `enviar.ts`: texto puro, destino `destinoAlertas()` (EMAIL_ALERTAS, senão
  EMAIL_RESPONDER_PARA). Em prod só existe EMAIL_RESPONDER_PARA, que localmente é binhara@azuris.com.br.
- Gancho em `notificarPagamentoConfirmado()`: depois de `reservarEnvioConfirmacao`, antes do e-mail do cliente.
  Sai **uma vez por pagamento**. A exceção é quando o e-mail do cliente falha e a reserva é devolvida: aí o aviso
  pode repetir quando o Asaas reenviar o webhook.
- **Avisa todo ciclo pago da Dedicação, inclusive as renovações mensais.** Se o Binhara quiser só o 1º pagamento,
  é preciso filtrar.
- Teste: `src/lib/__tests__/aviso-venda.test.ts` (4). A suíte tem 356 testes e todos passam.

## Pendências

1. **Deploy + push do `5e49e77`** e depois confirmar o aviso no 1º pagamento real.
2. Tipo `aceleracao` em prod, pendente desde 09/11. Sem ele, o card R$0 da vitrine leva a "abrem em breve".
3. Nenhum pagamento real da Dedicação ainda, nem PIX nem cartão com juros.
4. Herdado: desligar os tipos 238/239 do GU 19/11, se ainda estiverem ligados, e mandar a gravação a quem comprou o online.
5. `tsc` acusa um erro que já existia em `src/lib/__tests__/checkout-produto.test.ts` (falta `oculto` no mock de `TipoIngresso`).
