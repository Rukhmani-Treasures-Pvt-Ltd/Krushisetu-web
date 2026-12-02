import { useState } from 'react'

function App() {
  const [count, setCount] = useState(0)

  return (
    <main className="min-h-screen flex flex-col items-center justify-center gap-6 bg-green-50 text-gray-800">
      <h1 className="text-4xl font-bold text-green-700">Krushisetu</h1>
      <p className="text-lg">React + Vite + Tailwind CSS is ready.</p>
      <button
        onClick={() => setCount((c) => c + 1)}
        className="rounded-lg bg-green-600 px-5 py-2 font-medium text-white hover:bg-green-700 transition"
      >
        Count is {count}
      </button>
    </main>
  )
}

export default App
