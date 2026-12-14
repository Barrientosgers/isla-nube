import { describe, expect, it } from 'vitest'

import { emptyTranslator, hear, recordSaid, setLanguage, visitorTalk } from '../engine/index.ts'
import { put, testWorld } from '../engine/test-utils.ts'
import { SimulationController } from './controller.ts'
import { buildFeed, FEED_SIZE } from './conversations.ts'
import { inspect } from './inspector.ts'
import { gloss, glossary } from './words.ts'

describe('showing island words', () => {
  it('glosses what has been decoded and marks the rest', () => {
    const translator = emptyTranslator()
    for (let i = 0; i < 6; i++) hear(translator, 'Riko.', ['coco'])
    for (let i = 0; i < 6; i++) hear(translator, 'Tili.', ['village'])
    hear(translator, 'Rik.', ['coco'])
    expect(gloss('Rik riko mopa!', glossary(translator))).toBe('Coco · Coco · ?')
  })

  it('shows lines in island words only while the language is on', () => {
    const world = testWorld()
    setLanguage(world, true)
    recordSaid(world, 'mei', 'coco', 'Hello Coco!')
    const said = world.log.at(-1)
    const island = said?.type === 'said' ? said.island! : ''
    expect(buildFeed(world.log, FEED_SIZE, world.translator)[0].text).toContain(island)
    expect(buildFeed(world.log)[0].text).toContain('Hello Coco!')
    const recent = () => inspect(world, 'mei', null).recent.map((line) => line.text)
    expect(recent().join(' ')).toContain(island)
    setLanguage(world, false)
    expect(recent().join(' ')).toContain('Hello Coco!')
  })

  it('can be switched from the controller, and puts replies in island words', async () => {
    const controller = new SimulationController(1)
    controller.setLanguage(true)
    expect(controller.getSnapshot().language).toBe(true)
    controller.arrive('Pip', 'fox')
    put(controller.world, 'mei', 'shipwreck')
    await controller.say('mei', 'Hello')
    const answer = visitorTalk(controller.world).at(-1)!
    expect(answer.island).toBeTruthy()
    expect(controller.thoughts.mei?.text).toBe(answer.island)
  })
})
