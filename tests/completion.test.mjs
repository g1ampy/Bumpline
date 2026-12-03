// What goes to /item_upload/drafts/<id>/completion. content.js is one closure
// with nothing exported, so the functions are cut out of the source and built
// on their own; they read nothing from the closure around them.
//
//   node --test tests/

import { readFileSync } from 'node:fs';
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

// A Windows checkout with core.autocrlf has CRLF in the working copy.
const source = readFileSync(new URL('../content.js', import.meta.url), 'utf8').replace(/\r\n/g, '\n');

function cut(name) {
  const found = source.match(new RegExp(`\\n( *)function ${name}\\([^)]*\\) \\{\\n[\\s\\S]*?\\n\\1\\}\\n`));
  if (!found) throw new Error(`${name} not found in content.js`);
  return found[0];
}

const { photosOfDraft, forCompletion } = new Function(
  `${cut('photosOfDraft')}\n${cut('forCompletion')}\nreturn { photosOfDraft, forCompletion };`
)();

// The fields the draft was created with, as the relist builds them: the photo
// ids are the ones /photos answered the uploads with.
const created = {
  id: null,
  temp_uuid: 'f3f2946e-e250-4957-be86-7610cf3c7e11',
  title: 'A pin',
  price: 22,
  catalog_id: 5314,
  assigned_photos: [
    { id: 39953149643, orientation: 0 },
    { id: 39953151039, orientation: 0 },
  ],
};

// The draft as the editor endpoint returns it, trimmed: its photos are copies
// of the uploads under ids of their own, the orientation one level down.
const stored = {
  id: 11074132883,
  is_draft: true,
  photos: [
    { id: 48296506264, image_no: 1, is_main: true, high_resolution: { id: 'a', orientation: 0 } },
    { id: 48296506266, image_no: 2, is_main: false, high_resolution: { id: 'b', orientation: 90 } },
  ],
};

describe('photosOfDraft', () => {
  it("takes the draft's own photo ids and orientations", () => {
    assert.deepEqual(photosOfDraft(stored), [
      { id: 48296506264, orientation: 0 },
      { id: 48296506266, orientation: 90 },
    ]);
  });

  it('reads an orientation given at the top level', () => {
    assert.deepEqual(photosOfDraft({ photos: [{ id: 1, orientation: 180 }] }), [{ id: 1, orientation: 180 }]);
  });

  it('copes with a draft that lists no photos', () => {
    assert.deepEqual(photosOfDraft({}), []);
  });
});

describe('forCompletion', () => {
  // Sent the upload ids, completion refused with "photos: Error uploading
  // photo": the draft holds copies under new ids.
  it("sends the draft's photos under assigned_photos", () => {
    const body = forCompletion(created, 11074132883, photosOfDraft(stored));
    assert.deepEqual(body.assigned_photos, [
      { id: 48296506264, orientation: 0 },
      { id: 48296506266, orientation: 90 },
    ]);
    // Under `photos` instead, the publish was refused with "photos: Error
    // uploading photo; assigned_photos: is required" (issues #23 and #24).
    assert.equal('photos' in body, false);
  });

  it('wears the id the draft was given', () => {
    assert.equal(forCompletion(created, 11074132883, []).id, 11074132883);
  });

  it('carries every other field unchanged', () => {
    const body = forCompletion(created, 11074132883, []);
    for (const key of ['temp_uuid', 'title', 'price', 'catalog_id']) {
      assert.equal(body[key], created[key], key);
    }
  });

  it('leaves the stored copy alone', () => {
    const before = JSON.stringify(created);
    forCompletion(created, 11074132883, photosOfDraft(stored));
    assert.equal(JSON.stringify(created), before);
  });
});
