import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { TransformStream } from 'node:stream/web'
import { deflateRawSync, inflateRawSync } from 'node:zlib'

import { flushPromises, mount } from '@vue/test-utils'
import { nextTick } from 'vue'
import { createMemoryHistory, createRouter } from 'vue-router'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { encodeAtelierLink, type AtelierState, type Codec } from '../atelier'
import { CAHIER_SCHEMA_VERSION, type Cahier } from '../cahier/cahier'
import {
  AJOUTER_PAGE_LABEL, ATELIER_LABEL, CAHIER_FIGURES_ENABLED, DEFAULT_PAGE_TITLE,
  EMPTY_PAGE_TEXT, FORMAT_BIENTOT_LABEL, FORMAT_LABEL, MES_CAHIERS_LABEL, PARTAGER_LABEL, SOMMAIRE_LABEL,
  detailSuppressionCahier, titreSuppressionCahier, titreSuppressionPage,
} from '../cahier/content'
import { ACCUEIL_LABEL } from '../components/enTeteContent'
import { createDeviceCahierStore } from '../cahier/deviceStore'
import { decodeCahierFragment, encodeCahierFragment, withCahierPage } from '../cahier/fragment'
import { routes } from '../router'
import AtelierView from '../views/AtelierView.vue'

/**
 * L'Atelier (#1271, #1285) édite un Cahier : Pages → Rangées → Blocs de texte.
 *
 * Testé au ras de ce que lit le lecteur : une seule Page affichée à la fois,
 * choisie dans le sommaire et explicite dans le fragment d'URL ; le sommaire
 * porte le réordonnancement et « Ajouter une page » ; chaque Page se termine
 * par ses voisines ; l'en-tête est celui des pages de Territoire (fil, titre
 * éditable, Partager · Mes cahiers) ; le travail reste gardé sur l'appareil.
 */
const codec: Codec = {
  async deflate(bytes) { return new Uint8Array(deflateRawSync(bytes)) },
  async inflate(bytes) { return new Uint8Array(inflateRawSync(bytes)) },
}

function fluxMemoire(transformer: (octets: Uint8Array) => Uint8Array): TransformStream {
  return new TransformStream<Uint8Array, Uint8Array>({
    transform(chunk, controller) {
      controller.enqueue(transformer(new Uint8Array(chunk.buffer, chunk.byteOffset, chunk.byteLength)))
    },
  })
}

class CompressionStreamMemoire {
  private readonly flux = fluxMemoire((octets) => new Uint8Array(deflateRawSync(octets)))
  get readable() { return this.flux.readable }
  get writable() { return this.flux.writable }
}

class DecompressionStreamMemoire {
  private readonly flux = fluxMemoire((octets) => new Uint8Array(inflateRawSync(octets)))
  get readable() { return this.flux.readable }
  get writable() { return this.flux.writable }
}

const montees: Array<ReturnType<typeof mount>> = []
const ecrirePressePapier = vi.fn(async (_texte: string) => {})

async function monter(chemin = '/atelier', options: { attachTo?: HTMLElement } = {}) {
  const router = createRouter({ history: createMemoryHistory(), routes })
  await router.push(chemin)
  await router.isReady()
  const wrapper = mount(AtelierView, {
    global: { plugins: [router] },
    ...(options.attachTo ? { attachTo: options.attachTo } : {}),
  })
  // Le codec de la vue est un flux en mémoire : flushPromises suffit, aucune
  // avance de timer ne peut cacher une restauration.
  await flushPromises()
  montees.push(wrapper)
  return { router, wrapper }
}

function page(wrapper: ReturnType<typeof mount>, index = 0) {
  return wrapper.findAll('[data-page]')[index]!
}

function sommaireEntrees(wrapper: ReturnType<typeof mount>) {
  return wrapper.findAll('.cahier-spine .atelier-sommaire__entree')
}

function sommaireLabels(wrapper: ReturnType<typeof mount>): string[] {
  return wrapper.findAll('.cahier-spine a').map((lien) => lien.findAll('span')[1]!.text())
}

