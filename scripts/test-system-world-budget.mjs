// Disk size of the whole System World app: one total limit and one limit per group, both in
// system-world-budget.json ("disk"). A file counts for the first group whose path it starts with.
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';

const { totalMiB, groupsMiB } = JSON.parse(await fs.readFile('scripts/system-world-budget.json', 'utf8')).disk;
async function walk(dir) {
  const out = [];
  for (const entry of await fs.readdir(dir, { withFileTypes: true })) {
    const path = dir + '/' + entry.name;
    out.push(...entry.isDirectory() ? await walk(path) : [path]);
  }
  return out;
}
const files = [...await walk('ui/3d/system-world'), ...await walk('ui/js/vendor/system-world'), 'ui/css/desktop-app-sysworld.css',
  ...(await walk('ui/js/desktop/apps')).filter(path => /\/sysworld[\w-]*\.js$/.test(path))];
const used = new Map(Object.keys(groupsMiB).map(group => [group, 0]));
for (const file of files) {
  const group = [...used.keys()].find(prefix => file.startsWith(prefix));
  assert.ok(group, 'File without a budget group: ' + file);
  used.set(group, used.get(group) + (await fs.stat(file)).size);
}
const MiB = 1024 * 1024, show = bytes => (bytes / MiB).toFixed(1) + ' MiB';
for (const [group, bytes] of used) {
  assert.ok(bytes > 0, 'Budget group without files: ' + group);
  assert.ok(bytes <= groupsMiB[group] * MiB, group + ' is ' + show(bytes) + ', limit ' + groupsMiB[group] + ' MiB');
}
const total = [...used.values()].reduce((a, b) => a + b, 0);
assert.ok(Object.values(groupsMiB).reduce((a, b) => a + b, 0) <= totalMiB, 'The group limits together exceed the total');
assert.ok(total <= totalMiB * MiB, 'System World is ' + show(total) + ', limit ' + totalMiB + ' MiB');
console.log('System World disk budget: ' + show(total) + ' of ' + totalMiB + ' MiB; ' +
  [...used].map(([group, bytes]) => group.split('/').slice(-2).join('/') + ' ' + show(bytes)).join(', '));
