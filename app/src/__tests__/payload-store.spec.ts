import { defineComponent, h, ref } from 'vue'
import { flushPromises, mount } from '@vue/test-utils'
import { afterEach, describe, expect, it, vi } from 'vitest'

import {
  metadonneesThemesFixtures,
  runReportFraisFixture,
  territoiresFixture,
  vintagesFixture,
} from '../payload/fixtures'
import { PAYLOAD_CHARGER_KEY, usePayload } from '../payload/usePayload'
import { THEMES_CANONIQUES } from '../payload/types'
import type { Fichier } from '../payload/loader'
import type { Payload } from '../payload/types'
import { PayloadError } from '../payload/validate'

/**
 * The progressive store (issue #298 — the T2 heart of PRD #296 « la page
 * d'abord, le reste en arrière-plan »): per-file promises feeding one
 * reactive Payload that grows as files land. These tests observe the store
 * through its public seam — usePayload({ attendre }) with an injected
 * per-file charger — never its internals.
 */

const payload: Payload = {
  territoires: territoiresFixture,
  runReport: runReportFraisFixture,
  vintages: vintagesFixture,
  themeMetadata: { demographie: metadonneesThemesFixtures.demographie },
}

function chargerDepuis(source: Payload): (fichier: Fichier) => Promise<unknown> {
  return async (fichier) => {
    if (fichier === 'territoires') return source.territoires
    if (fichier === 'territoires-metadata') return source.territoryMetadata ?? null
    if (fichier === 'run-report') return source.runReport
    if (fichier === 'vintages') return source.vintages
    if (fichier.startsWith('theme_')) {
      const theme = fichier.slice('theme_'.length) as keyof typeof metadonneesThemesFixtures
      return source.themeMetadata?.[theme] ?? null
    }
    return null
  }
}

const Harness = defineComponent({
  props: {
    attendre: { type: Array as () => Fichier[] | undefined, default: undefined },
    demarrer: { type: Array as () => Fichier[] | undefined, default: undefined },
  },
  setup(props) {
    const etat = usePayload({ attendre: props.attendre, demarrer: props.demarrer })
    return { etat }
  },
  render: () => h('div'),
})

let montee: ReturnType<typeof mount> | null = null

async function monter(charger: (fichier: Fichier) => Promise<unknown>, attendre?: Fichier[], demarrer?: Fichier[]) {
  const wrapper = mount(Harness, {
    props: { attendre, demarrer },
    global: { provide: { [PAYLOAD_CHARGER_KEY]: charger } },
  })
  montee = wrapper
  await flushPromises()
  return wrapper
}

afterEach(() => {
  montee?.unmount()
  montee = null
  vi.restoreAllMocks()
})

