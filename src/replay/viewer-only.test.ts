import { describe, expect, it } from 'vitest'
import { viewerProblems } from '../../scripts/viewer-only.ts'

const module = (...renderedExports: string[]) => ({ renderedExports })

describe('the public build check', () => {
  it('accepts the viewer and the engine', () => {
    expect(
      viewerProblems({
        'src/ui/ViewerApp.tsx': module('ViewerApp'),
        'src/engine/actions.ts': module('harvest'),
        'node_modules/react/index.js': module('useState'),
      }),
    ).toEqual([])
  })

  it.each([
    'src/App.tsx',
    'src/ui/Owner.tsx',
    'src/ui/Minds.tsx',
    'src/brains/ollama-client.ts',
    'src/sim/controller.ts',
    'src/storage/indexeddb-store.ts',
    'src/something-new.ts',
  ])('refuses %s', (path) => {
    expect(viewerProblems({ [path]: module() })).toHaveLength(1)
  })

  it('refuses an owner action left in the engine’s code', () => {
    const problems = viewerProblems({ 'src/engine/miracles.ts': module('performMiracle') })
    expect(problems).toEqual(['src/engine/miracles.ts ships performMiracle'])
  })
})
