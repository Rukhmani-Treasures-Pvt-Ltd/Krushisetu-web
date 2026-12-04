import { Phone, Store, TrendingUp, Users } from 'lucide-react'

const steps = [
  { title: 'List Your Produce', text: 'Farmers post produce with photos, price & quantity', icon: Store },
  { title: 'Connect with Buyers', text: 'Buyers browse and find the best deals', icon: Users },
  { title: 'Direct Contact', text: 'Buyers unlock farmer contacts to deal directly', icon: Phone },
  { title: 'Better Prices', text: 'No middlemen means better prices for both', icon: TrendingUp },
]

function HowItWorks() {
  return (
    <section id="how-it-works" className="mb-8 bg-white px-4 py-16 text-center font-body text-slate-500">
      <h2 className="font-heading text-3xl font-bold tracking-tight text-slate-900">How It Works</h2>
      <p className="mt-2">Simple steps to sell or buy farm produce</p>

      <ol className="mx-auto mt-12 grid max-w-6xl gap-x-6 gap-y-10 sm:grid-cols-2 lg:grid-cols-4">
        {steps.map(({ title, text, icon: Icon }) => (
          <li key={title}>
            <span className="mx-auto mb-4 grid size-16 place-items-center rounded-full bg-green-100 text-primary-dark">
              <Icon className="size-8" aria-hidden="true" />
            </span>
            <h3 className="font-heading font-semibold tracking-tight text-slate-900">{title}</h3>
            <p className="mt-1 text-sm">{text}</p>
          </li>
        ))}
      </ol>
    </section>
  )
}

export default HowItWorks
