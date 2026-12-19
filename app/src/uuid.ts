/**
 * Un UUID v4, disponible aussi hors contexte sûr (#1585).
 *
 * `crypto.randomUUID` n'existe que dans un contexte sûr (HTTPS ou localhost).
 * Ouvert sur une origine HTTP du réseau local, l'Atelier plantait au montage.
 * Le repli fabrique un UUID v4 de même forme avec `Math.random`, sans aucune
 * API réservée aux contextes sûrs ; quand `crypto.randomUUID` existe, le
 * chemin normal est inchangé.
 */
export function randomUuid(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID()
  }
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (caractere) => {
    const n = Math.floor(Math.random() * 16)
    const valeur = caractere === 'x' ? n : (n & 0x3) | 0x8
    return valeur.toString(16)
  })
}
