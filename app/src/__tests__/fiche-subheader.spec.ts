import { readFileSync } from 'node:fs'
import { join } from 'node:path'

import { describe, expect, it } from 'vitest'

/**
 * Contract test for issue #70 — the fiche subheader delimits the background
 * zones, and the fiche's action row (type chip + context switcher) is centered.
 *
 * The theme tabs and their bandeau retired with the v1 theme pages (#1507);
 * their CSS tokens (`--font-theme-tabs`, theme-tab colours) are kept in
 * `tokens.css` and `src/contenu/themes/` for later reuse.
 */

function extraireStyleScoped(chemin: string): string {
  const source = readFileSync(join(process.cwd(), 'src', chemin), 'utf-8')
  const bloc = source.match(/<style scoped>([\s\S]*?)<\/style>/)
  if (!bloc) throw new Error(`aucun <style scoped> dans ${chemin}`)
  return bloc[1]
}

// #1285 — l'en-tête de la fiche (bande, fil, identité, puce, actions) vit
// désormais dans le composant partagé avec l'Atelier.
const cssTerritoire = extraireStyleScoped('components/EnTeteEditorial.vue')
const cssAppHeader = extraireStyleScoped('components/AppHeader.vue')

function regle(css: string, selecteur: string): string {
  const reg = new RegExp(`${selecteur}\\s*\\{([\\s\\S]*?)\\}`)
  const match = css.match(reg)
  if (!match) throw new Error(`règle introuvable : ${selecteur}`)
  return match[1]
}

describe('#70 — le sous-en-tête de la fiche délimite les zones de fond', () => {
  it('donne au sous-en-tête complet une surface solide', () => {
    expect(regle(cssTerritoire, '\\.fiche-en-tete-surface')).toContain(
      'background: var(--surface-primary)',
    )
  })

  it('garde la navigation globale avec sa propre famille de police', () => {
    expect(regle(cssAppHeader, '\\.nav-lien')).toContain(
      'font-family: var(--font-global-header);',
    )
  })

  it('conserve le jeton de police des onglets de thème retirés dans tokens.css (#1507)', () => {
    const tokens = readFileSync(join(process.cwd(), 'src', 'styles', 'tokens.css'), 'utf8')
    expect(tokens).toContain('--font-theme-tabs')
    expect(readFileSync(join(process.cwd(), 'src', 'components', 'EnTeteEditorial.vue'), 'utf8'))
      .not.toContain('theme-tabs')
  })
})

describe('#70 — les boutons d’action de la fiche sont centrés', () => {
  it('centre le bloc d’identité (H1 + chip de type)', () => {
    expect(regle(cssTerritoire, '\\.fiche-titre')).toContain('justify-content: center')
  })

  it('centre la rangée d’actions (chip de type + contexte) sous le titre', () => {
    expect(regle(cssTerritoire, '\\.fiche-actions')).toContain('justify-content: center')
    expect(regle(cssTerritoire, '\\.fiche-actions')).toContain('flex-wrap: wrap')
  })
})
