/* nasjidwg 0.19 — regressions found by re-running real failed drawings.
 *
 * Every fixture here is generated in code (PROVENANCE.md): the failing
 * shapes were understood from the field reports and rebuilt from scratch,
 * no bytes of any received drawing are used.
 *
 *   1. Layouts survive writeDxf when the drawing names its layout block
 *      records in another letter case than the block table.
 *   2. A second, differently-spelled *PAPER_SPACE block laid out by its
 *      own tab is a further layout (not dropped, not merged).
 *   3. A table with no grid (0 rows / 0 columns) still writes its
 *      rendered block, as an INSERT.
 *   4. Huge entity arrays never blow the call stack (no push(...spread)).
 *   5. A sealed application entity from DWG (Tangent/ZWCAD/GstarCAD…)
 *      goes to DXF as ACAD_PROXY_ENTITY and comes back sealed, bit-exact.
 *   6. Proxy graphics honour the push/pop model-matrix primitives (29/30/31).
 *   7. ANSI_936 strings decode through the full GBK (Windows-936) table.
 */

import { describe, expect, it } from 'vitest';
import { readDwg } from '../src/dwg/reader.js';
import { readDxf } from '../src/dxf/reader.js';
import { writeDxf } from '../src/dxf/writer.js';
import { writeDwg2018, writeDwg2000 } from '../src/dwg/writer.js';
import { decodeCodepage } from '../src/dwg/bitstream.js';
import { decodeProxyGraphics } from '../src/dwg/proxy.js';
import { splitShadowSpaces } from '../src/core/spaces.js';
import { emptyDrawing } from '../src/core/model.js';
import type { Drawing, Entity, UnknownEntity } from '../src/core/model.js';

const text = (r: unknown): string =>
  typeof r === 'string' ? r : ((r as { text?: string; data?: string }).text ?? (r as { data: string }).data);

const base = (): Drawing => {
  const d = emptyDrawing();
  d.layers = [{ name: '0', color: { kind: 'aci', index: 7 }, on: true, frozen: false, locked: false }];
  d.entities = [{
    type: 'line', layer: '0', color: { kind: 'byLayer' },
    start: { x: 0, y: 0, z: 0 }, end: { x: 10, y: 10, z: 0 }
  } as Entity];
  return d;
};

const line = (x: number): Entity => ({
  type: 'line', layer: '0', color: { kind: 'byLayer' },
  start: { x, y: 0, z: 0 }, end: { x: x + 1, y: 1, z: 0 }
} as Entity);

/* ------------------------------------------------------------------ */

describe('layouts through DXF', () => {
  const d = base();
  d.paperSpace = [line(1), line(2)];
  d.blocks['*Paper_Space0'] = { name: '*Paper_Space0', basePoint: { x: 0, y: 0, z: 0 }, entities: [line(5)] } as Drawing['blocks'][string];
  d.layouts = [
    { name: 'Model', tabOrder: 0, blockName: '*MODEL_SPACE' },
    { name: 'Sheet A', tabOrder: 1, blockName: '*PAPER_SPACE' },
    { name: 'Sheet B', tabOrder: 2, blockName: '*PAPER_SPACE0' }
  ];
  const back = readDxf(text(writeDxf(d)));
  const names = (back.layouts ?? []).map((l) => l.name);

  it('keeps every named layout even when block names differ in case', () => {
    expect(names).toContain('Sheet A');
    expect(names).toContain('Sheet B');
  });

  it('keeps the paper-space entities of both sheets', () => {
    expect(back.paperSpace?.length).toBe(2);
    const b = (back.layouts ?? []).find((l) => l.name === 'Sheet B');
    const blk = Object.entries(back.blocks).find(([k]) => k.toUpperCase() === b?.blockName?.toUpperCase());
    expect(blk?.[1].entities.length).toBe(1);
  });

  it('keeps them through DWG as well', () => {
    const dwg = readDwg(writeDwg2018(back).data);
    const n = (dwg.layouts ?? []).map((l) => l.name);
    expect(n).toContain('Sheet A');
    expect(n).toContain('Sheet B');
  });
});

describe('an untouched layout tab (empty *Paper_Space<n>)', () => {
  const d = base();
  d.layouts = [
    { name: 'Model', tabOrder: 0, blockName: '*Model_Space' },
    { name: 'Layout1', tabOrder: 1, blockName: '*Paper_Space' },
    { name: 'Layout2', tabOrder: 2, blockName: '*Paper_Space2', blockHandle: '23' }
  ];
  it('keeps the empty tab through DXF', () => {
    const back = readDxf(text(writeDxf(d)));
    expect((back.layouts ?? []).map((l) => l.name)).toEqual(['Model', 'Layout1', 'Layout2']);
  });
  it('keeps it through DWG and does not add it as a user block', () => {
    const back = readDwg(writeDwg2018(d).data);
    expect((back.layouts ?? []).map((l) => l.name)).toContain('Layout2');
    expect(Object.keys(back.blocks).filter((k) => !k.startsWith('*'))).toEqual([]);
  });
  it('leaves the input drawing unchanged', () => {
    expect(Object.keys(d.blocks)).not.toContain('*Paper_Space2');
  });
});

