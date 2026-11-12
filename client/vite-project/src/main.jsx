import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.jsx'
import { BrowserRouter } from 'react-router-dom'
import { AuthProvider } from './context/AuthContext.jsx'
import { ToastProvider } from './context/ToastContext.jsx'
import { WishlistProvider } from './context/WishlistContext.jsx'

window.addEventListener('vite:preloadError', event => {
  event.preventDefault()
  const retryKey = 'mbstore:stale-chunk-retry'
  const lastRetry = Number(sessionStorage.getItem(retryKey) || 0)
  if (!lastRetry || Date.now() - lastRetry > 60_000) {
    sessionStorage.setItem(retryKey, String(Date.now()))
    window.location.reload()
    return
  }
  const root = document.getElementById('root')
  if (root) {
    root.innerHTML = '<main class="mx-auto mt-[15vh] max-w-xl p-8 text-slate-900"><h1 class="text-2xl font-black">MB Store needs to reload</h1><p class="mt-3">A page update could not be loaded. Please refresh this page. If the issue continues, clear the browser cache and try again.</p><button data-reload-app class="mt-5 rounded-xl bg-teal-700 px-5 py-3 font-bold text-white">Reload MB Store</button></main>'
    root.querySelector('[data-reload-app]')?.addEventListener('click', () => {
      sessionStorage.removeItem(retryKey)
      window.location.reload()
    })
  }
})

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <BrowserRouter>
      <ToastProvider><AuthProvider><WishlistProvider><App /></WishlistProvider></AuthProvider></ToastProvider>
    </BrowserRouter>
  </StrictMode>,
)
