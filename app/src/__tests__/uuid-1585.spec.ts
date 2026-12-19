import { afterEach, describe, expect, it, vi } from 'vitest'

import { emptyCahier, emptyPage } from '../cahier/cahier'
import { nextBlockId, type AtelierBlock } from '../atelier'
import { randomUuid } from '../uuid'

/** Forme d'un UUID v4 en minuscules. */
const UUID_V4 = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/u
const prefixeUuidV4 = (prefixe: string): RegExp => new RegExp(`^${prefixe}-${UUID_V4.source.slice(1)}`, 'u')

/** L'identifiant d'un nouveau bloc doit être inédit dans l'état fourni. */
const blocs = (...ids: string[]): AtelierBlock[] =>
  ids.map((id) => ({ kind: 'prose', id, markdown: '' }))

/** Un suffixe non sûr force `nextBlockId` sur le repli `b-<uuid>`. */
const BLOCS_NON_SURS = blocs('b9007199254740992')

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('uuid - repli hors contexte sûr (#1585)', () => {
  it('délègue à crypto.randomUUID quand il existe', () => {
    vi.stubGlobal('crypto', { randomUUID: () => '11111111-2222-4333-8444-555555555555' })
    expect(randomUuid()).toBe('11111111-2222-4333-8444-555555555555')
  })

  it('fabrique un UUID v4 quand crypto.randomUUID est absent', () => {
    vi.stubGlobal('crypto', {})
    const premier = randomUuid()
    const second = randomUuid()
    expect(premier).toMatch(UUID_V4)
    expect(second).toMatch(UUID_V4)
    expect(second).not.toBe(premier)
  })
})

describe('uuid - callers du repli (#1585)', () => {
  it('newCahierId garde le chemin normal quand crypto.randomUUID existe', () => {
    vi.stubGlobal('crypto', { randomUUID: () => 'abc' })
    expect(emptyPage().id).toBe('page-abc')
    expect(emptyCahier().id).toBe('cahier-abc')
  })

  it('emptyPage et emptyCahier créent un identifiant sur une origine non sûre', () => {
    vi.stubGlobal('crypto', {})
    expect(emptyPage().id).toMatch(prefixeUuidV4('page'))
    expect(emptyCahier().id).toMatch(prefixeUuidV4('cahier'))
  })

  it('nextBlockId garde le chemin normal quand crypto.randomUUID existe', () => {
    vi.stubGlobal('crypto', { randomUUID: () => 'abc' })
    expect(nextBlockId(BLOCS_NON_SURS)).toBe('b-abc')
  })

  it('nextBlockId bascule sur un identifiant aléatoire sur une origine non sûre', () => {
    vi.stubGlobal('crypto', {})
    const premier = nextBlockId(BLOCS_NON_SURS)
    const second = nextBlockId(BLOCS_NON_SURS)
    expect(premier).toMatch(prefixeUuidV4('b'))
    expect(second).not.toBe(premier)
  })
})
