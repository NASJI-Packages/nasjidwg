import type { Drawing } from './model.js';

/* A block that the drawing lists by a space's own name in another
   spelling (*PAPER_SPACE beside the real *Paper_Space, laid out by a tab
   of its own — some saves do this) is a further layout, not the space:
   it is renumbered as the next free *Paper_Space<n> and its layout
   follows, so neither the tab nor its viewports are lost and the two
   layouts never share one record. */
export const splitShadowSpaces = (drawing: Drawing): Drawing => {
  const shadows = Object.keys(drawing.blocks ?? {})
    .filter((nm) => {
      const b = drawing.blocks[nm];
      if (!b || !/^\*(paper_space|model_space)$/i.test(nm)) return false;
      /* only when another layout lays out the space under a different
         record — otherwise this IS the space, merely listed */
      const kind = /model/i.test(nm) ? /^\*model_space$/i : /^\*paper_space$/i;
      return (drawing.layouts ?? []).some((l) => !!l.blockName && kind.test(l.blockName)
        && !!l.blockHandle && !!b.handle && l.blockHandle.toUpperCase() !== b.handle.toUpperCase());
    });
  if (!shadows.length) return drawing;
  const blocks = { ...drawing.blocks };
  const upper = new Set(Object.keys(blocks).map((k) => k.toUpperCase()));
  let n = 1;
  const rename = new Map<string, string>();
  for (const nm of shadows) {
    if (/model/i.test(nm)) {                 /* a second model space holds nothing drawable */
      if (!blocks[nm].entities.length) { delete blocks[nm]; continue; }
    }
    while (upper.has(('*Paper_Space' + n).toUpperCase())) n++;
    const to = '*Paper_Space' + n++;
    upper.add(to.toUpperCase());
    blocks[to] = { ...blocks[nm], name: to } as typeof blocks[string];
    delete blocks[nm];
    rename.set(nm, to);
  }
  const layouts = (drawing.layouts ?? []).map((l) => {
    if (!l.blockName || !rename.has(l.blockName)) return l;
    const bh = drawing.blocks[l.blockName]?.handle;
    if (bh && l.blockHandle && bh.toUpperCase() !== l.blockHandle.toUpperCase()) return l;
    return { ...l, blockName: rename.get(l.blockName) };
  });
  return { ...drawing, blocks, layouts };
};

