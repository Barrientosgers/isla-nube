import { useRef, type ChangeEvent } from 'react'
import { parseReplay, type Replay } from '../replay/format.ts'

/** Larger files are not read: a 112 day recording is about 4 MB. */
const MAX_BYTES = 50 * 1024 * 1024

interface Props {
  onOpen: (replay: Replay) => void
  onProblem: (message: string) => void
}

/** Pick a replay file from this computer. */
export function OpenReplay({ onOpen, onProblem }: Props) {
  const input = useRef<HTMLInputElement>(null)

  const read = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0]
    // Cleared, so that choosing the same file again still counts as a change.
    event.target.value = ''
    if (!file) return
    if (file.size > MAX_BYTES) return onProblem('That file is too large to be a replay.')
    let data: unknown
    try {
      data = JSON.parse(await file.text())
    } catch {
      return onProblem('That file could not be read as a replay.')
    }
    const result = parseReplay(data)
    if (result.ok) onOpen(result.replay)
    else onProblem(`That replay could not be opened: ${result.reason}.`)
  }

  return (
    <div className="group">
      <button type="button" onClick={() => input.current?.click()}>
        Watch a replay…
      </button>
      <input ref={input} type="file" accept=".json" onChange={read} hidden />
    </div>
  )
}