describe('shadow *PAPER_SPACE spelling', () => {
  const d = base();
  d.paperSpace = [line(1)];
  d.blocks['*PAPER_SPACE'] = { name: '*PAPER_SPACE', handle: '9A', basePoint: { x: 0, y: 0, z: 0 }, entities: [line(7), line(8)] } as Drawing['blocks'][string];
  d.layouts = [
    { name: 'Model', blockName: '*Model_Space' },
    { name: 'Real', blockName: '*Paper_Space', blockHandle: '1E' },
    { name: 'Shadow', blockName: '*PAPER_SPACE', blockHandle: '9A' }
  ];

  it('renames the shadow block to the next free *Paper_Space<n>', () => {
    const s = splitShadowSpaces(d);
    expect(Object.keys(s.blocks)).toContain('*Paper_Space1');
    expect(s.blocks['*PAPER_SPACE']).toBeUndefined();
    expect(s.layouts?.find((l) => l.name === 'Shadow')?.blockName).toBe('*Paper_Space1');
    expect(s.layouts?.find((l) => l.name === 'Real')?.blockName).toBe('*Paper_Space');
  });

  it('leaves a drawing without a shadow untouched', () => {
    const plain = base();
    expect(splitShadowSpaces(plain)).toBe(plain);
  });

  it('writes both layouts and all their entities to DWG', () => {
    const back = readDwg(writeDwg2018(d).data);
    const n = (back.layouts ?? []).map((l) => l.name);
    expect(n).toContain('Real');
    expect(n).toContain('Shadow');
    const sh = back.layouts?.find((l) => l.name === 'Shadow');
    const blk = Object.entries(back.blocks).find(([k]) => k.toUpperCase() === sh?.blockName?.toUpperCase());
    expect(blk?.[1].entities.length).toBe(2);
    expect(back.paperSpace?.length).toBe(1);
  });
});

describe('gridless table', () => {
  const d = base();
  d.blocks['*T1'] = { name: '*T1', basePoint: { x: 0, y: 0, z: 0 }, entities: [line(0), line(3)] } as Drawing['blocks'][string];
  d.entities.push({
    type: 'table', layer: '0', color: { kind: 'byLayer' },
    position: { x: 100, y: 50, z: 0 }, numRows: 0, numColumns: 0,
    rowHeights: [], columnWidths: [], cells: [], blockName: '*T1'
  } as Entity);

  it('is written as an INSERT of its rendered block', () => {
    const back = readDxf(text(writeDxf(d)));
    const ins = back.entities.find((e) => e.type === 'insert') as { blockName?: string; position?: { x: number } } | undefined;
    /* the DXF writer may respell an anonymous name (ND_T1); the block it
       points at must exist and hold the rendered geometry */
    expect(ins?.blockName).toMatch(/T1$/);
    expect(back.blocks[ins!.blockName!]?.entities.length).toBe(2);
    expect(ins?.position?.x).toBe(100);
  });
});

describe('huge arrays', () => {
  it('writes a 200k-entity drawing without overflowing the stack', () => {
    const d = base();
    for (let i = 0; i < 200_000; i++) d.entities.push(line(i));
    const out = text(writeDxf(d));
    expect(out.length).toBeGreaterThan(1_000_000);
  });
});

/* ------------------------------------------------------------------ */

const b64 = (u: Uint8Array): string => Buffer.from(u).toString('base64');
const PAYLOAD = Uint8Array.from([0x11, 0x22, 0x33, 0x44, 0x55, 0x66, 0x77, 0x80]);

const sealed = (name: string, app: string): UnknownEntity => ({
  type: 'unknown', layer: '0', color: { kind: 'byLayer' },
  sourceType: name,
  appClass: { dxfName: name, cppName: 'Gen' + name, appName: app },
  encoding: 2018,
  data: b64(PAYLOAD), dataBits: 61,
  strData: b64(Uint8Array.from([0xAB, 0xC0])), strBits: 10,
  refs: [{ code: 3, value: '1F' }]
});

describe('sealed application entities through DXF (Chinese CAD objects)', () => {
  const d = base();
  d.entities.push(sealed('GEN_WALL', 'GEN_KERNEL') as Entity, sealed('GEN_TEXT', 'GEN_KERNEL') as Entity);
  const dxf = text(writeDxf(d));

  it('are written as ACAD_PROXY_ENTITY instead of dropped', () => {
    expect((dxf.match(/\nACAD_PROXY_ENTITY\r?\n/g) ?? []).length).toBe(2);
  });

  const back = readDxf(dxf);
  const got = back.entities.filter((e) => (e.type === 'unknown' || e.type === 'proxy') && (e as UnknownEntity).appClass);

  it('come back with class and bit-exact payload', () => {
    expect(got.map((e) => (e as UnknownEntity).sourceType).sort()).toEqual(['GEN_TEXT', 'GEN_WALL']);
    for (const e of got) {
      expect((e as UnknownEntity).data).toBe(b64(PAYLOAD));
      expect((e as UnknownEntity).dataBits).toBe(61);
    }
  });

  it('survive DWG → DXF → DWG', () => {
    const dwg = readDwg(writeDwg2018(back).data);
    const u = dwg.entities.filter((e) => (e as UnknownEntity).appClass);
    expect(u.length).toBe(2);
    for (const e of u) expect((e as UnknownEntity).data).toBe(b64(PAYLOAD));
  });

  it('survive an older container too', () => {
    const dwg = readDwg(writeDwg2000(back).data);
    expect(dwg.entities.filter((e) => (e as UnknownEntity).appClass).length).toBe(2);
  });
});