describe('le store progressif — la gating par wait-set', () => {
  it('no-arg starts retained files only; the metadata sections grow as files land', async () => {
    const wrapper = await monter(chargerDepuis(payload))
    const { payload: p, erreur, chargement } = wrapper.vm.etat

    expect(chargement.value).toBe(false)
    expect(erreur.value).toBeNull()
    expect(p.value.territoires).toEqual(territoiresFixture)
    expect(p.value.runReport).toEqual(runReportFraisFixture)
    expect(p.value.vintages).toEqual(vintagesFixture)
    expect(p.value.themeMetadata).toEqual({ demographie: metadonneesThemesFixtures.demographie })
  })

  it('attendre = gate de rendu : chargement false dès que le wait-set est réglé, même si le reste pend', async () => {
    let resoudreHabitat: (v: unknown) => void = () => {}
    const enAttente = new Promise<unknown>((resoudre) => {
      resoudreHabitat = resoudre
    })
    const wrapper = await monter(
      async (fichier) => {
        if (fichier === 'theme_habitat') return enAttente
        return chargerDepuis(payload)(fichier)
      },
      ['territoires', 'run-report'],
      ['territoires', 'run-report', 'theme_habitat'],
    )
    const { payload: p, chargement } = wrapper.vm.etat

    expect(chargement.value).toBe(false)
    expect(p.value.territoires).toEqual(territoiresFixture)
    expect(p.value.themeMetadata?.habitat).toBeUndefined()

    resoudreHabitat(metadonneesThemesFixtures.habitat)
    await flushPromises()
    expect(p.value.themeMetadata?.habitat).toEqual(metadonneesThemesFixtures.habitat)
  })

  it('étend dynamiquement le wait-set et démarre les fichiers découverts ensuite', async () => {
    const demandes: Fichier[] = []
    const Dynamique = defineComponent({
      setup() {
        const attendre = ref<Fichier[]>(['vintages'])
        const demarrer = ref<Fichier[]>(['vintages'])
        const etat = usePayload({ attendre, demarrer })
        const chargerTheme = () => {
          attendre.value = ['vintages', 'theme_demographie']
          demarrer.value = ['vintages', 'theme_demographie']
        }
        return { etat, chargerTheme }
      },
      render: () => h('div'),
    })
    const wrapper = mount(Dynamique, {
      global: {
        provide: {
          [PAYLOAD_CHARGER_KEY]: async (fichier: Fichier) => {
            demandes.push(fichier)
            return chargerDepuis(payload)(fichier)
          },
        },
      },
    })
    montee = wrapper
    await flushPromises()

    expect(demandes).toEqual(['vintages'])
    expect(wrapper.vm.etat.chargement.value).toBe(false)

    wrapper.vm.chargerTheme()
    await flushPromises()

    expect(demandes).toEqual(['vintages', 'theme_demographie'])
    expect(wrapper.vm.etat.chargement.value).toBe(false)
    expect(wrapper.vm.etat.payload.value.themeMetadata?.demographie).toEqual(metadonneesThemesFixtures.demographie)
  })

  it('une section est lisible AVANT que le wait-set ne soit réglé (le payload grandit)', async () => {
    let resoudreRun: (v: unknown) => void = () => {}
    const runEnAttente = new Promise<unknown>((resoudre) => {
      resoudreRun = resoudre
    })
    const wrapper = await monter(
      async (fichier) => (fichier === 'run-report' ? runEnAttente : chargerDepuis(payload)(fichier)),
      ['territoires', 'run-report'],
    )
    const { payload: p, chargement } = wrapper.vm.etat

    expect(chargement.value).toBe(true)
    expect(p.value.territoires).toEqual(territoiresFixture)

    resoudreRun(runReportFraisFixture)
    await flushPromises()
    expect(chargement.value).toBe(false)
    expect(p.value.runReport).toEqual(runReportFraisFixture)
  })

  it('un échec de wait-set → l’erreur typée, kind préservé', async () => {
    const wrapper = await monter(
      async (fichier) => {
        if (fichier === 'territoires') throw new PayloadError('fetch', 'reference-territoriale', 'boom')
        return chargerDepuis(payload)(fichier)
      },
      ['territoires'],
    )
    const { erreur, chargement } = wrapper.vm.etat

    expect(chargement.value).toBe(false)
    expect(erreur.value).toBeInstanceOf(PayloadError)
    expect(erreur.value).toMatchObject({ kind: 'fetch', file: 'reference-territoriale' })
  })

  it('un chargeur injecté ne change pas le défaut demand-driven de production (#873)', async () => {
    const demandes: Fichier[] = []
    const wrapper = await monter(
      async (fichier) => {
        demandes.push(fichier)
        return chargerDepuis(payload)(fichier)
      },
      ['territoires'],
    )

    expect(demandes).toEqual(['territoires', 'territoires-metadata'])
    expect(wrapper.vm.etat.chargement.value).toBe(false)
  })

  it('un chargeur injecté sans wait-set démarre uniquement les fichiers conservés', async () => {
    const demandes: Fichier[] = []
    await monter(
      async (fichier) => {
        demandes.push(fichier)
        return chargerDepuis(payload)(fichier)
      },
      undefined,
    )

    const attendues = new Set<Fichier>([
      'territoires',
      'territoires-metadata',
      'run-report',
      'vintages',
      ...THEMES_CANONIQUES.map((theme) => `theme_${theme}` as Fichier),
    ])
    expect([...new Set(demandes)].sort()).toEqual([...attendues].sort())
  })
})

