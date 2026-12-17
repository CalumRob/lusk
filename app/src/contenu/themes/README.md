# Theme tab colours and icons — kept deliberately, unused

The v1 theme tabs retired with the API v1 consumers (#1507). Their **colours**
and **icons** are gathered here deliberately, currently unused, so a later
surface can reuse them without re-inventing them.

- **Colours** are the six theme anchors of `app/src/styles/tokens.css`
  (`--theme-<theme>`, with the `wash/soft/line/strong` derivatives kept there).
  The CSS tokens stay in `tokens.css` as their single owner; this module names
  the anchors and the CSS variables for reference only.
- **Icons** are the former tab icons (one lucide icon per theme, plus the
  `Aperçu` icon), kept beside the colours for the same reason.

Do not import this module in a screen until a surface actually needs the tab
theme/or icons; the app currently ships no theme-tab surface.
