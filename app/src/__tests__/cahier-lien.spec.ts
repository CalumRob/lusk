import { mount } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'

import DocumentRenderer from '@/atelier/DocumentRenderer.vue'
import { documentInvalidPath, type CahierDocument } from '@/cahier/document'

import { LISTE_CONDITIONS_VIDE } from '@/cahier/conditions/listeCahier'
const docAvecLien = (href: unknown, attrsSup?: Record<string, unknown>): CahierDocument => ({
  type: 'doc',
  content: [{
    type: 'paragraph',
    content: [{
      type: 'text',
      text: 'Voir la documentation',
      marks: [{ type: 'link', attrs: { href, ...attrsSup } }],
    }],
  }],
})

describe('lien ordinaire — schéma (#1279)', () => {
  it.each([
    'https://www.example.fr/documentation',
    'http://www.example.fr',
    '/territoire/commune/35238',
    '/atelier',
    '#sources',
    'mailto:contact@example.fr',
  ])('accepte %s', (href) => {
    expect(documentInvalidPath(docAvecLien(href))).toBeNull()
  })

  it.each([
    'javascript:alert(1)',
    'data:text/html;base64,PHNjcmlwdD4=',
    '//evil.example.fr',
    'https://exa mple.fr',
    '',
    'relative/sans-barre',
  ])('refuse %j', (href) => {
    expect(documentInvalidPath(docAvecLien(href))).toContain('attrs.href')
  })

  it('refuse un attribut de lien hors href, et un lien sans attrs', () => {
    expect(documentInvalidPath(docAvecLien('https://www.example.fr', { target: '_blank' }))).toContain('attrs')
    const sansAttrs = docAvecLien('https://www.example.fr') as unknown as {
      content: Array<{ content: Array<{ marks: Array<Record<string, unknown>> }> }>
    }
    delete sansAttrs.content[0]!.content[0]!.marks[0]!.attrs
    expect(documentInvalidPath(sansAttrs)).toContain('attrs')
  })
})

describe('lien ordinaire — rendu (#1279)', () => {
  const monte = (document: CahierDocument, liensPublies?: boolean) => mount(DocumentRenderer, {
    props: { conditionsDuCahier: LISTE_CONDITIONS_VIDE, document, reference: [], cohorts: [], discovery: [], liensPublies },
  })

  it('un texte de lecteur ne rend aucun lien', () => {
    const wrapper = monte(docAvecLien('https://www.example.fr'))
    expect(wrapper.find('a').exists()).toBe(false)
    expect(wrapper.text()).toContain('Voir la documentation')
  })

  it('un fichier publié rend le lien, avec une cible sûre pour l’extérieur', () => {
    const wrapper = monte(docAvecLien('https://www.example.fr/documentation'), true)
    const lien = wrapper.get('a')
    expect(lien.attributes('href')).toBe('https://www.example.fr/documentation')
    expect(lien.attributes('target')).toBe('_blank')
    expect(lien.attributes('rel')).toContain('noopener')
    expect(lien.text()).toBe('Voir la documentation')
  })

  it('un lien interne d’un fichier publié reste dans l’onglet', () => {
    const wrapper = monte(docAvecLien('/territoire/commune/35238'), true)
    const lien = wrapper.get('a')
    expect(lien.attributes('href')).toBe('/territoire/commune/35238')
    expect(lien.attributes('target')).toBeUndefined()
  })
})
