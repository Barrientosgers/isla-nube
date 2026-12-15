import { lazy, StrictMode, Suspense } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import { ViewerApp } from './ui/ViewerApp.tsx'

/**
 * One codebase, two builds. `npm run dev` is the owner's: the live island with
 * saves, god mode, the newcomer and Local AI. `npm run build` is the public
 * site: replays only. Vite drops the unused branch, so the owner's code is not
 * in the public files at all.
 */
const OwnerApp = import.meta.env.DEV ? lazy(() => import('./App.tsx')) : null

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    {OwnerApp ? (
      <Suspense fallback={<p className="loading">Waking up the island…</p>}>
        <OwnerApp />
      </Suspense>
    ) : (
      <ViewerApp />
    )}
  </StrictMode>,
)
