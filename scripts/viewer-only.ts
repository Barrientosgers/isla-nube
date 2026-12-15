/**
 * A build check: the public site may only contain the files listed here.
 *
 * A list of what is allowed, not of what is forbidden, so that a new owner
 * feature cannot slip into the public build unnoticed. The engine is allowed as
 * a whole, since the views read its rules, except that no function through which
 * the owner acts may survive into the output.
 */

import type { Plugin } from 'vite'

const ALLOWED = new Set([
  'src/main.tsx',
  'src/index.css',
  'src/ui/ViewerApp.tsx',
  'src/ui/ReplayScreen.tsx',
  'src/ui/Intro.tsx',
  'src/ui/Dashboards.tsx',
  'src/ui/IslandCanvas.tsx',
  'src/ui/StatusBar.tsx',
  'src/ui/Tabs.tsx',
  'src/ui/Ticker.tsx',
  'src/ui/Times.tsx',
  'src/ui/History.tsx',
  'src/ui/Words.tsx',
  'src/ui/Conversations.tsx',
  'src/ui/Inspector.tsx',
  'src/ui/RelationshipWeb.tsx',
  'src/ui/useSimulation.ts',
  'src/replay/format.ts',
  'src/replay/gallery.ts',
  'src/replay/patch.ts',
  'src/replay/player.ts',
  'src/sim/view.ts',
  'src/sim/conversations.ts',
  'src/sim/happenings.ts',
  'src/sim/history.ts',
  'src/sim/inspector.ts',
  'src/sim/news.ts',
  'src/sim/newspaper.ts',
  'src/sim/relationships.ts',
  'src/sim/words.ts',
  'src/storage/save-format.ts',
])

const ALLOWED_FOLDERS = ['src/engine/', 'src/render/']

/**
 * Engine functions only the owner's screens call. `triggerEvent` is not one: the
 * engine also uses it for its own weather.
 */
const OWNER_ACTIONS = [
  'sendWhisper',
  'performMiracle',
  'prophesy',
  'command',
  'setObedience',
  'arriveVisitor',
  'leaveVisitor',
  'revealVisitor',
  'sayToVillager',
  'answerVisitor',
  'createSave',
]

interface BuiltModule {
  renderedExports: string[]
}

/** What is wrong with these built modules, keyed by path from the project root. */
export function viewerProblems(modules: Record<string, BuiltModule>): string[] {
  const problems: string[] = []
  for (const [path, module] of Object.entries(modules)) {
    if (!path.startsWith('src/')) continue
    if (!ALLOWED.has(path) && !ALLOWED_FOLDERS.some((folder) => path.startsWith(folder)))
      problems.push(`${path} is not on the public list`)
    const acts = module.renderedExports.filter((name) => OWNER_ACTIONS.includes(name))
    if (acts.length > 0) problems.push(`${path} ships ${acts.join(', ')}`)
  }
  return problems
}

export function viewerOnly(): Plugin {
  let root = ''
  return {
    name: 'viewer-only',
    apply: 'build',
    configResolved(config) {
      root = `${config.root}/`
    },
    generateBundle(_, bundle) {
      const modules: Record<string, BuiltModule> = {}
      for (const file of Object.values(bundle)) {
        if (file.type !== 'chunk') continue
        for (const [id, module] of Object.entries(file.modules))
          modules[id.replace(root, '')] = module
      }
      const problems = viewerProblems(modules)
      if (problems.length > 0) this.error(`Owner code in the public build:\n${problems.join('\n')}`)
    },
  }
}
