import { useState } from 'react'
import type { Snapshot } from '../sim/controller.ts'
import type { IslandView } from '../sim/view.ts'
import { Conversations } from './Conversations.tsx'
import { History } from './History.tsx'
import { Inspector } from './Inspector.tsx'
import { RelationshipWeb } from './RelationshipWeb.tsx'
import { Tabs, type TabDef } from './Tabs.tsx'
import { Ticker } from './Ticker.tsx'
import { Times } from './Times.tsx'
import { Words } from './Words.tsx'

const TABS = [
  { id: 'villagers', label: 'Villagers' },
  { id: 'happenings', label: 'Happenings' },
  { id: 'conversations', label: 'Chats' },
  { id: 'words', label: 'Words' },
  { id: 'times', label: 'Times' },
  { id: 'web', label: 'Web' },
  { id: 'history', label: 'History' },
] as const satisfies readonly TabDef<string>[]

type TabId = (typeof TABS)[number]['id']

interface Props {
  island: IslandView
  snapshot: Snapshot
  /** True when watching a replay rather than a live island. */
  replay?: boolean
}

/** The tabbed side panel, the same for a live island and a replay. */
export function Dashboards({ island, snapshot, replay = false }: Props) {
  const [tab, setTab] = useState<TabId>('happenings')

  // Clicking a villager on the map shows their inspector. Adjusting state while rendering
  // (instead of in an effect) avoids a second, wasted render.
  const [seenSelected, setSeenSelected] = useState(snapshot.selected)
  if (snapshot.selected !== seenSelected) {
    setSeenSelected(snapshot.selected)
    if (snapshot.selected) setTab('villagers')
  }

  const { world } = island
  return (
    <Tabs tabs={TABS} active={tab} onChange={setTab} label="Island dashboards">
      {tab === 'villagers' && <Inspector island={island} snapshot={snapshot} />}
      {tab === 'happenings' && <Ticker snapshot={snapshot} />}
      {tab === 'conversations' && (
        <Conversations log={world.log} island={snapshot.language ? world.translator : null} />
      )}
      {tab === 'words' && <Words island={island} snapshot={snapshot} replay={replay} />}
      {tab === 'times' && <Times log={world.log} tick={snapshot.tick} />}
      {tab === 'web' && <RelationshipWeb relationships={world.relationships} log={world.log} />}
      {tab === 'history' && <History log={world.log} />}
    </Tabs>
  )
}
