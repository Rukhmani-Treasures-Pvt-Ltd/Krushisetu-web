import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { defineConfig } from 'vite'

// The Django server. The app calls /api and loads /media on its own address, and Vite passes
// them on here, so a phone on the same Wi-Fi only needs to reach this computer's port 5173.
const backend = process.env.KRUSHISETU_BACKEND ?? 'http://127.0.0.1:8000'
// xfwd sends the visitor's IP to Django, so its per-IP limits count each device separately.
const proxy = {
  '/api': { target: backend, xfwd: true },
  '/media': { target: backend, xfwd: true },
}

// https://vite.dev/config/
export default defineConfig({
  plugins: [react(), tailwindcss()],
  // host: true also listens on the network, and `npm run dev` prints the Network URL.
  server: { host: true, port: 5173, proxy },
  preview: { host: true, port: 4173, proxy },
})