function pageDuHash(hash: string): string | null {
  return new URLSearchParams(hash.replace(/^#/, '')).get('p')
}

/** Ce que le lecteur voit, espaces compris : la mise en page ne les compte pas. */
function texteVisible(element: { text(): string }): string {
  return element.text().replace(/\s/gu, '')
}

/** Un Cahier de texte seulement : le Bloc lu porte un Markdown. */
function markdownBloc(bloc: { kind: string; markdown?: string } | undefined): string | undefined {
  return bloc?.kind === 'text' ? bloc.markdown : undefined
}

async function ajouterPage(wrapper: ReturnType<typeof mount>): Promise<void> {
  await wrapper.find('.cahier-spine .atelier-sommaire-ajouter').trigger('click')
  await flushPromises()
}

async function choisirPage(wrapper: ReturnType<typeof mount>, index: number): Promise<void> {
  await wrapper.findAll('.cahier-spine .atelier-sommaire__entree a')[index]!.trigger('click')
  await flushPromises()
}

async function ajouterTexte(wrapper: ReturnType<typeof mount>, texte: string, index = 0): Promise<void> {
  const section = page(wrapper, index)
  await section.find('button.atelier-ajouter-texte').trigger('click')
  await section.find('textarea.atelier-prose-zone').setValue(texte)
  await section.find('button[aria-label="Enregistrer le texte"]').trigger('click')
}

function cahierAvecTexte(id: string, titre: string, texte: string): Cahier {
  return {
    schemaVersion: CAHIER_SCHEMA_VERSION,
    id,
    title: titre,
    pages: [{
      id: `${id}-page`,
      title: 'Chapitre',
      rangees: [{
        id: `${id}-rangee`,
        alignement: 'haut',
        colonnes: [{ poids: 1, blocs: [{ kind: 'text', id: `${id}-bloc`, markdown: texte }] }],
      }],
    }],
  }
}

function cahierDeuxPages(): Cahier {
  return {
    schemaVersion: CAHIER_SCHEMA_VERSION,
    id: 'c-deux',
    title: 'Deux pages',
    pages: [
      {
        id: 'page-un',
        title: 'Introduction',
        rangees: [{ id: 'rangee-un', alignement: 'haut', colonnes: [{ poids: 1, blocs: [{ kind: 'text', id: 'bloc-un', markdown: 'Premier' }] }] }],
      },
      {
        id: 'page-deux',
        title: 'Méthode',
        rangees: [{ id: 'rangee-deux', alignement: 'haut', colonnes: [{ poids: 1, blocs: [{ kind: 'text', id: 'bloc-deux', markdown: 'Second' }] }] }],
      },
    ],
  }
}

function amorcerDeuxCahiers(): void {
  const horodatage = (minute: number) => `2026-12-02T10:${String(minute).padStart(2, '0')}:00.000Z`
  const store = createDeviceCahierStore(window.localStorage, () => horodatage(0))
  store.save(cahierAvecTexte('c-ancien', 'Ancien', 'Texte ancien'))
  const plusRecent = createDeviceCahierStore(window.localStorage, () => horodatage(1))
  plusRecent.save(cahierAvecTexte('c-recent', 'Récent', 'Texte récent'))
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
  vi.stubGlobal('CompressionStream', CompressionStreamMemoire)
  vi.stubGlobal('DecompressionStream', DecompressionStreamMemoire)
  ecrirePressePapier.mockClear()
  Object.defineProperty(navigator, 'clipboard', {
    configurable: true,
    value: { writeText: ecrirePressePapier },
  })
  window.localStorage.clear()
})

afterEach(() => {
  for (const wrapper of montees.splice(0)) wrapper.unmount()
  vi.useRealTimers()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
  delete (document as unknown as Record<string, unknown>).visibilityState
  window.localStorage.clear()
})

describe('atelier — Page ouverte et en-tête partagé', () => {
  it('ouvre exactement une Page, son entrée au sommaire et l’en-tête des pages de Territoire', async () => {
    const { router, wrapper } = await monter()

    expect(wrapper.findAll('[data-page]')).toHaveLength(1)
    expect(sommaireLabels(wrapper)).toEqual([DEFAULT_PAGE_TITLE])
    const liens = wrapper.findAll('.cahier-spine a')
    expect(liens).toHaveLength(1)
    // L'ancre est l'identité de la Page (`page-…`), jamais un second préfixe.
    expect(liens[0]!.attributes('href')).toBe(`#${page(wrapper).attributes('data-page')}`)
    expect(page(wrapper).attributes('id')).toBe(page(wrapper).attributes('data-page'))
    expect(liens[0]!.attributes('href')).not.toContain('page-page-')
    expect(liens[0]!.find('.spine-number').text()).toBe('01')
    // La Page affichée est explicite dans le fragment, jamais dans la requête.
    expect(router.currentRoute.value.query).toEqual({})
    expect(pageDuHash(router.currentRoute.value.hash)).toBe(page(wrapper).attributes('data-page'))

    // Le sommaire téléphone est le même, sous un « details » repliable.
    expect(wrapper.find('.spine-title').text()).toBe(SOMMAIRE_LABEL)
    expect(wrapper.find('details.mobile-index summary').text()).toBe(SOMMAIRE_LABEL)
    expect(wrapper.findAll('.mobile-index a')).toHaveLength(1)

    // L'en-tête partagé : fil, titre éditable, actions centrées ; ni puce ni onglets.
    const entete = wrapper.find('.fiche-en-tete-surface')
    expect(entete.exists()).toBe(true)
    expect(entete.find('.fil-ariane').text()).toContain(ACCUEIL_LABEL)
    expect(entete.find('.fil-ariane').text()).toContain(ATELIER_LABEL)
    expect(entete.find('.fiche-titre h1').text()).toContain('Cahier sans titre')
    expect(entete.find('.atelier-partager').text()).toContain(PARTAGER_LABEL)
    expect(entete.find('.atelier-mes-cahiers-bouton').text()).toContain(MES_CAHIERS_LABEL)
    // Les deux actions portent le rôle de lien de l'en-tête, pas le rouge du
    // Cahier, et rien ne les sépare qu'un espacement.
    expect(entete.find('.atelier-partager').classes()).toContain('entete-lien')
    expect(entete.find('.atelier-mes-cahiers-bouton').classes()).toContain('entete-lien')
    expect(entete.find('.atelier-lien-separateur').exists()).toBe(false)
    expect(entete.find('.atelier-partager').classes()).not.toContain('atelier-lien')
    expect(entete.find('.puce-type').exists()).toBe(false)
    expect(entete.find('[role="tab"]').exists()).toBe(false)
    expect(wrapper.find('.atelier-running-head').exists()).toBe(false)

    const premiere = page(wrapper)
    // La numérotation ne vit que dans le sommaire.
    expect(premiere.find('.page-heading-index').exists()).toBe(false)
    expect(premiere.find('button.atelier-ajouter-texte').text()).toContain('Ajouter un texte')
    // #1272 : la figure est offerte depuis le constructeur.
    expect(CAHIER_FIGURES_ENABLED).toBe(true)
    expect(premiere.find('button.atelier-ajouter-figure').exists()).toBe(true)
    expect(premiere.find('.atelier-page__vide').text()).toBe(EMPTY_PAGE_TEXT)
    expect(EMPTY_PAGE_TEXT).toBe('Cette page est vide : ajoutez un texte ou une figure.')
  })

  it('ne montre pas la page Sources ni son entrée tant qu’aucune figure n’existe', async () => {
    const { wrapper } = await monter()
    expect(wrapper.find('.atelier-sources').exists()).toBe(false)
    expect(sommaireLabels(wrapper)).toEqual([DEFAULT_PAGE_TITLE])
    expect(wrapper.find('.mobile-index').text()).not.toContain('Sources')
  })

  it('garde « Ajouter une page » sous le sommaire, jamais après la Page', async () => {
    const { wrapper } = await monter()
    const ajout = wrapper.find('.cahier-spine .atelier-sommaire-ajouter')
    expect(ajout.exists()).toBe(true)
    expect(ajout.text()).toContain(AJOUTER_PAGE_LABEL)
    expect(wrapper.find('.cahier-pages button.atelier-ajouter-page').exists()).toBe(false)
    // Le repli téléphone porte la même commande.
    expect(wrapper.find('.mobile-index .atelier-sommaire-ajouter').exists()).toBe(true)
  })
})

describe('atelier — textes et ancres', () => {
  it('ajoute un Bloc de texte et rend le sous-ensemble Markdown', async () => {
    const { wrapper } = await monter()
    await ajouterTexte(wrapper, '## Introduction\nUn **mot gras** et une *emphase*.\n- un\n- deux')

    const prose = page(wrapper).find('.atelier-md')
    expect(prose.find('h2').text()).toBe('Introduction')
    expect(prose.find('strong').text()).toBe('mot gras')
    expect(prose.find('em').text()).toBe('emphase')
    expect(prose.findAll('li').map((li) => li.text())).toEqual(['un', 'deux'])
  })

  it('donne au titre d’un Bloc de texte une ancre stable', async () => {
    const { wrapper } = await monter()
    await ajouterTexte(wrapper, '## Économie\nTexte')

    const bloc = page(wrapper).find('.bloc-prose')
    expect(bloc.find('h2').attributes('id')).toBe(`${bloc.attributes('data-bloc')}-economie`)
  })

  it('ne garde pas un Bloc de texte vide', async () => {
    const { wrapper } = await monter()
    const section = page(wrapper)
    await section.find('button.atelier-ajouter-texte').trigger('click')
    await section.find('textarea.atelier-prose-zone').setValue('   \n  ')
    await section.find('button[aria-label="Enregistrer le texte"]').trigger('click')

    expect(page(wrapper).find('.atelier-md').exists()).toBe(false)
    expect(page(wrapper).find('button.atelier-ajouter-figure').exists()).toBe(true)
    expect(page(wrapper).find('.atelier-page__vide').text()).toBe(EMPTY_PAGE_TEXT)
  })
})

describe('atelier — Pages', () => {
  it('ajoute une Page depuis le sommaire, la sélectionne et déplace le focus sur son titre', async () => {
    const { router, wrapper } = await monter('/atelier', { attachTo: document.body })
    await ajouterPage(wrapper)

    expect(sommaireLabels(wrapper)).toEqual([DEFAULT_PAGE_TITLE, DEFAULT_PAGE_TITLE])
    // Une seule Page est dans le DOM : la nouvelle.
    expect(wrapper.findAll('[data-page]')).toHaveLength(1)
    const nouvelle = page(wrapper)
    expect(nouvelle.attributes('data-page')).toBe(sommaireEntrees(wrapper)[1]!.attributes('data-sommaire-id'))
    expect(pageDuHash(router.currentRoute.value.hash))
      .toBe(sommaireEntrees(wrapper)[1]!.attributes('data-sommaire-id'))
    expect(document.activeElement).toBe(nouvelle.find('.atelier-titre-bouton').element)

    // La Page courante est marquée comme la production, sur les deux sommaire.
    const [premiereEntree, secondeEntree] = sommaireEntrees(wrapper)
    expect(premiereEntree!.find('a').attributes('aria-current')).toBeUndefined()
    expect(secondeEntree!.find('a').attributes('aria-current')).toBe('page')
    expect(wrapper.findAll('.mobile-index a')[1]!.attributes('aria-current')).toBe('page')

    // Les commandes de déplacement sont attachées à l'entrée qu'elles déplacent.
    expect(premiereEntree!.find('.atelier-sommaire__deplacer').exists()).toBe(false)
    expect(secondeEntree!.findAll('.atelier-sommaire__deplacer button')).toHaveLength(2)

    // La Page ouverte est la dernière : elle n'a qu'un voisin, vers l'arrière.
    expect(nouvelle.find('.cahier-pagination__lien').text()).toContain(DEFAULT_PAGE_TITLE)
    expect(nouvelle.find('.cahier-pagination__lien--suivante').exists()).toBe(false)
  })

  it('titre la Page ouverte en ligne et la reprend au sommaire', async () => {
    const { wrapper } = await monter()
    const section = page(wrapper)
    await section.find('.atelier-page-titre .atelier-titre-bouton').trigger('click')
    await section.find('.atelier-page-titre .atelier-titre-champ').setValue('Méthode')
    await section.find('.atelier-page-titre .atelier-titre-champ').trigger('keydown.enter')

    expect(sommaireLabels(wrapper)).toEqual(['Méthode'])
    expect(page(wrapper).find('.atelier-page-titre').text()).toBe('Méthode')
  })

  it('réordonne la Page sélectionnée avec Monter et Descendre, dans le sommaire', async () => {
    const { wrapper } = await monter()
    await ajouterPage(wrapper)
    const [premierId, secondId] = sommaireEntrees(wrapper).map((entree) => entree.attributes('data-sommaire-id'))

    await wrapper.find('.cahier-spine button[aria-label^="Monter la page"]').trigger('click')
    expect(sommaireEntrees(wrapper).map((entree) => entree.attributes('data-sommaire-id')))
      .toEqual([secondId, premierId])
    // La Page sélectionnée reste la même après le déplacement.
    expect(page(wrapper).attributes('data-page')).toBe(secondId)
    expect(wrapper.find('.cahier-spine button[aria-label^="Monter la page"]').attributes('disabled')).toBeDefined()

    await wrapper.find('.cahier-spine button[aria-label^="Descendre la page"]').trigger('click')
    expect(sommaireEntrees(wrapper).map((entree) => entree.attributes('data-sommaire-id')))
      .toEqual([premierId, secondId])
  })

  it('réordonne une Page par glisser-déposer dans le sommaire', async () => {
    const { wrapper } = await monter()
    await ajouterPage(wrapper)
    const [premier, second] = sommaireEntrees(wrapper)
    const premierId = premier!.attributes('data-sommaire-id')
    const secondId = second!.attributes('data-sommaire-id')

    await second!.trigger('dragstart')
    await premier!.trigger('drop')

    expect(sommaireEntrees(wrapper).map((entree) => entree.attributes('data-sommaire-id')))
      .toEqual([secondId, premierId])
    expect(page(wrapper).attributes('data-page')).toBe(secondId)
  })

  it('demande confirmation, nomme la Page et son compte de Blocs, puis rend le focus au déclencheur', async () => {
    const { wrapper } = await monter('/atelier', { attachTo: document.body })
    await ajouterTexte(wrapper, 'Un texte')
    await ajouterPage(wrapper)
    await choisirPage(wrapper, 0)

    const declencheur = page(wrapper).find('button[aria-label^="Retirer la page"]')
    ;(declencheur.element as HTMLElement).focus()
    await declencheur.trigger('click')
    await nextTick()
    await flushPromises()

    expect(wrapper.get('dialog').attributes('open')).toBeDefined()
    expect(wrapper.find('.cahier-dialog__title').text()).toBe(titreSuppressionPage(DEFAULT_PAGE_TITLE))
    expect(wrapper.find('.atelier-dialog__detail').text()).toBe('Cette page contient 1 bloc.')
    expect(document.activeElement).toBe(wrapper.find('.atelier-dialog__annuler').element)

    await wrapper.get('dialog').trigger('cancel')
    await nextTick()
    await flushPromises()
    expect(wrapper.get('dialog').attributes('open')).toBeUndefined()
    expect(sommaireEntrees(wrapper)).toHaveLength(2)
    expect(document.activeElement).toBe(declencheur.element)
  })

  it('retire la Page ouverte et ouvre sa voisine', async () => {
    const { wrapper } = await monter('/atelier', { attachTo: document.body })
    await ajouterPage(wrapper)
    const [premierId] = sommaireEntrees(wrapper).map((entree) => entree.attributes('data-sommaire-id'))

    await page(wrapper).find('button[aria-label^="Retirer la page"]').trigger('click')
    await nextTick()
    await wrapper.find('.atelier-dialog__supprimer').trigger('click')
    await flushPromises()

    expect(sommaireEntrees(wrapper)).toHaveLength(1)
    expect(page(wrapper).attributes('data-page')).toBe(premierId)
    expect(document.activeElement).toBe(page(wrapper).find('.atelier-titre-bouton').element)
  })

  it('ne montre pas de compte de Blocs pour une Page vide', async () => {
    const { wrapper } = await monter('/atelier', { attachTo: document.body })
    await ajouterPage(wrapper)
    await page(wrapper).find('button[aria-label^="Retirer la page"]').trigger('click')
    await nextTick()
    await flushPromises()

    expect(wrapper.find('.cahier-dialog__title').text()).toContain('Supprimer la page')
    expect(wrapper.find('.atelier-dialog__detail').exists()).toBe(false)
  })

  it('rend un titre de Page de 200 caractères sans espace sans sortir de l’en-tête', async () => {
    const long = 'x'.repeat(200)
    const cahier = cahierAvecTexte('c-long', 'Cahier', 'Texte')
    cahier.pages[0]!.title = long
    const hash = await encodeCahierFragment(cahier, codec)

    const { wrapper } = await monter(`/atelier${hash}`)

    expect(wrapper.find('.atelier-page-titre').text()).toBe(long)
    expect(page(wrapper).find('.atelier-page__actions').exists()).toBe(true)
  })

  it('termine chaque Page par les Pages voisines, nommées et au clavier', async () => {
    const hash = await encodeCahierFragment(cahierDeuxPages(), codec)
    const { wrapper } = await monter(`/atelier${withCahierPage(hash, 'page-un')}`)

    expect(page(wrapper).attributes('data-page')).toBe('page-un')
    expect(page(wrapper).find('.cahier-pagination__lien--suivante').attributes('aria-label'))
      .toBe('Page suivante : Méthode')
    // Le lien ne rend que la destination et son sens : aucun sur-libellé (#1311).
    expect(texteVisible(page(wrapper).find('.cahier-pagination__lien--suivante')))
      .toBe('Méthode→')
    expect(page(wrapper).find('.cahier-pagination__lien').exists()).toBe(true)

    await page(wrapper).find('.cahier-pagination__lien--suivante').trigger('click')
    await flushPromises()
    expect(page(wrapper).attributes('data-page')).toBe('page-deux')
    expect(page(wrapper).find('.cahier-pagination__lien').attributes('aria-label'))
      .toBe('Page précédente : Introduction')
    expect(texteVisible(page(wrapper).find('.cahier-pagination__lien')))
      .toBe('←Introduction')

    await page(wrapper).find('.cahier-pagination__lien').trigger('click')
    await flushPromises()
    expect(page(wrapper).attributes('data-page')).toBe('page-un')
  })

  it('rouvre la Page portée par le fragment, et la garde au fil du choix', async () => {
    const hash = await encodeCahierFragment(cahierDeuxPages(), codec)
    const { router, wrapper } = await monter(`/atelier${withCahierPage(hash, 'page-deux')}`)

    expect(page(wrapper).attributes('data-page')).toBe('page-deux')
    expect(page(wrapper).find('.atelier-md').text()).toBe('Second')

    await choisirPage(wrapper, 0)
    expect(pageDuHash(router.currentRoute.value.hash)).toBe('page-un')
    expect(page(wrapper).find('.atelier-md').text()).toBe('Premier')
  })

  it('demande la même confirmation pour un Cahier, avec son compte de Pages', async () => {
    amorcerDeuxCahiers()
    const { wrapper } = await monter('/atelier', { attachTo: document.body })
    await wrapper.find('button.atelier-mes-cahiers-bouton').trigger('click')

    const ligne = wrapper.findAll('.atelier-mes-cahiers li').find((item) => item.text().includes('Récent'))!
    const declencheur = ligne.find('button.atelier-supprimer-cahier')
    ;(declencheur.element as HTMLElement).focus()
    await declencheur.trigger('click')
    await nextTick()
    await flushPromises()

    expect(wrapper.find('.cahier-dialog__title').text()).toBe(titreSuppressionCahier('Récent'))
    expect(wrapper.find('.atelier-dialog__detail').text()).toBe(detailSuppressionCahier(1))
    expect(document.activeElement).toBe(wrapper.find('.atelier-dialog__annuler').element)

    await wrapper.get('dialog').trigger('cancel')
    await nextTick()
    await flushPromises()
    expect(document.activeElement).toBe(declencheur.element)
    expect(createDeviceCahierStore(window.localStorage).list()).toHaveLength(2)
  })
})

describe('atelier — ouverture et suppression', () => {
  it('ouvre le Cahier le plus récemment modifié sur un /atelier nu', async () => {
    amorcerDeuxCahiers()

    const { wrapper } = await monter()

    expect(wrapper.find('.atelier-cahier-titre').text()).toContain('Récent')
    expect(wrapper.find('.atelier-md').text()).toBe('Texte récent')
  })

  it('laisse un fragment `#c=` gagner sur le Cahier le plus récent de l’appareil', async () => {
    amorcerDeuxCahiers()
    const partage = cahierAvecTexte('c-partage', 'Partagé', 'Texte partagé')
    const hash = await encodeCahierFragment(partage, codec)

    const { wrapper } = await monter(`/atelier${hash}`)

    expect(wrapper.find('.atelier-cahier-titre').text()).toContain('Partagé')
    expect(wrapper.find('.atelier-md').text()).toBe('Texte partagé')
  })

  it('« Nouveau cahier » ouvre un Cahier vide qui n’entre dans la liste qu’à la première édition', async () => {
    amorcerDeuxCahiers()
    const { wrapper } = await monter()

    await wrapper.find('button.atelier-mes-cahiers-bouton').trigger('click')
    await wrapper.find('button.atelier-nouveau-cahier').trigger('click')
    await flushPromises()

    expect(wrapper.find('.atelier-cahier-titre').text()).toContain('Cahier sans titre')
    expect(wrapper.find('.atelier-md').exists()).toBe(false)
    expect(createDeviceCahierStore(window.localStorage).list()).toHaveLength(2)

    // Même un flush (fermeture) ne doit pas inscrire un Cahier vide.
    window.dispatchEvent(new Event('pagehide'))
    await flushPromises()
    expect(createDeviceCahierStore(window.localStorage).list()).toHaveLength(2)

    await ajouterTexte(wrapper, 'Premier texte')
    await vi.advanceTimersByTimeAsync(450)
    await flushPromises()
    expect(createDeviceCahierStore(window.localStorage).list()).toHaveLength(3)
  })

  it('ouvre le Cahier suivant en supprimant le courant, sans réenregistrer un Cahier vide', async () => {
    amorcerDeuxCahiers()
    const { wrapper } = await monter()
    expect(wrapper.find('.atelier-md').text()).toBe('Texte récent')

    await wrapper.find('button.atelier-mes-cahiers-bouton').trigger('click')
    const ligne = wrapper.findAll('.atelier-mes-cahiers li').find((item) => item.text().includes('Récent'))!
    await ligne.find('button.atelier-supprimer-cahier').trigger('click')
    await nextTick()
    expect(wrapper.find('.cahier-dialog__title').text()).toContain('Supprimer le cahier')
    await wrapper.find('.atelier-dialog__supprimer').trigger('click')
    await flushPromises()

    expect(wrapper.find('.atelier-md').text()).toBe('Texte ancien')
    expect(createDeviceCahierStore(window.localStorage).list().map((entree) => entree.title)).toEqual(['Ancien'])

    // Supprimer le dernier Cahier ouvre un vide qui ne rejoint pas la liste.
    if (!wrapper.find('.atelier-mes-cahiers').exists()) {
      await wrapper.find('button.atelier-mes-cahiers-bouton').trigger('click')
    }
    const derniere = wrapper.findAll('.atelier-mes-cahiers li').find((item) => item.text().includes('Ancien'))!
    await derniere.find('button.atelier-supprimer-cahier').trigger('click')
    await nextTick()
    await wrapper.find('.atelier-dialog__supprimer').trigger('click')
    await flushPromises()

    expect(wrapper.find('.atelier-md').exists()).toBe(false)
    expect(createDeviceCahierStore(window.localStorage).list()).toEqual([])

    // Le Cahier vide ouvert après suppression reste propre : un flush ne le
    // réinscrit pas dans « Mes cahiers ».
    window.dispatchEvent(new Event('pagehide'))
    await flushPromises()
    expect(createDeviceCahierStore(window.localStorage).list()).toEqual([])
  })

  it('survit à une suppression impossible et rafraîchit la liste', async () => {
    amorcerDeuxCahiers()
    const { wrapper } = await monter()
    await wrapper.find('button.atelier-mes-cahiers-bouton').trigger('click')

    const setItem = vi.spyOn(window.localStorage, 'setItem').mockImplementation(() => {
      throw new Error('quota')
    })
    const ligne = wrapper.findAll('.atelier-mes-cahiers li').find((item) => item.text().includes('Récent'))!
    await ligne.find('button.atelier-supprimer-cahier').trigger('click')
    await nextTick()
    await wrapper.find('.atelier-dialog__supprimer').trigger('click')
    await flushPromises()
    setItem.mockRestore()

    expect(wrapper.find('.atelier-notice').text()).toMatch(/suppression impossible/i)
    expect(wrapper.find('.atelier-mes-cahiers').exists()).toBe(true)
  })
})

describe('atelier — travail gardé sur l’appareil', () => {
  it('enregistre automatiquement le Cahier et le liste dans « Mes cahiers »', async () => {
    const { wrapper } = await monter()
    await ajouterTexte(wrapper, 'Texte gardé')
    await vi.advanceTimersByTimeAsync(450)
    await flushPromises()

    const summaries = createDeviceCahierStore(window.localStorage).list()
    expect(summaries).toHaveLength(1)
    const enregistre = createDeviceCahierStore(window.localStorage).load(summaries[0]!.id)
    expect(markdownBloc(enregistre?.pages[0]!.rangees[0]!.colonnes[0]!.blocs[0])).toBe('Texte gardé')

    await wrapper.find('button.atelier-mes-cahiers-bouton').trigger('click')
    expect(wrapper.find('.atelier-mes-cahiers').text()).toContain(summaries[0]!.title)
  })

  it('vide le différé sur pagehide sans perdre le dernier texte', async () => {
    const { router, wrapper } = await monter()
    await ajouterTexte(wrapper, 'Dernier mot')

    window.dispatchEvent(new Event('pagehide'))
    await flushPromises()

    const summaries = createDeviceCahierStore(window.localStorage).list()
    expect(summaries).toHaveLength(1)
    const enregistre = createDeviceCahierStore(window.localStorage).load(summaries[0]!.id)
    expect(markdownBloc(enregistre?.pages[0]!.rangees[0]!.colonnes[0]!.blocs[0])).toBe('Dernier mot')
    expect(router.currentRoute.value.hash.startsWith('#c=')).toBe(true)
    expect(pageDuHash(router.currentRoute.value.hash)).not.toBeNull()
  })

  it('vide le différé quand la page devient cachée', async () => {
    const { wrapper } = await monter()
    await ajouterTexte(wrapper, 'Onglet masqué')

    Object.defineProperty(document, 'visibilityState', { configurable: true, value: 'hidden' })
    document.dispatchEvent(new Event('visibilitychange'))
    await flushPromises()

    const summaries = createDeviceCahierStore(window.localStorage).list()
    expect(summaries).toHaveLength(1)
    expect(markdownBloc(createDeviceCahierStore(window.localStorage).load(summaries[0]!.id)
      ?.pages[0]!.rangees[0]!.colonnes[0]!.blocs[0]!)).toBe('Onglet masqué')
  })

  it('vide le différé au démontage', async () => {
    const { wrapper } = await monter()
    await ajouterTexte(wrapper, 'Avant démontage')

    montees.splice(montees.indexOf(wrapper), 1)
    wrapper.unmount()
    await flushPromises()

    const summaries = createDeviceCahierStore(window.localStorage).list()
    expect(summaries).toHaveLength(1)
    expect(markdownBloc(createDeviceCahierStore(window.localStorage).load(summaries[0]!.id)
      ?.pages[0]!.rangees[0]!.colonnes[0]!.blocs[0]!)).toBe('Avant démontage')
  })
})

describe('atelier — partage, fragment et ancien lien', () => {
  it('« Partager » copie le lien `/atelier#c=…` de la Page affichée, jamais la requête', async () => {
    const hash = await encodeCahierFragment(cahierDeuxPages(), codec)
    const { wrapper } = await monter(`/atelier${withCahierPage(hash, 'page-deux')}`)

    await wrapper.find('button.atelier-partager').trigger('click')
    await flushPromises()

    expect(ecrirePressePapier).toHaveBeenCalledTimes(1)
    const url = new URL(ecrirePressePapier.mock.calls[0]![0] as string)
    expect(url.pathname).toBe('/atelier')
    expect(url.search).toBe('')
    expect(url.hash.startsWith('#c=')).toBe(true)
    expect(pageDuHash(url.hash)).toBe('page-deux')
    const restaure = await decodeCahierFragment(url.hash, codec)
    expect(markdownBloc(restaure.cahier.pages[1]!.rangees[0]!.colonnes[0]!.blocs[0]!)).toBe('Second')
  })

  it('reflète le Cahier dans le fragment, jamais dans la requête, et restaure un rechargement', async () => {
    const { router, wrapper } = await monter()
    await ajouterTexte(wrapper, 'Texte rechargé')
    await vi.advanceTimersByTimeAsync(450)
    await flushPromises()

    expect(router.currentRoute.value.query).toEqual({})
    const hash = router.currentRoute.value.hash
    expect(hash.startsWith('#c=')).toBe(true)
    expect(pageDuHash(hash)).toBe(page(wrapper).attributes('data-page'))

    // Le fragment suffit : l'appareil est vidé avant le rechargement.
    montees.splice(0).forEach((montee) => montee.unmount())
    window.localStorage.clear()
    const { wrapper: recharge } = await monter(`/atelier${hash}`)
    expect(recharge.find('.atelier-md').text()).toBe('Texte rechargé')
    expect(recharge.find('.atelier-notice').exists()).toBe(false)
  })

  it('ouvre un ancien lien `?c=` avec une notice et le retire de la requête', async () => {
    const ancien: AtelierState = {
      v: 1,
      title: 'Ancien Atelier',
      blocks: [{ kind: 'prose', id: 'p1', markdown: 'Texte **ancien**' }],
    }
    const lien = await encodeAtelierLink(ancien, codec)
    const { router, wrapper } = await monter(`/atelier?c=${lien}`)

    expect(wrapper.find('.atelier-notice').text()).toMatch(/ancien lien/i)
    expect(wrapper.find('.atelier-md').text()).toContain('Texte ancien')
    expect(router.currentRoute.value.query.c).toBeUndefined()
    expect(router.currentRoute.value.hash.startsWith('#c=')).toBe(true)
  })

  it('ouvre un Cahier vide avec une notice sur un fragment illisible', async () => {
    const { wrapper } = await monter('/atelier#c=!!!pas-du-base64!!!')
    expect(wrapper.find('.atelier-notice').text()).toMatch(/illisible/i)
    expect(wrapper.findAll('[data-page]')).toHaveLength(1)
  })

  it('rend le texte injecté comme du texte littéral, sans lien ni HTML', async () => {
    const cahier = cahierAvecTexte('c-injecte', 'Sûr', '<img src=x onerror="alert(1)">\n[Cliquer](javascript:alert(1))')
    const hash = await encodeCahierFragment(cahier, codec)
    const { wrapper } = await monter(`/atelier${hash}`)

    expect(wrapper.text()).toContain('<img src=x onerror="alert(1)">')
    expect(wrapper.text()).toContain('[Cliquer](javascript:alert(1))')
    expect(wrapper.find('img').exists()).toBe(false)
    expect(wrapper.find('a[href^="javascript"]').exists()).toBe(false)
  })
})

describe('atelier — Rangées, colonnes, Encadrés et déplacements', () => {
  function rangees(wrapper: ReturnType<typeof mount>) {
    return page(wrapper).findAll('.atelier-rangee')
  }

  function blocs(wrapper: ReturnType<typeof mount>) {
    return page(wrapper).findAll('.atelier-bloc')
  }

  async function ajouterRangee(wrapper: ReturnType<typeof mount>): Promise<void> {
    await page(wrapper).find('.atelier-ajouter-rangee').trigger('click')
    await nextTick()
  }

  it('ajoute une Rangée, des colonnes et choisit une répartition sensible', async () => {
    const { wrapper } = await monter()
    await ajouterTexte(wrapper, 'Une colonne')

    expect(rangees(wrapper)[0]!.findAll('.atelier-colonne')).toHaveLength(1)

    await rangees(wrapper)[0]!.find('button[aria-label="Ajouter une colonne"]').trigger('click')
    await nextTick()
    let rangee = rangees(wrapper)[0]!
    expect(rangee.findAll('.atelier-colonne')).toHaveLength(2)
    expect(rangee.attributes('data-poids')).toBe('1 1')
    expect(rangee.find('select').findAll('option').map((option) => option.text()))
      .toEqual(['50 % · 50 %', '67 % · 33 %', '33 % · 67 %'])

    await rangee.find('select').setValue('2 1')
    await nextTick()
    rangee = rangees(wrapper)[0]!
    expect(rangee.attributes('data-poids')).toBe('2 1')

    await rangee.find('button[aria-label="Inverser les colonnes"]').trigger('click')
    await nextTick()
    expect(rangees(wrapper)[0]!.attributes('data-poids')).toBe('1 2')
    // Le texte déjà placé n'a pas bougé.
    expect(rangees(wrapper)[0]!.text()).toContain('Une colonne')

    // Trois colonnes au plus : le bouton d'ajout disparaît au troisième.
    await rangees(wrapper)[0]!.find('button[aria-label="Ajouter une colonne"]').trigger('click')
    await nextTick()
    expect(rangees(wrapper)[0]!.findAll('.atelier-colonne')).toHaveLength(3)
    expect(rangees(wrapper)[0]!.find('button[aria-label="Ajouter une colonne"]').exists()).toBe(false)
  })

  it('ajoute une Rangée et bascule son alignement', async () => {
    const { wrapper } = await monter()
    await ajouterRangee(wrapper)
    await ajouterRangee(wrapper)

    expect(rangees(wrapper)).toHaveLength(2)
    await rangees(wrapper)[1]!.find('button[aria-label="Centrer la rangée"]').trigger('click')
    await nextTick()
    expect(rangees(wrapper)[1]!.find('.atelier-rangee__colonnes').classes())
      .toContain('atelier-rangee__colonnes--centre')

    await rangees(wrapper)[1]!.find('button[aria-label="Aligner la rangée en haut"]').trigger('click')
    await nextTick()
    expect(rangees(wrapper)[1]!.find('.atelier-rangee__colonnes').classes())
      .not.toContain('atelier-rangee__colonnes--centre')
  })

  it('encadre deux Rangées contiguës et marque le cadre de la première à la dernière', async () => {
    const { wrapper } = await monter()
    await ajouterRangee(wrapper)
    await ajouterRangee(wrapper)
    await ajouterRangee(wrapper)

    await rangees(wrapper)[0]!.find('button[aria-label="Encadrer la rangée"]').trigger('click')
    await nextTick()
    await rangees(wrapper)[1]!.find('button[aria-label="Encadrer la rangée"]').trigger('click')
    await nextTick()

    const [premiere, seconde, hors] = rangees(wrapper)
    expect(premiere!.classes()).toContain('atelier-rangee--encadree')
    expect(premiere!.classes()).toContain('atelier-rangee--encadre-debut')
    expect(premiere!.classes()).not.toContain('atelier-rangee--encadre-fin')
    expect(seconde!.classes()).toContain('atelier-rangee--encadree')
    expect(seconde!.classes()).toContain('atelier-rangee--encadre-fin')
    expect(hors!.classes()).not.toContain('atelier-rangee--encadree')

    // La commande nomme maintenant le retrait de l'Encadré.
    await rangees(wrapper)[0]!.find('button[aria-label="Retirer l’encadré de la rangée"]').trigger('click')
    await nextTick()
    expect(rangees(wrapper)[0]!.classes()).not.toContain('atelier-rangee--encadree')
  })

  it('déplace un Bloc avec Monter/Descendre et annonce sa nouvelle position', async () => {
    const { wrapper } = await monter()
    await ajouterTexte(wrapper, 'Premier')
    await ajouterTexte(wrapper, 'Second')

    expect(blocs(wrapper).map((bloc) => bloc.text())).toEqual(['Premier', 'Second'])
    await blocs(wrapper)[0]!.find('button[aria-label="Descendre le bloc"]').trigger('click')
    await nextTick()
    await nextTick()

    expect(blocs(wrapper).map((bloc) => bloc.text())).toEqual(['Second', 'Premier'])
    expect(wrapper.find('.atelier-annonce').text())
      .toBe('Bloc déplacé : 2 sur 2, colonne 1 sur 1, rangée 1 sur 1')
    // Le nom de la poignée et l'annonce partagent le même cadre.
    expect(blocs(wrapper)[0]!.find('button[aria-label^="Déplacer le bloc"]').attributes('aria-label'))
      .toContain('Bloc 1 sur 2, colonne 1 sur 1, rangée 1 sur 1')
  })

  it('déplace une Rangée avec Monter/Descendre et par glisser-déposer', async () => {
    const { wrapper } = await monter()
    await ajouterTexte(wrapper, 'Première')
    await ajouterRangee(wrapper)
    await ajouterTexte(wrapper, 'Seconde')

    const [premierId, secondId] = rangees(wrapper).map((rangee) => rangee.attributes('data-rangee'))
    await rangees(wrapper)[1]!.find('button[aria-label^="Monter la rangée"]').trigger('click')
    await nextTick()
    await nextTick()

    expect(rangees(wrapper).map((rangee) => rangee.attributes('data-rangee')))
      .toEqual([secondId, premierId])
    expect(wrapper.find('.atelier-annonce').text()).toBe('Rangée déplacée : 1 sur 2')

    // Le geste de glissement fait le même déplacement.
    await rangees(wrapper)[0]!.find('button[aria-label^="Déplacer la rangée"]').trigger('dragstart')
    await rangees(wrapper)[1]!.trigger('drop')
    await nextTick()
    expect(rangees(wrapper).map((rangee) => rangee.attributes('data-rangee')))
      .toEqual([premierId, secondId])
  })

  it('crée une colonne en déposant un Bloc à côté, sans perdre son texte', async () => {
    const { wrapper } = await monter()
    await ajouterTexte(wrapper, 'Gauche')
    await ajouterTexte(wrapper, 'Déplacé')

    await blocs(wrapper)[1]!.find('button[aria-label^="Déplacer le bloc"]').trigger('dragstart')
    await rangees(wrapper)[0]!.findAll('.atelier-colonne__bord--droite')[0]!.trigger('drop')
    await nextTick()
    await nextTick()

    const colonnes = rangees(wrapper)[0]!.findAll('.atelier-colonne')
    expect(colonnes).toHaveLength(2)
    expect(colonnes[0]!.text()).toContain('Gauche')
    expect(colonnes[1]!.text()).toContain('Déplacé')
    expect(wrapper.find('.atelier-annonce').text())
      .toBe('Bloc déplacé : 1 sur 1, colonne 2 sur 2, rangée 1 sur 1')
  })

  it('offre le Format Web, et A4 et Diapositives marqués comme à venir', async () => {
    const { wrapper } = await monter()
    const format = wrapper.find('.atelier-format')

    expect(format.attributes('aria-label')).toBe(FORMAT_LABEL)
    const choix = format.findAll('button')
    expect(choix.map((bouton) => bouton.attributes('data-format')))
      .toEqual(['web', 'a4', 'diapositives'])
    expect(choix[0]!.attributes('aria-pressed')).toBe('true')
    expect(choix[0]!.attributes('disabled')).toBeUndefined()
    expect(choix[1]!.attributes('disabled')).toBeDefined()
    expect(choix[2]!.attributes('disabled')).toBeDefined()
    expect(choix[2]!.text()).toContain('Diapositives')
    expect(choix[2]!.text()).toContain(FORMAT_BIENTOT_LABEL)
  })

  it('marque le point d’insertion réel et dépose après le Bloc visé en descendant', async () => {
    const { wrapper } = await monter()
    await ajouterTexte(wrapper, 'A')
    await ajouterTexte(wrapper, 'B')
    await ajouterTexte(wrapper, 'C')

    const zones = page(wrapper).findAll('.atelier-bloc-zone')
    await zones[0]!.find('button[aria-label^="Déplacer le bloc"]').trigger('dragstart')
    await nextTick()
    expect(page(wrapper).find('.atelier-rangees').classes()).toContain('atelier-rangees--glisse')
    await zones[2]!.trigger('dragover')
    await nextTick()
    expect(zones[2]!.classes()).toContain('atelier-bloc-zone--depot-apres')

    await zones[2]!.trigger('drop')
    await nextTick()
    expect(blocs(wrapper).map((bloc) => bloc.text())).toEqual(['B', 'C', 'A'])
  })

  it('déplace un Bloc vers la colonne suivante au clavier', async () => {
    const { wrapper } = await monter()
    await ajouterTexte(wrapper, 'A')
    await rangees(wrapper)[0]!.find('button[aria-label="Ajouter une colonne"]').trigger('click')
    await nextTick()
    await ajouterTexte(wrapper, 'B')

    const poignee = blocs(wrapper)[0]!.find('button[aria-label^="Déplacer le bloc"]')
    expect(poignee.attributes('aria-label')).toContain('colonne 1 sur 2')
    await poignee.trigger('keydown', { key: 'ArrowRight' })
    await nextTick()
    await nextTick()

    expect(blocs(wrapper).map((bloc) => bloc.text())).toEqual(['B', 'A'])
    expect(wrapper.find('.atelier-annonce').text()).toContain('colonne 1 sur 1')
  })

  it('déplace un Bloc vers la Rangée suivante au clavier (Alt+flèche)', async () => {
    const { wrapper } = await monter()
    await ajouterTexte(wrapper, 'A')
    await ajouterRangee(wrapper)
    await ajouterTexte(wrapper, 'B')

    await blocs(wrapper)[0]!.find('button[aria-label^="Déplacer le bloc"]')
      .trigger('keydown', { key: 'ArrowDown', altKey: true })
    await nextTick()
    await nextTick()

    expect(rangees(wrapper)).toHaveLength(1)
    expect(blocs(wrapper).map((bloc) => bloc.text())).toEqual(['B', 'A'])
    expect(wrapper.find('.atelier-annonce').text()).toContain('rangée 1 sur 1')
  })

  it('crée une colonne à côté au clavier, par la même opération que le dépôt', async () => {
    const { wrapper } = await monter()
    await ajouterTexte(wrapper, 'A')
    await ajouterTexte(wrapper, 'B')

    await blocs(wrapper)[1]!.find('button[aria-label="Placer le bloc dans une colonne à côté"]').trigger('click')
    await nextTick()
    await nextTick()

    const colonnes = rangees(wrapper)[0]!.findAll('.atelier-colonne')
    expect(colonnes).toHaveLength(2)
    expect(colonnes[1]!.text()).toContain('B')
    expect(wrapper.find('.atelier-annonce').text()).toContain('colonne 2 sur 2')
  })

  it('annonce la limite de trois colonnes sans garde dans la vue', async () => {
    const { wrapper } = await monter()
    await ajouterTexte(wrapper, 'A')
    await rangees(wrapper)[0]!.find('button[aria-label="Ajouter une colonne"]').trigger('click')
    await nextTick()
    await ajouterTexte(wrapper, 'B')
    await rangees(wrapper)[0]!.find('button[aria-label="Ajouter une colonne"]').trigger('click')
    await nextTick()
    await ajouterTexte(wrapper, 'C')

    await blocs(wrapper)[1]!.find('button[aria-label="Placer le bloc dans une colonne à côté"]').trigger('click')
    await nextTick()
    await nextTick()

    expect(rangees(wrapper)[0]!.findAll('.atelier-colonne')).toHaveLength(3)
    expect(wrapper.find('.atelier-annonce').text()).toBe('Une rangée porte trois colonnes au plus.')
    const source = readFileSync(resolve(process.cwd(), 'src', 'views', 'AtelierView.vue'), 'utf8')
    expect(source).not.toContain('colonnes.length >= 3')
    expect(source).not.toContain('depuis < vers')
    expect(source).not.toContain('emplacementBloc')
  })

  it('replie les commandes de Rangée derrière ⋯ et les ouvre', async () => {
    const { wrapper } = await monter()
    await ajouterRangee(wrapper)

    const menu = rangees(wrapper)[0]!.find('.atelier-rangee__menu')
    const bouton = menu.find('.atelier-rangee__menu-bouton')
    expect(bouton.attributes('aria-expanded')).toBe('false')
    expect(bouton.attributes('title')).toBeTruthy()

    await bouton.trigger('click')
    expect(menu.classes()).toContain('atelier-rangee__menu--ouvert')
    expect(bouton.attributes('aria-expanded')).toBe('true')
  })

  it('ne révèle pas les commandes de Rangée au survol d’un Bloc', async () => {
    const { wrapper } = await monter()
    await ajouterTexte(wrapper, 'Un texte')

    const row = rangees(wrapper)[0]!
    const menu = row.find('.atelier-rangee__menu')
    const commandes = row.find('.atelier-rangee__commandes')
    expect(commandes.classes()).not.toContain('atelier-rangee__commandes--ouvert')

    // La poignée de Rangée vit dans la gouttière, pas dans le panneau.
    expect(menu.find('button[aria-label^="Déplacer la rangée"]').exists()).toBe(true)
    expect(commandes.find('button[aria-label^="Déplacer la rangée"]').exists()).toBe(false)

    await blocs(wrapper)[0]!.trigger('mouseenter')
    expect(commandes.classes()).not.toContain('atelier-rangee__commandes--ouvert')

    await menu.trigger('mouseenter')
    expect(commandes.classes()).toContain('atelier-rangee__commandes--ouvert')
    await menu.trigger('mouseleave')
    expect(commandes.classes()).not.toContain('atelier-rangee__commandes--ouvert')
  })


  it('dépose une Rangée sur un bord de colonne sans l’avaler', async () => {
    const { wrapper } = await monter()
    await ajouterTexte(wrapper, 'A')
    await ajouterRangee(wrapper)
    await ajouterTexte(wrapper, 'B')

    const [premierId, secondId] = rangees(wrapper).map((rangee) => rangee.attributes('data-rangee'))
    await rangees(wrapper)[1]!.find('button[aria-label^="Déplacer la rangée"]').trigger('dragstart')
    await rangees(wrapper)[0]!.find('.atelier-colonne__bord--droite').trigger('drop')
    await nextTick()
    await nextTick()

    expect(rangees(wrapper).map((rangee) => rangee.attributes('data-rangee')))
      .toEqual([secondId, premierId])
  })

  it('donne à chaque bouton-icône un title identique à son nom accessible', async () => {
    const { wrapper } = await monter()
    await ajouterTexte(wrapper, 'A')
    await rangees(wrapper)[0]!.find('button[aria-label="Ajouter une colonne"]').trigger('click')
    await nextTick()

    for (const bouton of page(wrapper).findAll('button.atelier-icone')) {
      const label = bouton.attributes('aria-label')
      expect(bouton.attributes('title'), label).toBe(label)
    }
  })


  it('garde une seule source pour les poignées, les bornes et les limites', () => {
    const view = readFileSync(resolve(process.cwd(), 'src', 'views', 'AtelierView.vue'), 'utf8')
    const layout = readFileSync(resolve(process.cwd(), 'src', 'cahier', 'layout.ts'), 'utf8')
    const handle = readFileSync(resolve(process.cwd(), 'src', 'atelier', 'BlockHandle.vue'), 'utf8')
    const icon = readFileSync(resolve(process.cwd(), 'src', 'atelier', 'IconButton.vue'), 'utf8')
    const cahier = readFileSync(resolve(process.cwd(), 'src', 'cahier', 'cahier.ts'), 'utf8')

    // Les libellés de déplacement et les bornes viennent du modèle/contenu.
    expect(view).not.toContain('MONTER_RANGEE_LABEL')
    expect(view).toContain('bornesEncadre')
    expect(view).toContain('rangeeInitiale')
    expect(view).not.toContain('poigneeRangeeLabel')
    expect(view).not.toContain('poigneeBlocLabel')
    expect(layout).toContain('export function localiserBloc')
    expect(layout).toContain('export function remplacerRangee')
    expect(layout).toContain('export function bornesEncadre')
    expect(layout).toContain('export interface EmplacementBloc')
    // La poignée partage le bouton-icône ; le v1 ne lit plus une forme
    // qu'il n'a jamais écrite.
    expect(handle).toContain('atelier-icone')
    expect(handle).not.toMatch(/width:\s*var\(--atelier-icone-largeur\)/u)
    expect(icon).not.toContain('<style')
    expect(cahier).not.toContain('rawRangee.blocs')
  })

  it('tient la mise en page : colonnes empilées au téléphone, actions au survol ou au focus', () => {
    const source = readFileSync(resolve(process.cwd(), 'src', 'atelier', 'atelierPage.css'), 'utf8')
    const shell = readFileSync(resolve(process.cwd(), 'src', 'styles', 'cahierShell.css'), 'utf8')
    const shellMobile = shell.slice(shell.indexOf('@media (max-width: 760px) {'))
    const mobile = source.slice(source.indexOf('@media (max-width: 760px) {'))

    // Le repli des Rangées appartient à la coquille partagée, pas à l'Atelier.
    expect(shellMobile).toMatch(/\.cahier \.atelier-rangee__colonnes\s*\{\s*grid-template-columns:\s*1fr;?\s*\}/su)
    expect(shellMobile).toMatch(/\.cahier \.atelier-rangee__colonnes--centre\s*\{\s*align-items:\s*start;?\s*\}/su)
    expect(source).not.toMatch(/\.atelier-rangee__colonnes\s*\{[^}]*grid-template-columns:\s*1fr/su)
    // Les actions d'un Bloc restent cachées hors survol/focus, dans la colonne
    // (jamais la marge), compactes au toucher, avec un anneau de focus.
    expect(source).toMatch(/\.atelier-bloc__actions\s*\{[^}]*right:\s*0[^}]*opacity:\s*0/su)
    expect(source).not.toContain('right: -52px')
    expect(source).toMatch(/\.atelier-bloc:hover > \.atelier-bloc__actions,[\s\S]*?\.atelier-bloc:focus-within > \.atelier-bloc__actions[^{]*\{[^}]*opacity:\s*1/su)
    // Au toucher, pas de bande : icônes discrètes, 44 px, sous le Bloc.
    expect(source).toMatch(/@media \(max-width: 760px\), \(hover: none\)[\s\S]*?\.atelier-bloc__actions\s*\{[^}]*background:\s*none/su)
    expect(source).toMatch(/@media \(max-width: 760px\), \(hover: none\)[\s\S]*?\.atelier-bloc__actions \.atelier-icone\s*\{[^}]*width:\s*44px[^}]*height:\s*44px[^}]*color:\s*var\(--muted\)/su)
    expect(source).toMatch(/\.atelier-touch-only\s*\{\s*display:\s*none/su)
    expect(source).toMatch(/@media \(max-width: 760px\), \(hover: none\)[\s\S]*?\.atelier-touch-only\s*\{\s*display:\s*inline-grid/su)
    // Les commandes de Rangée s'ouvrent depuis leur gouttière seulement.
    expect(source).toMatch(/\.atelier-rangee__menu:hover \.atelier-rangee__commandes,[\s\S]*?\.atelier-rangee__menu:focus-within \.atelier-rangee__commandes[^{]*\{[^}]*opacity:\s*1/su)
    expect(source).not.toMatch(/\.atelier-rangee:hover \.atelier-rangee__commandes/su)
    expect(source).toMatch(/@media \(max-width: 760px\), \(hover: none\)[\s\S]*?\.atelier-rangee__commandes\s*\{[^}]*display:\s*none/su)
    expect(source).toMatch(/\.atelier-rangee__menu--ouvert \.atelier-rangee__commandes\s*\{\s*display:\s*flex/su)
    expect(source).toMatch(/\.atelier-format__choix:focus-visible\s*\{[^}]*outline:\s*2px solid/su)
    // L'Encadré n'est qu'un cadre : pas de titre ni de contenu dans le modèle,
    // et le pas intérieur est symétrique en haut et en bas.
    expect(source).toMatch(/\.atelier-rangee--encadree\s*\{[^}]*border-inline:\s*1px solid/su)
    expect(source).toMatch(/\.atelier-rangee--encadre-debut\s*\{[^}]*border-top:\s*1px solid/su)
    expect(source).toMatch(/\.atelier-rangee\.atelier-rangee--encadre-debut\s*\{[^}]*padding-top:\s*var\(--space-4\)/su)
    expect(source).toMatch(/\.atelier-rangee--encadre-fin\s*\{[^}]*border-bottom:\s*1px solid/su)
    expect(source).toMatch(/\.atelier-rangee\.atelier-rangee--encadre-fin\s*\{[^}]*padding-bottom:\s*var\(--space-4\)/su)
    expect(source).toMatch(/\.atelier-rangee--encadre-fin \.atelier-bloc:last-child \.cahier-prose > :last-child\s*\{\s*margin-bottom:\s*0/su)
    expect(source).toMatch(/\.atelier-rangee--encadre-debut \.atelier-bloc:first-child \.cahier-prose\.atelier-md\s*\{\s*margin-top:\s*0/su)
    // Le Format est un seul contrôle segmenté, aligné, jamais collé au bord.
    expect(source).toMatch(/\.atelier-format__choix\s*\{[^}]*border:\s*1px solid/su)
    expect(source).toMatch(/\.atelier-format__choix\s*\{[^}]*height:\s*32px/su)
    expect(source).toMatch(/\.atelier-format__choix--actif\s*\{[^}]*background:\s*var\(--editorial-paper\)[^}]*color:\s*var\(--ink\)/su)
    expect(source).not.toMatch(/\.atelier-format__choix--actif\s*\{[^}]*border-color/su)
    expect(source).toMatch(/\.atelier-format__texte\s*\{\s*display:\s*inline-block/su)
    expect(source).toMatch(/\.atelier-format__bientot\s*\{[^}]*font-style:\s*normal/su)
    expect(source).toMatch(/\.atelier-format\s*\{[^}]*width:\s*max-content/su)
    expect(source).toMatch(/\.atelier-format\s*\{[^}]*max-width:\s*100%/su)
    expect(mobile).toMatch(/\.atelier-format\s*\{[^}]*margin-bottom/su)
  })
})

describe('atelier — structure visuelle du Cahier', () => {
  const css = () => readFileSync(resolve(process.cwd(), 'src', 'atelier', 'atelierPage.css'), 'utf8')
  const vue = () => readFileSync(resolve(process.cwd(), 'src', 'views', 'AtelierView.vue'), 'utf8')
  const sommaireCss = () => readFileSync(resolve(process.cwd(), 'src', 'atelier', 'SommairePages.vue'), 'utf8')

  it('rend une seule Page et aucune ligne courante', () => {
    const source = vue()
    expect(source).not.toContain('atelier-running-head')
    expect(source).toContain('v-if="!sourcesAffichees"')
    expect(source).toContain('pageCourante')
    expect(source).not.toMatch(/v-for="\(page, index\) in pages"/u)
  })

  it('prend l’en-tête des pages de Territoire, jamais une copie', () => {
    const source = vue()
    expect(source).toContain("import EnTeteEditorial from '@/components/EnTeteEditorial.vue'")
    expect(source).toContain('<EnTeteEditorial :fil="filAriane">')
    expect(source).not.toContain('class="fil-ariane"')
    expect(source).not.toContain('class="fiche-en-tete-surface"')
    expect(source).toContain(':fil="filAriane"')
  })

  it('donne à la bande du Cahier un rôle éditorial, pas un thème nommé', () => {
    // The band is painted on app-main (watermark stacking context) via the
    // editorial role; atelier-corps/::after stay transparent so the layout-level
    // watermark can render above the band but below content.
    expect(css()).toMatch(/\.atelier-corps\s*\{[^}]*background:\s*transparent/su)
    expect(css()).toMatch(/\.atelier::after\s*\{[^}]*background:\s*transparent/su)
    expect(css()).not.toContain('var(--theme-mobilite-wash)')
    const roles = readFileSync(resolve(process.cwd(), 'src', 'styles', 'editorialPageRoles.ts'), 'utf8')
    expect(roles).toMatch(/['"]--cahier-band['"]\s*:\s*['"]var\(--theme-mobilite-wash\)['"]/u)
    expect(css()).toMatch(/\.atelier\s*\{[^}]*display:\s*flex;[^}]*flex:\s*1/su)
    // The shared footer margin is covered by the same band (now on app-main).
    expect(css()).toMatch(/\.atelier::after\s*\{[^}]*top:\s*100%;[^}]*height:\s*var\(--space-16\)/su)
  })

  it('garde le rôle `cahier` sur la racine de l’Atelier', () => {
    expect(vue()).toContain('class="atelier editorial-page cahier presentation-editorial cahier--sans-grille"')
  })

  it('donne à la Page le pas supérieur de la coquille partagée', () => {
    const shell = readFileSync(resolve(process.cwd(), 'src', 'styles', 'cahierShell.css'), 'utf8')
    expect(shell).toMatch(/@media \(min-width: 761px\)\s*\{\s*\.atelier-page > \.page-heading\s*\{\s*padding-top:\s*var\(--space-12\)/su)
    expect(css()).not.toMatch(/\.atelier-page > \.page-heading\s*\{[^}]*padding:\s*var\(--space-3\)/su)
  })

  it('met le gestionnaire des Pages dans le sommaire, dans les deux présentations', () => {
    const source = vue()
    expect((source.match(/@ajouter="ajouterPage"/gu) ?? [])).toHaveLength(2)
    expect(source).not.toContain('atelier-ajouter-page')
    expect(source).toContain('<SommairePages')
  })

  it('présente « Ajouter une page » sur le papier du Cahier, profond au survol et au focus', () => {
    const source = sommaireCss()
    expect(source).toMatch(/\.atelier-sommaire-ajouter\s*\{[^}]*background:\s*var\(--editorial-paper\);[^}]*color:\s*var\(--ink\)/su)
    expect(source).not.toMatch(/\.atelier-sommaire-ajouter\s*\{[^}]*background:\s*var\(--editorial-paper-deep\)/su)
    expect(source).not.toMatch(/\.atelier-sommaire-ajouter\s*\{[^}]*background:\s*var\(--paper\)/su)
    expect(source).toMatch(/\.atelier-sommaire-ajouter:hover,\s*\.atelier-sommaire-ajouter:focus-visible\s*\{\s*background:\s*var\(--editorial-paper-deep\)/su)
    expect(source).toMatch(/\.atelier-sommaire-ajouter\s*\{[^}]*width:\s*100%/su)
  })

  it('remet à zéro le numéro natif de la liste dans le repli téléphone', () => {
    const source = sommaireCss()
    const mobile = source.slice(source.indexOf('@media (max-width: 760px)'))
    expect(mobile).toMatch(/\.atelier-sommaire ol\s*\{[^}]*list-style:\s*none/su)
    expect(mobile).toMatch(/\.atelier-sommaire__commandes\s*\{[^}]*margin-right:\s*var\(--space-4\)/su)
  })

  it('partage un seul sommaire téléphone léger : ni bande, ni filet, aux marges des Pages', () => {
    const shell = readFileSync(resolve(process.cwd(), 'src', 'styles', 'cahierShell.css'), 'utf8')
    const atelier = vue()
    const production = readFileSync(
      resolve(process.cwd(), 'src', 'fiche', 'prototype', 'VarianteCahierLibre.vue'), 'utf8')
    // One shared primitive wraps <details> + the Sommaire list everywhere.
    const telephone = readFileSync(resolve(process.cwd(), 'src', 'atelier', 'SommaireTelephone.vue'), 'utf8')
    expect(telephone).toMatch(/<details class="mobile-index">/u)
    expect(telephone).toContain('<SommairePages')
    expect(telephone).toContain('label')
    expect(atelier).toContain('<SommaireTelephone')
    expect(production).toContain('<SommaireTelephone')
    // No second phone Sommaire variant, and no paper band/filter.
    expect(atelier).not.toContain('mobile-index--quiet')
    expect(production).not.toContain('mobile-index--quiet')
    expect(shell).not.toContain('mobile-index--quiet')
    const mobile = shell.slice(shell.indexOf('@media (max-width: 760px)'))
    expect(mobile).toMatch(/\.mobile-index\s*\{[^}]*padding:\s*0 var\(--space-4\)/su)
    expect(mobile).toMatch(/\.mobile-index\s*\{[^}]*border-bottom:\s*0/su)
    expect(mobile).toMatch(/\.mobile-index\s*\{[^}]*background:\s*transparent/su)
    expect(mobile).toMatch(/\.mobile-index nav\s*\{[^}]*padding:\s*0 0 18px/su)
  })

  it('ne garde aucun ordre de sommaire propre à l’Atelier', () => {
    const source = css()
    expect(source).not.toMatch(/\.atelier \.mobile-index\s*\{[^}]*order/su)
    expect(source).not.toMatch(/\.atelier \.cahier-pages\s*\{[^}]*order/su)
    expect(source).toMatch(/\.atelier \.cahier-main\s*\{\s*display:\s*contents/su)
  })

  it('marque la Page courante sur le sommaire de bureau et le repli téléphone', () => {
    const shell = readFileSync(resolve(process.cwd(), 'src', 'styles', 'cahierShell.css'), 'utf8')
    expect(shell).toMatch(/\.cahier-spine a\[aria-current='page'\][^{]*\{[^}]*color:\s*var\(--ink\)/su)
    expect(shell).toMatch(/\.cahier-spine a\[aria-current='page'\] \.spine-number\s*\{[^}]*color:\s*var\(--red\)/su)
    expect(shell).toMatch(/\.mobile-index a\[aria-current='page'\]\s*\{[^}]*color:\s*var\(--ink\)/su)
    expect(shell).toMatch(/\.mobile-index a\[aria-current='page'\] \.spine-number\s*\{[^}]*color:\s*var\(--red\)/su)
  })

  it('garde les libellés stables dans la couche contenu, jamais dans la vue', () => {
    const source = vue()
    const template = source.slice(source.indexOf('<template>'))
    for (const literal of [
      'Navigation entre les pages', 'Ajouter un texte', 'Ajouter une figure',
      'Aucun cahier sur cet appareil', 'Les sources apparaîtront ici',
      'Accueil', 'Fil d’ariane', 'Thèmes de la fiche',
    ]) {
      expect(template).not.toContain(literal)
    }
    expect(source).toContain('AJOUTER_TEXTE_LABEL')
    expect(source).toContain('AJOUTER_FIGURE_LABEL')
    expect(source).toContain('MES_CAHIERS_VIDE_TEXT')
    expect(source).toContain('SOURCES_VIDE_TEXT')
    expect(source).toContain('supprimerCahierLabel(entree.title)')
    expect(source).toContain('CAHIER_SOURCES_ENTRY_ID')
    expect(source).toContain('ACCUEIL_LABEL')
  })

  it('termine la Page par une pagination nommée, sans chevaucher les actions', () => {
    // Une seule composition pour la Page et les Sources ; la composante possède ses styles.
    const pagination = readFileSync(resolve(process.cwd(), 'src', 'atelier', 'PaginationPages.vue'), 'utf8')
    expect(pagination).toMatch(/\.cahier-pagination\s*\{[^}]*grid-template-columns:\s*minmax\(0,\s*1fr\)\s+minmax\(0,\s*1fr\)/su)
    expect(pagination).toMatch(/\.cahier-pagination__lien--suivante\s*\{\s*text-align:\s*right/su)
    expect(pagination.match(/<nav/gu)).toHaveLength(1)
    expect(pagination).toContain('NAVIGATION_PAGES_LABEL')
    expect(pagination).toContain('pagePrecedenteLabel(precedente.label)')
    expect(pagination).toContain('pageSuivanteLabel(suivante.label)')
    // Seuls la destination et son sens se lisent ; le nom accessible dit le sens (#1311).
    expect(pagination).not.toContain('cahier-pagination__libelle')
    expect(pagination).not.toContain('PAGE_PRECEDENTE_LABEL')
    expect(pagination).not.toContain('PAGE_SUIVANTE_LABEL')
    expect(vue()).toContain('<PaginationPages')
    expect(vue()).not.toContain('class="cahier-pagination"')
  })

  it('n’impose plus de grande hauteur fixe et rend l’état vide en texte discret', () => {
    const source = css()
    const pageRule = [...source.matchAll(/\.atelier-page\s*\{([^}]*)\}/gu)].map((regle) => regle[1] ?? '')
    expect(pageRule.some((regle) => /min-height:\s*0/u.test(regle))).toBe(true)
    expect(source).not.toMatch(/min-height:\s*min\(/u)
    expect(source).toMatch(/\.atelier-page__vide\s*\{[^}]*color:\s*var\(--muted\)/su)
  })

  it('rend les actions de Bloc visibles, sans bande et à 44 px, au toucher', () => {
    const source = css()
    const toucher = source.slice(source.indexOf('@media (max-width: 760px), (hover: none)'))
    expect(toucher).toContain('.atelier-bloc__actions')
    expect(toucher).toMatch(/\.atelier-bloc__actions\s*\{[^}]*position:\s*static/su)
    expect(toucher).toMatch(/\.atelier-bloc__actions\s*\{[^}]*background:\s*none/su)
    expect(toucher).toMatch(/\.atelier-bloc__actions\s*\{[^}]*opacity:\s*1/su)
    expect(toucher).toMatch(/\.atelier-bloc__actions \.atelier-icone\s*\{[^}]*width:\s*44px[^}]*height:\s*44px/su)
  })

  it('met les boutons d’ajout au papier normal, profond au survol/focus, et centre leur rangée', () => {
    const source = css()
    expect(source).toMatch(/\.atelier-ajouter\s*\{[^}]*background:\s*var\(--editorial-paper\);[^}]*color:\s*var\(--ink\)/su)
    expect(source).not.toMatch(/\.atelier-ajouter\s*\{[^}]*background:\s*var\(--editorial-paper-deep\)/su)
    expect(source).toMatch(/\.atelier-ajouter:hover,\s*\.atelier-ajouter:focus-visible\s*\{\s*background:\s*var\(--editorial-paper-deep\)/su)
    expect(source).toMatch(/\.atelier-ajouter:disabled\s*\{[^}]*opacity:\s*0\.45/su)
    expect(source).toMatch(/\.atelier-page__ajouts\s*\{[^}]*justify-content:\s*center/su)
    expect(source).toMatch(/\.atelier-page__vide\s*\{[^}]*text-align:\s*center/su)
  })

  it('partage le libellé du sommaire avec le Cahier de production', () => {
    const source = vue()
    const production = readFileSync(
      resolve(process.cwd(), 'src', 'fiche', 'prototype', 'VarianteCahierLibre.vue'), 'utf8')
    for (const fichier of [source, production]) {
      expect(fichier).toContain("from '@/cahier/content'")
      expect(fichier).toContain('SOMMAIRE_LABEL')
      expect(fichier).not.toContain('Sommaire du cahier')
    }
  })

  it('tire la présence des figures et l’état vide d’un seul drapeau de contenu', () => {
    const source = vue()
    expect(source).toContain('v-if="CAHIER_FIGURES_ENABLED"')
    expect(source).toContain('{{ EMPTY_PAGE_TEXT }}')
    expect(source).not.toContain('Cette page est vide')
  })

  it('réduit la taille d’un cran sans toucher au rôle de titre de production et le laisse se replier', () => {
    const source = css()
    expect(source).toMatch(/\.atelier-page-titre\s*\{[^}]*overflow-wrap:\s*anywhere/su)
    expect(source).not.toMatch(/\.atelier-page-titre\s*\{[^}]*font:\s*var\(--text-h1\)/su)
    expect(source).toMatch(/@media \(min-width: 761px\)\s*\{\s*\.atelier-page-titre\s*\{\s*font-size:\s*var\(--text-h1-size\)/su)
    expect(source).toMatch(/\.atelier-page-titre \.atelier-editable__input\s*\{[^}]*min-width:\s*0/su)
  })

  it('tient l’en-tête de Page sous le header du site, avec un fond papier', () => {
    const shell = readFileSync(resolve(process.cwd(), 'src', 'styles', 'cahierShell.css'), 'utf8')
    expect(shell).toMatch(/\.atelier-page > \.page-heading\s*\{[^}]*position:\s*sticky;[^}]*top:\s*var\(--cahier-sticky-top,\s*60px\);[^}]*z-index:\s*var\(--z-page-header,\s*99\);[^}]*background-color:\s*var\(--paper\)/su)
  })

  it('partage un seul flux de confirmation pour les Pages et les Cahiers', () => {
    const source = vue()
    // Le constructeur de figure a son propre dialogue, jamais une seconde
    // confirmation de suppression.
    expect((source.match(/atelier-dialog-suppression/gu) ?? [])).toHaveLength(1)
    expect((source.match(/function confirmerSuppression/gu) ?? [])).toHaveLength(1)
    expect(source).toContain('demanderSuppressionPage')
    expect(source).toContain('demanderSuppressionCahier')
  })

  it('partage la coquille Web avec le Cahier de production', () => {
    const source = vue()
    const production = readFileSync(
      resolve(process.cwd(), 'src', 'fiche', 'prototype', 'VarianteCahierLibre.vue'), 'utf8')
    expect(source).toContain("import '@/styles/cahierShell.css'")
    expect(production).toContain("import '@/styles/cahierShell.css'")
  })

  it('ne garde aucun index de Page dans l’en-tête de l’Atelier', () => {
    const source = css()
    expect(source).not.toContain('page-heading-index')
    const view = vue()
    expect(view).not.toContain('page-heading-index')
    expect(view).not.toContain('page-heading-sr-only')
  })

  it('garde l’action de Page sur la ligne du titre au téléphone', () => {
    const source = css()
    const mobile = source.slice(source.indexOf('@media (max-width: 760px) {'))
    // Pas de seconde rangée réservée aux actions, et la grille à trois colonnes
    // de production reste la seule définition.
    expect(mobile).not.toMatch(/\.atelier-page__actions\s*\{[^}]*grid-column/su)
    expect(mobile).not.toMatch(/\.atelier-page:not\(\.atelier-sources\) > \.page-heading\s*\{[^}]*grid-template-columns/su)
    expect(source).toMatch(/\.atelier-page:not\(\.atelier-sources\) > \.page-heading\s*\{[^}]*grid-template-columns:\s*minmax\(0,\s*1fr\) auto/su)
  })

  it('donne à chaque en-tête de Page le même filet rouge, sans bord gris de feuille', () => {
    const source = css()
    expect(source).toMatch(/\.atelier-page\s*\{[^}]*border-top-color:\s*transparent/su)
    expect(source).toMatch(/\.atelier-page > \.page-heading\s*\{[^}]*border-bottom:\s*1px solid var\(--red-soft\)/su)

    // Une Page + la page Sources : les deux portent le filet de production.
    expect(vue().match(/class="page-heading editorial-rule"/gu)).toHaveLength(2)
  })
})

describe('atelier — ordre de chargement', () => {
  it('ne tire le code ni de la fiche ni d’une surface de valeurs dérivées', () => {
    const source = readFileSync(resolve(process.cwd(), 'src', 'views', 'AtelierView.vue'), 'utf8')
    expect(source).not.toMatch(/from\s+['"]@\/(indicateurs|carte)\b/)
    // Seuls le dialogue partagé, sans fait, et l'en-tête partagé sont autorisés.
    const ficheImports = [...source.matchAll(/from\s+['"]@\/fiche\/([^'"]+)['"]/gu)].map((m) => m[1])
    expect(ficheImports).toEqual(['prototype/CahierDialog.vue'])
  })
})