/* ------------------------------------------------------------------ */

/** Build a display list: [size][count] then each primitive [size][type]… */
const displayList = (prims: Array<[number, number[]]>): Uint8Array => {
  const bodies = prims.map(([type, doubles]) => {
    const b = new DataView(new ArrayBuffer(8 + doubles.length * 8));
    b.setInt32(0, 8 + doubles.length * 8, true);
    b.setInt32(4, type, true);
    doubles.forEach((v, i) => b.setFloat64(8 + i * 8, v, true));
    return new Uint8Array(b.buffer);
  });
  const total = 8 + bodies.reduce((s, b) => s + b.length, 0);
  const out = new Uint8Array(total);
  const dv = new DataView(out.buffer);
  dv.setInt32(0, total, true);
  dv.setInt32(4, prims.length, true);
  let p = 8;
  for (const b of bodies) { out.set(b, p); p += b.length; }
  return out;
};

/* row-major 4x4: translate (100, 200), scale 2 */
const MAT = [2, 0, 0, 100, 0, 2, 0, 200, 0, 0, 1, 0, 0, 0, 0, 1];
const CIRCLE = 2;                         /* center xyz, radius, normal xyz */

describe('proxy graphics model matrix (29/30/31)', () => {
  it('maps primitives drawn under a pushed matrix', () => {
    const g = decodeProxyGraphics(displayList([
      [29, MAT],
      [CIRCLE, [1, 1, 0, 3, 0, 0, 1]],
      [31, []],
      [CIRCLE, [1, 1, 0, 3, 0, 0, 1]]
    ]), '0', { kind: 'byLayer' }) as Array<{ type: string; center: { x: number; y: number }; radius: number }>;
    expect(g.length).toBe(2);
    expect(g[0]).toMatchObject({ type: 'circle', center: { x: 102, y: 202 }, radius: 6 });
    expect(g[1]).toMatchObject({ type: 'circle', center: { x: 1, y: 1 }, radius: 3 });
  });

  it('composes nested matrices and unwinds them in order', () => {
    const g = decodeProxyGraphics(displayList([
      [29, MAT],
      [29, MAT],
      [CIRCLE, [0, 0, 0, 1, 0, 0, 1]],
      [31, []],
      [CIRCLE, [0, 0, 0, 1, 0, 0, 1]],
      [31, []],
      [31, []],                           /* an extra pop is harmless */
      [CIRCLE, [0, 0, 0, 1, 0, 0, 1]]
    ]), '0', { kind: 'byLayer' }) as Array<{ center: { x: number; y: number }; radius: number }>;
    expect(g[0]).toMatchObject({ center: { x: 300, y: 600 }, radius: 4 });
    expect(g[1]).toMatchObject({ center: { x: 100, y: 200 }, radius: 2 });
    expect(g[2]).toMatchObject({ center: { x: 0, y: 0 }, radius: 1 });
  });
});

/* ------------------------------------------------------------------ */

describe('ANSI_936 (GBK) strings', () => {
  const enc = (...b: number[]): Uint8Array => Uint8Array.from(b);

  it('decodes GB2312 rows as before', () => {
    /* 中文 = D6D0 CEC4 */
    expect(decodeCodepage(enc(0xD6, 0xD0, 0xCE, 0xC4), 'ANSI_936')).toBe('中文');
  });

  it('decodes GBK extension rows that GB2312 lacks', () => {
    /* trail byte 0x40 is below the GB2312 range (0xA1-0xFE): GBK only */
    const s = decodeCodepage(enc(0x81, 0x40), 'ANSI_936');       /* 丂 U+4E02 */
    expect(s).toBe('\u4E02');
    expect(decodeCodepage(enc(0x80), 'ANSI_936')).toBe('\u20AC'); /* euro */
  });

  it('keeps ASCII and mixed strings intact', () => {
    expect(decodeCodepage(enc(0x41, 0xD6, 0xD0, 0x42), 'ANSI_936')).toBe('A中B');
  });

  it('treats GBK and CP936 as the same page', () => {
    expect(decodeCodepage(enc(0x81, 0x40), 'GBK')).toBe('\u4E02');
    expect(decodeCodepage(enc(0x81, 0x40), 'CP936')).toBe('\u4E02');
  });
});
