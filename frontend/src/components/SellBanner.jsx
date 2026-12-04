import { ShoppingBag } from 'lucide-react'
import { Link } from 'react-router'

function SellBanner() {
  return (
    <section className="mx-auto max-w-screen-2xl px-4 pt-14 pb-16">
      <div className="flex flex-col items-center rounded-[32px] border border-primary bg-white p-8 text-center shadow-md shadow-black/5">
        <h2 className="text-2xl font-bold tracking-tight text-foreground">Ready to Sell Your Crop?</h2>
        <p className="mt-2 text-muted">List your produce in just 60 seconds and reach thousands of buyers.</p>
        <Link
          to="/sell"
          className="mt-6 flex h-12 items-center gap-2 rounded-full bg-primary px-8 font-semibold text-white shadow-md shadow-primary/10 transition hover:bg-primary/90"
        >
          <ShoppingBag className="size-4" aria-hidden="true" />
          Start Selling Now
        </Link>
      </div>
    </section>
  )
}

export default SellBanner
