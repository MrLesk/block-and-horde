// Regenerate the hosted backgrounds when the source art changes. Keeping the
// exports with the artwork saves an AVIF encode on each dev server rebuild.
import { mkdir } from "node:fs/promises";
import sharp from "sharp";

await mkdir("assets/site", { recursive: true });
const title = sharp("assets/last-light.png");
await Promise.all([
  title.clone().avif({ quality: 65, effort: 5 }).toFile("assets/site/last-light.avif"),
  title
    .clone()
    .extract({ left: 720, top: 0, width: 760, height: 941 })
    .resize(608)
    .avif({ quality: 55, effort: 6 })
    .toFile("assets/site/portrait.avif"),
  sharp("docs/article/dusk.webp")
    .resize(650)
    .avif({ quality: 55, effort: 5 })
    .toFile("assets/site/dusk.avif"),
]);