describe('le store progressif — échecs scopés (option C)', () => {
  it('un échec d’arrière-plan laisse erreur null — la page vit', async () => {
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {})
    const wrapper = await monter(
      async (fichier) => {
        if (fichier === 'theme_habitat') {
          throw new PayloadError('validation', 'theme_habitat.json', 'drift')
        }
        return chargerDepuis(payload)(fichier)
      },
      ['territoires', 'run-report'],
      ['territoires', 'run-report', 'theme_habitat'],
    )
    const { payload: p, erreur, chargement } = wrapper.vm.etat

    expect(erreur.value).toBeNull()
    expect(chargement.value).toBe(false)
    expect(p.value.themeMetadata?.habitat).toBeUndefined()
    expect(consoleError).toHaveBeenCalled()
  })

  it('une dérive de validation d’arrière-plan est distinguable d’un échec de transport', async () => {
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {})
    const wrapper = await monter(
      async (fichier) => {
        if (fichier === 'theme_habitat') {
          throw new PayloadError('fetch', 'theme_habitat.json', 'réseau')
        }
        return chargerDepuis(payload)(fichier)
      },
      ['territoires'],
      ['territoires', 'theme_habitat'],
    )
    const { erreur } = wrapper.vm.etat

    expect(erreur.value).toBeNull()
    expect(consoleError).not.toHaveBeenCalled()
  })

  it('une métadonnée 404 seule (consommateur Sources) reste une absence honnête, sans dérive', async () => {
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {})
    const wrapper = await monter(
      async (fichier) => {
        if (fichier.startsWith('theme_')) return null
        return chargerDepuis(payload)(fichier)
      },
      ['territoires-metadata', 'vintages', 'theme_demographie'],
      ['territoires-metadata', 'vintages', 'theme_demographie'],
    )
    const { erreur, chargement, payload: p } = wrapper.vm.etat

    expect(consoleError).not.toHaveBeenCalled()
    expect(chargement.value).toBe(false)
    expect(erreur.value).toBeNull()
    expect(p.value.themeMetadata).toEqual({})
  })

  it('une métadonnée 404 seule se récupère par un retry scopé', async () => {
    const demandes: Fichier[] = []
    let metadataEchoue = true
    const wrapper = await monter(
      async (fichier) => {
        demandes.push(fichier)
        if (fichier === 'theme_demographie') {
          if (metadataEchoue) {
            metadataEchoue = false
            throw new PayloadError('fetch', 'theme_demographie.json', 'boom')
          }
          return metadonneesThemesFixtures.demographie
        }
        return chargerDepuis(payload)(fichier)
      },
      ['territoires-metadata', 'vintages', 'theme_demographie'],
    )
    const { erreur, payload: p, recharger } = wrapper.vm.etat

    expect(erreur.value).toMatchObject({ kind: 'fetch', file: 'theme_demographie.json' })
    expect(p.value.themeMetadata).toEqual({})

    const avant = demandes.length
    recharger()
    await flushPromises()

    expect(demandes.slice(avant)).toEqual(['theme_demographie'])
    expect(erreur.value).toBeNull()
    expect(p.value.themeMetadata?.demographie).toEqual(metadonneesThemesFixtures.demographie)
  })

  it('recharger refetch UNIQUEMENT les fichiers échoués — jamais le full set', async () => {
    const demandes: Fichier[] = []
    let vintagesEchoue = true
    const wrapper = await monter(
      async (fichier) => {
        demandes.push(fichier)
        if (fichier === 'vintages' && vintagesEchoue) {
          vintagesEchoue = false
          throw new PayloadError('fetch', 'vintages.json', 'boom')
        }
        return chargerDepuis(payload)(fichier)
      },
      ['territoires'],
      ['territoires', 'vintages'],
    )
    const { erreur, recharger, payload: p } = wrapper.vm.etat

    expect(erreur.value).toBeNull()
    expect(p.value.vintages).toBeNull()
    const demandesInitiales = demandes.length

    recharger()
    await flushPromises()

    expect(demandes.slice(demandesInitiales)).toEqual(['vintages'])
    expect(p.value.vintages).toEqual(vintagesFixture)
  })

  it('recharger après un échec de wait-set : le retry remet la page debout', async () => {
    let territoiresEchoue = true
    const wrapper = await monter(
      async (fichier) => {
        if (fichier === 'territoires' && territoiresEchoue) {
          territoiresEchoue = false
          throw new PayloadError('fetch', 'reference-territoriale', 'boom')
        }
        return chargerDepuis(payload)(fichier)
      },
      ['territoires'],
    )
    const { erreur, recharger, chargement } = wrapper.vm.etat

    expect(erreur.value).toMatchObject({ kind: 'fetch' })

    recharger()
    await flushPromises()

    expect(erreur.value).toBeNull()
    expect(chargement.value).toBe(false)
  })
})
