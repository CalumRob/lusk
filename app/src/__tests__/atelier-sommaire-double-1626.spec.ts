/**
 * #1626 — sur téléphone, l'Atelier affichait le Sommaire deux fois :
 * le repli `.mobile-index` ET le spine de bureau `.cahier-spine`.
 *
 * Cause : les deux compositions sont toujours montées (le pattern partagé
 * avec le Cahier de production) et la feuille partagée `cahierShell.css`
 * les départage par largeur — spine masqué, repli montré sous 760 px.
 * Mais le style scopé d'`AtelierView` déclare `.atelier-spine { display:
 * flex }` : la spécificité d'un sélecteur scopé (classe + attribut
 * `data-v-*`) bat la règle globale du palier téléphone, si bien que le
 * spine restait visible à côté du repli. Même mécanisme pour l'étiquette
 * « Format » : le scopé centrait la rangée et poussait le commutateur de
 * mode à droite, battant le palier téléphone de `atelierPage.css`.
 *
 * L'environnement de test ne calcule pas les media queries : ce test
 * monte l'Atelier (une seule copie de chaque composition) et calcule la
 * règle `display` gagnante à chaque largeur à partir des feuilles qui la
 * portent réellement — exactement une composition visible par largeur.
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

/** Contenu joint de tous les blocs `@media` dont la requête contient `requete`. */
function blocsMedia(css: string, requete: string): string {
  const blocks: string[] = []
  for (const match of css.matchAll(/@media\b([^{]*)\{/g)) {
    if (!(match[1] ?? '').includes(requete)) continue
    const open = (match.index ?? 0) + match[0].length - 1
    let depth = 0
    for (let index = open; index < css.length; index += 1) {
      if (css[index] === '{') depth += 1
      if (css[index] === '}' && --depth === 0) {
        blocks.push(css.slice(open + 1, index))
        break
      }
    }
  }
  return blocks.join('\n')
}

const PHONE = 'max-width: 760px'

/**
 * `display` gagnant pour un élément de l'Atelier à une largeur donnée :
 * un `[data-v-*]` scopé bat la feuille globale partagée à classe égale,
 * et dans la feuille scopée la règle la plus tardive (le palier
 * téléphone, quand il existe) l'emporte sur la règle de base. Sans règle
 * scopée portant un `display`, c'est la feuille partagée qui décide.
 * Le spine porte les deux classes `cahier-spine atelier-spine` : ses
 * sélecteurs scopés comme partagés sont donc essayés tour à tour.
 */
function displayDans(css: string, selectors: readonly string[]): string | null {
  for (const selector of selectors) {
    const display = declaration(regleCss(css, selector), 'display')
    if (display !== null) return display
  }
  return null
}

function displayGagnantBureau(selectors: readonly string[], shellSelectors: readonly string[]): string | null {
  return displayDans(atelierScopedCss, selectors) ?? displayDans(shellCss, shellSelectors)
}

function displayGagnantTelephone(selectors: readonly string[], shellSelectors: readonly string[]): string | null {
  return displayDans(blocsMedia(atelierScopedCss, PHONE), selectors)
    ?? displayDans(atelierScopedCss, selectors)
    ?? displayDans(blocsMedia(shellCss, PHONE), shellSelectors)
}

beforeEach(() => { vi.stubGlobal('ResizeObserver', ResizeObserverMock); window.localStorage.clear() })
afterEach(() => { vi.unstubAllGlobals(); window.localStorage.clear() })

describe('atelier — un seul Sommaire visible par largeur (#1626)', () => {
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
    wrapper.unmount()
  })

  it("au téléphone, le spine de bureau est masqué et seul le repli est visible", () => {
    const spine = displayGagnantTelephone(['\\.atelier-spine', '\\.cahier-spine'], ['\\.cahier-spine'])
    const repli = displayGagnantTelephone(['\\.mobile-index'], ['\\.mobile-index'])
    expect(spine).toBe('none')
    expect(repli).not.toBe('none')
    expect([spine, repli].filter((display) => display !== 'none')).toHaveLength(1)
  })

  it("sur bureau, le repli est masqué et seul le spine est visible (inchangé)", () => {
    const spine = displayGagnantBureau(['\\.atelier-spine', '\\.cahier-spine'], ['\\.cahier-spine'])
    const repli = displayGagnantBureau(['\\.mobile-index'], ['\\.mobile-index'])
    expect(repli).toBe('none')
    expect(spine).not.toBe('none')
    expect([spine, repli].filter((display) => display !== 'none')).toHaveLength(1)
  })

  it("au téléphone, l'étiquette Format et le commutateur de mode sont alignés au départ, comme le palier partagé le demande", () => {
    const phoneScoped = blocsMedia(atelierScopedCss, PHONE)
    const alignScopé = declaration(regleCss(phoneScoped, '\\.atelier-format'), 'align-items')
      ?? declaration(regleCss(atelierScopedCss, '\\.atelier-format'), 'align-items')
    const alignPartagé = declaration(regleCss(blocsMedia(atelierPageCss, PHONE), '\\.atelier-format'), 'align-items')
    // Le scopé gagnant alignait au centre (#1626) ; le palier partagé veut le départ.
    expect(alignScopé ?? alignPartagé).toBe('flex-start')

    const margeScopée = declaration(regleCss(phoneScoped, '\\.atelier-mode-switch'), 'margin-left')
      ?? declaration(regleCss(atelierScopedCss, '\\.atelier-mode-switch'), 'margin-left')
    expect(margeScopée).toBe('0')
    // L'étiquette visible reste celle du contenu partagé, jamais un littéral.
    expect(atolierViewSource).toContain('{{ FORMAT_LABEL }}')
  })
})
