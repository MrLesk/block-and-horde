import assert from "node:assert/strict";
import { test } from "node:test";
import { readFile } from "node:fs/promises";
import { atlasFiles, mapFiles, readSnapshot } from "../scripts/atlas.mjs";

test("the public Groma export is read-only and excludes game source, history, tasks and local paths", async () => {
  const files = await atlasFiles();
  const html = files.get("atlas/index.html").toString();
  const { snapshot, body } = readSnapshot(html);
  assert.equal(snapshot.delivery.kind, "published");
  assert.equal(snapshot.delivery.views.length, 1);
  assert.deepEqual(snapshot.delivery.views[0].reads, { code: [], sources: [] });
  for (const view of [snapshot, snapshot.delivery.views[0].payload]) {
    assert.equal(view.revision, null);
    assert.deepEqual(view.revisions, []);
    assert.deepEqual(view.work.items, []);
    assert.deepEqual(view.world.drafts, []);
    assert.ok(view.world.elements.every(({ code }) => !code.length));
    assert.ok(view.sheet.buildings.every((building) => building.floors.every((f) => !f.files.length)));
  }
  assert.ok(
    !/\/Users\/|\/home\/|file:\/\/|(?:src|worker|groma)\/|[a-z0-9_-]\.ts"|sourceFilename|TURN_KEY_/i.test(
      body,
    ),
  );
  for (const [name, data] of files) {
    if (name.endsWith(".png")) {
      assert.equal(data.readUInt32BE(16), 1200);
      assert.equal(data.readUInt32BE(20), 630);
    } else {
      assert.ok(
        !/\/Users\/|TURN_KEY_API_TOKEN|class SignalRoom|src\/regions\/|worker\/index\.ts/.test(
          data.toString(),
        ),
      );
    }
  }
  assert.ok(html.includes("MIT License") && html.includes('src="./render.js"'));
});

test("seven public walkthroughs follow real relationships and use the same descriptions as the map", async () => {
  const files = await mapFiles();
  const {
    snapshot: { world },
  } = readSnapshot(files.get("atlas/index.html").toString());
  const page = files.get("map.html");
  assert.ok(page.includes((await readFile("LICENSE", "utf8")).trim()), "Map must carry the game license");
  const guide = JSON.parse(
    page.match(/<script type="application\/json" id="guide-data">(.+?)<\/script>/s)[1],
  );
  assert.deepEqual(guide.flows, world.flows);
  const items = new Map(guide.parts.map((p) => [p.id, p]));
  assert.equal(items.size, world.elements.length + world.groups.length);
  for (const p of [...world.elements, ...world.groups]) {
    assert.ok(p.title && p.description && p.overview);
    assert.equal(items.get(p.id).overview, p.overview);
  }
  assert.equal(guide.flows.length, 7);
  const score = guide.flows.find((f) => f.id === "save-a-score");
  assert.deepEqual(
    score.steps.map((s) => s.target),
    ["room-links", "room-directory", "leaderboard", "cloudflare-d1", "leaderboard"],
  );
  for (const flow of guide.flows) {
    assert.ok(flow.steps.length > 1 && page.includes('href="/map?flow=' + flow.id + '"'));
    for (const step of flow.steps) {
      assert.ok(step.action && items.has(step.source) && items.has(step.target));
      assert.ok(
        world.relationships.some(
          (r) => r.id === step.relationshipId && r.source === step.source && r.target === step.target,
        ),
      );
    }
  }
  const crate = guide.flows.find((f) => f.id === "claim-a-crate");
  assert.equal(crate.steps[2].target, "game-rules");
  assert.match(crate.steps[2].action, /step 14/);
  const article = await readFile("docs/architecture-article.html", "utf8");
  assert.ok(article.includes("https://blockandhorde.com/map?flow=" + score.id));
  assert.ok(article.includes("https://blockandhorde.com/map?flow=" + crate.id + "&amp;step=3"));
});
