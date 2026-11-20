# Changelog

## 0.19.0

Edge cases found by re-reading real-world drawings that 0.18 mishandled.
Calibration: against the AutoCAD-minted reference fixtures already in
the test suite (no new AutoCAD run for this release). Every fix has a regression test in `test/v019-edge-cases.test.ts`, built
from drawings our own writers produce — no third-party bytes.

- **Layouts survive DXF.** The DXF writer matched a layout's block record
  case-sensitively (`*Paper_Space` vs `*PAPER_SPACE`), so drawings whose
  layouts spelled it differently lost every LAYOUT object and their paper
  spaces on the way out. Matching is now case-insensitive.
- **Duplicate paper-space spellings.** A drawing carrying both
  `*Paper_Space` and a shadow `*PAPER_SPACE` block is split into distinct
  paper spaces before writing (`src/core/spaces.ts`), in DXF and in every
  DWG writer, instead of colliding on one name.
- **Untouched layout tabs.** A tab with nothing drawn on it has an empty
  `*Paper_Space<n>` block the readers do not list; the writers had no
  record to point its LAYOUT at and dropped the tab (115 of the first 426
  user drawings re-read lost their "Layout2"). The empty sheet is now
  restored under the layout's own record handle, in DXF and DWG.
- **Huge blocks.** `push(...array)` spreads overflowed the call stack on
  blocks with hundreds of thousands of entities; replaced with loops.
- **Gridless tables.** An ACAD_TABLE with no cell grid is written as an
  INSERT of its rendered anonymous block rather than dropped.
- **Unknown application entities through DXF.** Sealed entities of classes
  nasjidwg does not model (e.g. Tangent/TArch `TCH_*`, ZWCAD, GstarCAD,
  Haochen custom objects) leave as `ACAD_PROXY_ENTITY` of their class with
  their data area verbatim and their proxy graphics, so DWG → DXF → DWG
  keeps them byte-identical instead of dropping them.
- **Proxy graphics transforms.** Primitives 29/30 (push model transform)
  and 31 (pop) are applied as a matrix stack, and a primitive of exactly
  8 bytes no longer ends the display-list walk early.
- **GBK.** `ANSI_936` / `GBK` / `CP936` map to the Windows-936 table
  (superset of GB2312) generated from the Unicode Consortium's
  `VENDORS/MICSFT/WINDOWS/CP936.TXT`.
- **Comparison table** (`tools/gen-comparison.mjs`, README) gains rows for
  GBK text, Chinese CAD objects, proxy graphics and layouts — each backed
  by the tests above or by the corpus counts quoted in the cells.
