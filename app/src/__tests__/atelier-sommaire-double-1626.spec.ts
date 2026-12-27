/**
 * #1626 — sur téléphone, l'Atelier affichait le Sommaire deux fois :
 * le repli `.mobile-index` ET le spine de bureau `.cahier-spine`.
 *
 * Cause : les deux compositions sont toujours montées (le pattern partagé
 * avec le Cahier de production) et les feuilles partagées les départagent
 * par largeur — `cahierShell.css` masque le spine et montre le repli sous
 * 760 px, `atelierPage.css` aligne la rangée Format au départ sous ce
 * palier. Mais le style scopé d'`AtelierView` déclarait en base
 * `.atelier-spine { display: flex }`, `.atelier-format { align-items:
 * center }` et `.atelier-mode-switch { margin-left: auto }` : un sélecteur
 * scopé (classe + attribut `data-v-*`) bat ces règles globales, palier
 * téléphone compris, et les rendait inopérantes dans l'Atelier seul.
 *
 * Correctif sans seconde source de vérité : ces trois déclarations
 * scopées sont confinées au palier bureau (`min-width: 761px`, complément
 * exact du palier téléphone partagé) ou supprimées quand la feuille
 * partagée donne déjà le résultat de bureau (l'alignement centré de la
 * rangée Format). La mise en page téléphone ne se définit que dans les
 * feuilles partagées ; `AtelierView` n'ajoute rien pour le téléphone.
 *
 * L'environnement de test ne calcule pas les media queries : ce test
 * monte l'Atelier (une seule copie de chaque composition) et vérifie
 * l'invariant qui protége le palier partagé — aucune des trois
 * déclarations scopées hors d'un bloc bureau uniquement.
 */
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { flushPromises, mount } from '@vue/test-utils'
import { createMemoryHistory, createRouter } from 'vue-router'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { FORMAT_LABEL, SOMMAIRE_LABEL } from '@/cahier/content'
import { routes } from '@/router'
import AtelierView from '@/views/AtelierView.vue'

class ResizeObserverMock { observe() {} unobserve() {} disconnect() {} }

const shellCss = readFileSync(join(process.cwd(), 'src/styles/cahierShell.css'), 'utf-8')
const atelierPageCss = readFileSync(join(process.cwd(), 'src/atelier/atelierPage.css'), 'utf-8')
const atelierViewSource = readFileSync(join(process.cwd(), 'src/views/AtelierView.vue'), 'utf-8')
const atelierScopedCss = atelierViewSource.match(/<style scoped>([\s\S]*?)<\/style>/)?.[1] ?? ''

function regleCss(css: string, selector: string): string | null {
  const match = css.match(new RegExp(`${selector}\\s*\\{([\\s\\S]*?)\\}`))
  return match?.[1] ?? null
}

function declaration(regle: string | null, property: string): string | null {
  if (!regle) return null
  const match = regle.match(new RegExp(`${property}\\s*:\\s*([^;]+);`))
  return match?.[1]?.trim() ?? null
}

interface SegmentMedia { requete: string; corps: string }

/** Sépare une feuille entre la base (hors tout `@media`) et ses blocs media. */
function decouperMedias(css: string): { base: string; medias: SegmentMedia[] } {
  const medias: SegmentMedia[] = []
  const spans: Array<[number, number]> = []
  for (const match of css.matchAll(/@media\b([^{]*)\{/g)) {
    const start = match.index ?? -1
    if (start < 0) continue
    const open = start + match[0].length - 1
    let depth = 0
    for (let index = open; index < css.length; index += 1) {
      if (css[index] === '{') depth += 1
      if (css[index] === '}' && --depth === 0) {
        medias.push({ requete: (match[1] ?? '').trim(), corps: css.slice(open + 1, index) })
        spans.push([start, index + 1])
        break
      }
    }
  }
  let base = ''
  let cursor = 0
  for (const [start, end] of spans) {
    base += css.slice(cursor, start)
    cursor = end
  }
  base += css.slice(cursor)
  return { base, medias }
}

/** Contenu joint des blocs `@media` dont la requête contient `requete`. */
function blocsMedia(css: string, requete: string): string {
  return decouperMedias(css).medias
    .filter((media) => media.requete.includes(requete))
    .map((media) => media.corps)
    .join('\n')
}

const PHONE = 'max-width: 760px'
const BUREAU = 'min-width: 761px'

beforeEach(() => { vi.stubGlobal('ResizeObserver', ResizeObserverMock); window.localStorage.clear() })
afterEach(() => { vi.unstubAllGlobals(); window.localStorage.clear() })

describe('atelier — le palier téléphone du Sommaire et du Format reste maître (#1626)', () => {
  it("monte une fois le repli téléphone et une fois le spine, tous deux étiquetés par SOMMAIRE_LABEL", async () => {
    const router = createRouter({ history: createMemoryHistory(), routes })
    await router.push('/atelier')
    await router.isReady()
    const wrapper = mount(AtelierView, { global: { plugins: [router] } })
    await flushPromises(); await wrapper.vm.$nextTick(); await flushPromises()

    const replis = wrapper.findAll('details.mobile-index')
    const spines = wrapper.findAll('aside.cahier-spine')
    expect(replis).toHaveLength(1)
    expect(spines).toHaveLength(1)
    expect(replis[0]!.find('summary').text()).toBe(SOMMAIRE_LABEL)
    expect(spines[0]!.find('.spine-title').text()).toBe(SOMMAIRE_LABEL)
    expect(wrapper.find('.atelier-format__label').text()).toBe(FORMAT_LABEL)
    wrapper.unmount()
  })

  it("le scopé de l'Atelier ne redéclare le spine, la rangée Format et le commutateur de mode qu'en bureau", () => {
    const { base, medias } = decouperMedias(atelierScopedCss)
    const cas = [
      // Valeur de bureau attendue dans un bloc `min-width: 761px` — sauf
      // l'alignement Format, supprimé du scopé : la feuille partagée le
      // donne déjà, centré sur bureau et au départ sous le palier.
      { selector: '\\.atelier-spine', property: 'display', bureau: 'flex' },
      { selector: '\\.atelier-format', property: 'align-items', bureau: null },
      { selector: '\\.atelier-mode-switch', property: 'margin-left', bureau: 'auto' },
    ] as const
    for (const { selector, property, bureau } of cas) {
      expect(declaration(regleCss(base, selector), property)).toBeNull()
      for (const media of medias) {
        if (media.requete.includes(BUREAU)) continue
        expect(declaration(regleCss(media.corps, selector), property)).toBeNull()
      }
      if (bureau !== null) {
        const corpBureau = medias
          .filter((media) => media.requete.includes(BUREAU))
          .map((media) => media.corps)
          .join('\n')
        expect(declaration(regleCss(corpBureau, selector), property)).toBe(bureau)
      }
    }
  })

  it("les feuilles partagées définissent le palier téléphone (et le centre de bureau de la rangée Format)", () => {
    const shellPhone = blocsMedia(shellCss, PHONE)
    expect(declaration(regleCss(shellPhone, '\\.cahier-spine'), 'display')).toBe('none')
    expect(declaration(regleCss(shellPhone, '\\.mobile-index'), 'display')).toBe('block')
    expect(declaration(regleCss(blocsMedia(atelierPageCss, PHONE), '\\.atelier-format'), 'align-items')).toBe('flex-start')
    expect(declaration(regleCss(atelierPageCss, '\\.atelier-format'), 'align-items')).toBe('center')
  })
})
