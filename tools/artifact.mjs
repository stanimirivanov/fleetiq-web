import { strict as assert } from 'node:assert';
import { readdirSync, readFileSync } from 'node:fs';

for (const app of ['workspace', 'studio']) {
  const root = 'apps/' + app + '/dist';
  const files = readdirSync(root, {
    recursive: true,
    withFileTypes: true,
  }).filter((entry) => entry.isFile());
  assert(files.some((entry) => entry.name === 'index.html'));
  assert(files.some((entry) => entry.name.endsWith('.js')));
  for (const entry of files) {
    const contents = readFileSync(entry.parentPath + '/' + entry.name, 'utf8');
    if (app === 'workspace')
      assert.doesNotMatch(
        contents,
        /Save revision|Add signal|Move panel|Panel label/,
      );
    assert.doesNotMatch(
      contents,
      /LOC-41[7-9]|LOC-42[0-2]|Synthetic replay|react-dom|uPlot|evaluations\//i,
    );
  }
  console.log('Verified', files.length, app, 'files');
}
