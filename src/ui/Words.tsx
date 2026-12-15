import { readings } from '../engine/index.ts'
import type { Snapshot } from '../sim/controller.ts'
import type { IslandView } from '../sim/view.ts'
import { meaningLabel } from '../sim/words.ts'

/** The island language switch and the Translator's dictionary. */
export function Words({
  island,
  snapshot,
  replay,
}: {
  island: IslandView
  snapshot: Snapshot
  replay: boolean
}) {
  const words = readings(island.world.translator)
  const decoded = words.filter((word) => word.meaning !== null).length

  return (
    <section className="words" aria-labelledby="words-title">
      <h2 id="words-title">Island language</h2>
      <label>
        <input
          type="checkbox"
          checked={snapshot.language}
          onChange={(e) => island.setLanguage(e.target.checked)}
        />
        {replay ? 'Show their own language' : 'Villagers speak their own language'}
      </label>
      <p className="muted">
        The Translator never sees their dictionary. It guesses each word from what is going on when
        it is said, so it can be wrong.{!replay && ' It only learns while the language is on.'}
      </p>
      {words.length === 0 ? (
        <p className="muted">
          {snapshot.language ? 'Nothing has been said yet.' : 'Nothing has been heard.'}
        </p>
      ) : (
        <>
          <p>
            {decoded} of {words.length} words decoded
          </p>
          <table>
            <thead>
              <tr>
                <th scope="col">Word</th>
                <th scope="col">Meaning</th>
                <th scope="col">Sure</th>
                <th scope="col">Heard</th>
              </tr>
            </thead>
            <tbody>
              {words.map((word) => (
                <tr key={word.word}>
                  <th scope="row">
                    {word.word}
                    {word.earlier.length > 0 && (
                      <span className="muted"> was {word.earlier.join(', ')}</span>
                    )}
                  </th>
                  <td>{word.meaning ? meaningLabel(word.meaning) : '?'}</td>
                  <td>{word.meaning ? `${Math.round(word.confidence * 100)}%` : ''}</td>
                  <td>{word.times}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </>
      )}
    </section>
  )
}
