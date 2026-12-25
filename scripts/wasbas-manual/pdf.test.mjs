import assert from 'node:assert/strict';
import test from 'node:test';
import {PDFDocument, PDFName, PDFRawStream} from 'pdf-lib';
import {compressPdf} from './pdf.mjs';

test('packing a tagged print preserves its structure, navigation and original streams', async () => {
  const doc = await PDFDocument.create({updateMetadata: false});
  doc.setTitle('WasBas Handbook');
  doc.setProducer('Test printer');
  const page = doc.addPage();
  page.drawText('Print "Hello"');
  const target = doc.addPage();
  const ctx = doc.context;
  const root = ctx.obj({Type: 'StructTreeRoot'});
  const rootRef = ctx.register(root);
  const children = Array.from({length: 100}, (_, i) =>
    ctx.register(ctx.obj({Type: 'StructElem', S: 'P', P: rootRef, Pg: page.ref, K: i})));
  root.set(PDFName.of('K'), ctx.obj(children));
  doc.catalog.set(PDFName.of('StructTreeRoot'), rootRef);
  doc.catalog.set(PDFName.of('MarkInfo'), ctx.obj({Marked: true}));
  const link = ctx.register(ctx.obj({
    Type: 'Annot', Subtype: 'Link', Rect: [10, 10, 50, 30], Dest: [target.ref, 'Fit'],
  }));
  page.node.set(PDFName.of('Annots'), ctx.obj([link]));

  const original = Buffer.from(await doc.save({useObjectStreams: false}));
  const packed = await compressPdf(original);
  assert.ok(packed.length < original.length);
  const load = (bytes) => PDFDocument.load(bytes, {updateMetadata: false, throwOnInvalidObject: true});
  const before = await load(original);
  const after = await load(packed);
  assert.equal(after.getPageCount(), 2);
  assert.equal(after.getTitle(), 'WasBas Handbook');
  assert.equal(after.getProducer(), 'Test printer');
  assert.equal(after.catalog.toString(), before.catalog.toString());
  for (const [ref, object] of before.context.enumerateIndirectObjects()) {
    const restored = after.context.lookup(ref);
    if (object instanceof PDFRawStream) {
      assert.deepEqual(restored.getContents(), object.getContents());
    } else {
      assert.equal(restored.toString(), object.toString(), String(ref));
    }
  }
});

test('a tiny PDF stays byte-for-byte unchanged if object streams add overhead', async () => {
  const doc = await PDFDocument.create({updateMetadata: false});
  doc.addPage();
  const original = Buffer.from(await doc.save({useObjectStreams: false}));
  assert.equal(await compressPdf(original), original);
});

test('invalid input fails before a handbook can be published', async () => {
  await assert.rejects(compressPdf(Buffer.from('not a PDF')), /PDF header/i);
});
