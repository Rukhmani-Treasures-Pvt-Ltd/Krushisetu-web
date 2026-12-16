import { ArrowLeft, Phone, ReceiptIndianRupee, Zap } from 'lucide-react'
import { Link, useNavigate } from 'react-router'
import { useT } from '../lib/i18n.js'
import { CLOSED, useMyPayments, usePaymentConfig } from '../lib/payments.js'

const card = 'rounded-2xl border border-card-line bg-white shadow-sm'

const statusLook = {
  paid: 'bg-primary-soft text-primary-dark',
  refunded: 'bg-sky-50 text-sky-700',
  failed: 'bg-red-50 text-red-700',
  created: 'bg-amber-50 text-amber-800',
  abandoned: 'bg-slate-100 text-slate-600',
  cancelled: 'bg-slate-100 text-slate-600',
}

function PaymentRow({ payment, t, packs }) {
  const text = t.pay
  const isPack = payment.kind === 'pack'
  const contacts = payment.result?.credits ?? packs.find(({ id }) => id === payment.item)?.contacts ?? 0
  const title = isPack
    ? text.packLine(t.buyer.plansPage.packs[payment.item] ?? payment.item, contacts)
    : text.boostLine(t.boost.plans[payment.item]?.name ?? payment.item, payment.listingTitle)
  const when = (value) => new Date(value).toLocaleString(t.locale, { day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit' })
  const Icon = isPack ? Phone : Zap
  const status = payment.status === 'failed' && payment.failureReason === CLOSED ? 'cancelled' : payment.status
  const reason = text.reasons[payment.failureReason] ?? payment.failureReason

  return (
    <li className="flex items-start gap-4 p-4">
      <span className={`grid size-11 shrink-0 place-items-center rounded-full ${isPack ? 'bg-primary-soft text-primary-dark' : 'bg-amber-100 text-amber-600'}`}>
        <Icon className="size-5" aria-hidden="true" />
      </span>
      <div className="min-w-0 flex-1">
        <p className="font-semibold text-foreground">{title}</p>
        <p className="mt-0.5 text-xs text-muted">{when(payment.paidAt ?? payment.createdAt)}</p>
        {payment.status === 'refunded' && payment.refundedAt && <p className="mt-1 text-xs text-sky-700">{text.refundedOn(when(payment.refundedAt))}</p>}
        {status === 'failed' && reason && <p className="mt-1 text-xs text-red-600">{reason}</p>}
        {payment.paymentId && (
          <p className="mt-1 truncate font-mono text-[11px] text-muted">
            {text.paymentId}: {payment.paymentId}
          </p>
        )}
      </div>
      <div className="shrink-0 text-right">
        <p className={`font-bold ${payment.status === 'refunded' ? 'text-muted line-through' : 'text-foreground'}`}>₹{payment.amount.toLocaleString('en-IN')}</p>
        <p className="mt-1 flex flex-wrap justify-end gap-1">
          {payment.test && <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[11px] font-semibold text-amber-800">{text.test}</span>}
          <span className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${statusLook[status] ?? statusLook.abandoned}`}>{text.status[status] ?? status}</span>
        </p>
      </div>
    </li>
  )
}

function PaymentsPage({ account }) {
  const t = useT()
  const text = t.pay
  const navigate = useNavigate()
  const { items, status, reload } = useMyPayments()
  const { packs } = usePaymentConfig()
  const shopLink = account.role === 'buyer' ? '/plans' : '/boost'

  return (
    <main className="min-h-[calc(100svh-4rem)] bg-[#f8f8f6] pb-16">
      <div className="border-b border-card-line bg-white">
        <div className="mx-auto flex h-16 max-w-2xl items-center gap-4 px-4">
          <button
            type="button"
            onClick={() => (window.history.state?.idx > 0 ? navigate(-1) : navigate('/'))}
            aria-label={t.common.back}
            className="-ml-2 grid size-10 place-items-center rounded-full text-foreground transition hover:bg-[#f3f5f3]"
          >
            <ArrowLeft className="size-5" aria-hidden="true" />
          </button>
          <p className="text-lg font-medium text-foreground">{text.title}</p>
        </div>
      </div>

      <div className="mx-auto max-w-2xl px-4 pt-6">
        <h1 className="text-2xl font-bold tracking-tight text-foreground">{text.history}</h1>
        <p className="mt-1 text-muted">{text.subtitle}</p>

        {items.length > 0 ? (
          <ul className={`${card} mt-6 divide-y divide-card-line`}>
            {items.map((payment) => (
              <PaymentRow key={payment.id} payment={payment} t={t} packs={packs} />
            ))}
          </ul>
        ) : status === 'ready' ? (
          <section className={`${card} mt-6 p-8 text-center`}>
            <span className="mx-auto grid size-14 place-items-center rounded-full bg-primary-soft text-primary">
              <ReceiptIndianRupee className="size-7" aria-hidden="true" />
            </span>
            <h2 className="mt-4 font-semibold text-foreground">{text.empty}</h2>
            <p className="mt-1 text-sm text-muted">{text.emptyText}</p>
            <Link
              to={shopLink}
              className="mt-5 inline-flex h-11 items-center rounded-full bg-primary px-6 font-semibold text-white shadow-md shadow-primary/20 transition hover:bg-primary/90"
            >
              {account.role === 'buyer' ? t.buyer.plansPage.title : t.common.boostPlans}
            </Link>
          </section>
        ) : (
          <section className={`${card} mt-6 p-6 text-center text-sm text-muted`} role="status">
            {status === 'error' ? (
              <>
                <p>{text.loadError}</p>
                <button type="button" onClick={reload} className="mt-3 font-semibold text-primary hover:underline">
                  {text.retry}
                </button>
              </>
            ) : (
              text.loading
            )}
          </section>
        )}
      </div>
    </main>
  )
}

export default PaymentsPage
