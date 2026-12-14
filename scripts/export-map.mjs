// Produce a read-only Groma release. Never export the working tree directly
// to the website. Normal Groma exports contain inspectable source text.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdir, mkdtemp, readdir, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { gzipSync } from "node:zlib";
import { transform } from "esbuild";
import { GAME_VERSION } from "../src/version.ts";
import { readSnapshot, mapFingerprint, mapSource, covers } from "./atlas.mjs";

const temp = await mkdtemp(join(tmpdir(), "block-horde-map-"));
const output = join(temp, "site");
const target = "assets/atlas";
try {
  // Isolate Groma from the Git history, application files and credentials.
  // Leave the development copy of each source reference intact.
  for (const [name, bytes] of await mapSource()) {
    const file = join(temp, "groma", name);
    await mkdir(dirname(file), { recursive: true });
    await writeFile(file, bytes);
  }
  execFileSync("groma", ["export", "site", "--url", "https://blockandhorde.com/atlas/"], {
    cwd: temp,
    stdio: "inherit",
  });
  const names = await readdir(output);
  assert.deepEqual(
    names.sort(),
    ["index.html", "render.js", "snapshot.js", "version.js", ...covers].sort(),
    "Review the Groma export format before publishing",
  );
  const raw = await readFile(join(output, "index.html"), "utf8");
  const { snapshot, body } = readSnapshot(raw);
  assert.equal(snapshot.delivery.kind, "published");
  assert.equal(snapshot.delivery.views.length, 1);
  // Everything needed for this single release is embedded in the HTML.
  // Drop even the links to the private repository and the empty code tabs.
  function clean(view) {
    assert.equal(view.revision, null);
    assert.deepEqual(view.revisions, []);
    assert.deepEqual(view.work.items, []);
    assert.deepEqual(view.world.drafts, []);
    for (const element of view.world.elements) {
      assert.ok(element.description && element.overview, "Curate " + element.id + " before release");
      element.code = [];
    }
    for (const flow of view.world.flows) delete flow.sourceFilename;
    for (const rel of view.world.relationships) {
      for (const row of rel.connections) {
        row.source = rel.source;
        row.target = rel.target;
      }
    }
    for (const b of view.sheet.buildings) for (const floor of b.floors) floor.files = [];
  }
  clean(snapshot);
  for (const { payload, reads } of snapshot.delivery.views) {
    assert.deepEqual(reads.sources, []);
    assert.ok(reads.code.every((item) => item.files.length === 0));
    reads.code = [];
    clean(payload);
    assert.deepEqual(snapshot.world, payload.world);
  }
  const json = JSON.stringify(snapshot).replaceAll("<", "\\u003c");
  assert.ok(
    !/\/Users\/|\/home\/|\.git\/|(?:src|worker|groma)\/|[\w-]\.ts"|sourceFilename|file:\/\/|TURN_KEY_/i.test(
      json,
    ),
    "Unexpected private reference in published map",
  );
  const hash = await mapFingerprint();
  const license = await readFile(join(target, "LICENSE"), "utf8");
  const release = `<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex">
<meta name="map-content" content="${hash}">
<meta name="game-version" content="${GAME_VERSION}">
<!-- Groma.md
${license}
-->`;
  const html = raw.replace(body, () => json).replace("<head>", () => "<head>" + release);
  // This is a fixed release, not a live preview. Disable the viewer's one
  // request per second for new snapshots. Check the exact upstream hook.
  const js = await readFile(join(output, "render.js"), "utf8");
  const watch = "window.setInterval(poll, 1000)";
  assert.equal(js.split(watch).length, 2, "Review Groma's refresh behavior");
  // In the iframe the guide owns the link. Let it follow selections on
  // the map without spending two browser history writes on every step.
  const sync = 'history.replaceState(null, "", `${location.pathname}${query}`);';
  assert.equal(js.split(sync).length, 2, "Review Groma's URL sync");
  const notify =
    "if (window === window.parent) " +
    sync +
    " else window.parent.postMessage({ gromaSelection: query }, location.origin);";
  const runtime = js
    .replace(watch, "0")
    .replace(sync, () => notify)
    .replaceAll("Current working tree", "Game version " + GAME_VERSION);
  const { code } = await transform(runtime, {
    target: "es2022",
    minify: true,
    legalComments: "inline",
    banner: "/* Groma.md · MIT license included in index.html */",
  });
  const assets = new Map([
    ["index.html.gz", gzipSync(html, { level: 9 })],
    ["render.js.gz", gzipSync(code, { level: 9 })],
  ]);
  for (const name of covers) assets.set(name, await readFile(join(output, name)));
  for (const [name, bytes] of assets) await writeFile(join(target, name), bytes);
  console.log(
    `Public map · ${snapshot.world.elements.length} elements, ${snapshot.world.relationships.length} connections, ${snapshot.world.flows.length} walkthroughs. No source text.`,
  );
} finally {
  await rm(temp, { recursive: true, force: true });
}
