import { Link } from 'react-router'

function JoinBanner() {
  const button = 'flex h-14 items-center rounded-[14px] px-8 text-sm font-medium transition'

  return (
    <section className="bg-stone-900 px-4 py-16 text-center font-body text-white">
      <h2 className="font-heading text-3xl font-bold tracking-tight">Ready to Start?</h2>
      <p className="mt-4 text-stone-300">Join thousands of farmers and buyers on KrushiSetu</p>
      <div className="mt-8 flex flex-wrap justify-center gap-4">
        <Link to="/signup/farmer" className={`${button} bg-primary-dark hover:bg-primary-dark/80`}>
          I'm a Farmer
        </Link>
        <Link to="/signup/buyer" className={`${button} border border-white hover:bg-white/10`}>
          I'm a Buyer
        </Link>
      </div>
    </section>
  )
}

export default JoinBanner
