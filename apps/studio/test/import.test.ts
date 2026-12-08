import { describe, expect, it } from 'vitest';
import { cleanName, formatBytes, gridHintFromName, isGlb, kindForFile, parseGlbJson, parseGltfText, stripExtension, summarizeGltf } from '../src/studio/import/gltf';

/** Builds a GLB 2 from a JSON document (plus an optional BIN chunk), with 4-byte padded chunks. */
function makeGlb(json: unknown, bin?: Uint8Array): ArrayBuffer {
  const enc = new TextEncoder();
  let jsonBytes = enc.encode(JSON.stringify(json));
  while (jsonBytes.length % 4) jsonBytes = new Uint8Array([...jsonBytes, 0x20]);
  const binBytes = bin ? new Uint8Array(Math.ceil(bin.length / 4) * 4) : null;
  if (binBytes && bin) binBytes.set(bin);
  const total = 12 + 8 + jsonBytes.length + (binBytes ? 8 + binBytes.length : 0);
  const buf = new ArrayBuffer(total);
  const dv = new DataView(buf);
  dv.setUint32(0, 0x46546c67, true); dv.setUint32(4, 2, true); dv.setUint32(8, total, true);
  dv.setUint32(12, jsonBytes.length, true); dv.setUint32(16, 0x4e4f534a, true);
  new Uint8Array(buf, 20, jsonBytes.length).set(jsonBytes);
  if (binBytes) {
    const off = 20 + jsonBytes.length;
    dv.setUint32(off, binBytes.length, true); dv.setUint32(off + 4, 0x004e4942, true);
    new Uint8Array(buf, off + 8, binBytes.length).set(binBytes);
  }
  return buf;
}

const sampleGltf = {
  asset: { version: '2.0', generator: 'test' },
  extensionsUsed: ['KHR_draco_mesh_compression'],
  accessors: [{ count: 36 }, { count: 24 }, { count: 10 }],
  meshes: [
    { primitives: [{ attributes: { POSITION: 1 }, indices: 0 }, { attributes: { POSITION: 1 } }] },
    { primitives: [{ attributes: { POSITION: 2 }, mode: 5 }] },
  ],
  textures: [{ source: 0 }],
  images: [{ bufferView: 0 }],
  skins: [{}],
  animations: [{}, {}],
  buffers: [{ byteLength: 4 }],
};

describe('GLB header parser', () => {
  it('reads the JSON chunk of a GLB 2', () => {
    const buf = makeGlb(sampleGltf, new Uint8Array([1, 2, 3]));
    expect(isGlb(buf)).toBe(true);
    const json = parseGlbJson(buf);
    expect(json).not.toBeNull();
    expect((json as { asset: { version: string } }).asset.version).toBe('2.0');
  });
  it('rejects things that are not GLB', () => {
    expect(parseGlbJson(new ArrayBuffer(4))).toBeNull();
    expect(parseGlbJson(new TextEncoder().encode('{"asset":{"version":"2.0"}}').buffer as ArrayBuffer)).toBeNull();
    expect(isGlb(new TextEncoder().encode('hello world!').buffer as ArrayBuffer)).toBe(false);
  });
  it('parses a .gltf text document and rejects other JSON', () => {
    expect(parseGltfText(JSON.stringify(sampleGltf))).not.toBeNull();
    expect(parseGltfText('{"frames":{}}')).toBeNull();
    expect(parseGltfText('not json')).toBeNull();
  });
});

describe('glTF summary', () => {
  it('counts meshes, primitives, triangles and flags', () => {
    const s = summarizeGltf(sampleGltf as unknown as Record<string, unknown>);
    expect(s.draco).toBe(true);
    expect(s.meshes).toBe(2);
    expect(s.primitives).toBe(3);
    // 36 indices / 3 + 24 positions / 3 + strip of 10 → 12 + 8 + 8
    expect(s.triangles).toBe(28);
    expect(s.textures).toBe(1);
    expect(s.images).toBe(1);
    expect(s.animations).toBe(2);
    expect(s.skinned).toBe(true);
    expect(s.external).toBe(false);
    expect(s.generator).toBe('test');
  });
  it('flags outside buffers and images, ignores data URIs', () => {
    expect(summarizeGltf({ buffers: [{ uri: 'scene.bin' }] }).external).toBe(true);
    expect(summarizeGltf({ images: [{ uri: 'tex.png' }] }).external).toBe(true);
    expect(summarizeGltf({ buffers: [{ uri: 'data:application/octet-stream;base64,AAAA' }] }).external).toBe(false);
    expect(summarizeGltf({}).draco).toBe(false);
  });
});

describe('file name helpers', () => {
  it('finds grid hints', () => {
    expect(gridHintFromName('hero_run_4x1.png')).toEqual({ cols: 4, rows: 1 });
    expect(gridHintFromName('coin-8x2.webp')).toEqual({ cols: 8, rows: 2 });
    expect(gridHintFromName('walk 6x1.png')).toEqual({ cols: 6, rows: 1 });
    expect(gridHintFromName('box.png')).toBeNull();
    expect(gridHintFromName('photo_1x1.png')).toBeNull();
    expect(gridHintFromName('matrix4x4.png')).toBeNull(); // not on its own
  });
  it('strips extensions and cleans names', () => {
    expect(stripExtension('photo.final.PNG')).toBe('photo.final');
    expect(stripExtension('noext')).toBe('noext');
    expect(cleanName('hero_run_4x1.png')).toBe('Hero run');
    expect(cleanName('my-model.glb')).toBe('My model');
    expect(cleanName('C:\\pics\\face.jpg')).toBe('Face');
    expect(cleanName('.png')).toBe('Import');
  });
  it('picks the importer by mime or extension', () => {
    expect(kindForFile({ name: 'a.glb', type: '' })).toBe('model');
    expect(kindForFile({ name: 'a.GLTF', type: 'application/json' })).toBe('model');
    expect(kindForFile({ name: 'a.bin', type: 'image/png' })).toBe('image');
    expect(kindForFile({ name: 'song.mp3', type: '' })).toBe('audio');
    expect(kindForFile({ name: 'sheet.json', type: '' })).toBe('json');
    expect(kindForFile({ name: 'x.exe', type: '' })).toBeNull();
  });
  it('formats bytes the way the cards show them', () => {
    expect(formatBytes(0)).toBe('0 MB');
    expect(formatBytes(500)).toBe('500 B');
    expect(formatBytes(48 * 1024)).toBe('48 KB');
    expect(formatBytes(1.2 * 1024 * 1024)).toBe('1.2 MB');
    expect(formatBytes(12.4 * 1024 * 1024)).toBe('12 MB');
  });
});

describe('Draco models at import', () => {
  it('refuses a Draco-compressed .glb with a plain reason (the feed has no decoder workers)', async () => {
    const { importFile } = await import('../src/studio/import/index');
    const warnings: string[] = [];
    const file = new File([makeGlb(sampleGltf)], 'Rock.glb', { type: 'model/gltf-binary' });
    const asset = await importFile(file, 'p1', { warn: (w: string) => warnings.push(w) });
    expect(asset).toBeNull();
    expect(warnings.join(' ')).toMatch(/Rock\.glb is compressed with Draco/);
  });
});
