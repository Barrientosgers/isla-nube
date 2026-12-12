import { useEffect, useState } from 'react'
import { catchUp, type CatchUpResult } from '../sim/catch-up.ts'
import type { SimulationController } from '../sim/controller.ts'
import { HIDDEN_CATCH_UP_MS } from '../sim/session.ts'
import { SaveManager } from '../storage/save-manager.ts'
import type { KeyValueStore } from '../storage/store.ts'

/**
 * Keeps the island saved and catches it up after the tab was hidden.
 *
 * Saves: once now, at the start of each island day, when the tab is hidden,
 * and when the page closes. The last two are best effort: a browser may stop a
 * page before its write finishes, which is why the daily save exists too.
 *
 * While a tab is hidden the browser stops animation frames, so the island
 * stands still. When it comes back after more than a minute, we owe it the
 * hours that "should" have passed, like a return after closing the page.
 *
 * Returns the manager so the app can save before switching islands.
 */
export function useAutosave(
  controller: SimulationController,
  store: KeyValueStore,
  onAway: (result: CatchUpResult) => void,
): SaveManager {
  const [manager] = useState(
    () =>
      new SaveManager(store, () => ({ world: controller.world, settings: controller.settings })),
  )

  useEffect(() => {
    void manager.save()
    const stopListening = controller.onTick((tick) => void manager.onTick(tick))

    let hiddenAt: number | null = null
    const onVisibilityChange = () => {
      if (document.visibilityState === 'hidden') {
        hiddenAt = Date.now()
        void manager.save()
        return
      }
      if (hiddenAt === null) return
      const awayMs = Date.now() - hiddenAt
      hiddenAt = null
      if (awayMs <= HIDDEN_CATCH_UP_MS) return
      const result = catchUp(controller.world, awayMs)
      if (!result) return
      controller.load(controller.world, controller.settings.speed)
      onAway(result)
      void manager.save()
    }
    const onPageHide = () => void manager.save()

    document.addEventListener('visibilitychange', onVisibilityChange)
    window.addEventListener('pagehide', onPageHide)
    return () => {
      stopListening()
      document.removeEventListener('visibilitychange', onVisibilityChange)
      window.removeEventListener('pagehide', onPageHide)
    }
  }, [controller, manager, onAway])

  return manager
}
