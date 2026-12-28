// Both the static build and the invite route put this before the embedded game
// assets, so a link preview can read the entire card from the first few KB.
export const origin = "https://blockandhorde.com";

export const siteIcon = `<link rel="icon" href="data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 16 16'%3E%3Cpath fill='%23120f20' d='M0 0h16v16H0z'/%3E%3Cpath fill='%2398bf60' d='M3 2h10v2h2v8h-3v2H4v-2H1V4h2z'/%3E%3Cpath fill='%23261e2d' d='M2 5h5v4H2zm7 0h5v4H9zm-4 6h6v2H5z'/%3E%3Cpath fill='%23ffcb5f' d='M4 6h2v2H4zm6 0h2v2h-2z'/%3E%3C/svg%3E">`;

const inviteTitle = "Join my camp in Block &amp; Horde";

export function shareTags(inviteCode?: string) {
  return preview({
    path: inviteCode ? "/join/" + inviteCode : "/",
    card: inviteCode ? "invite" : "home",
    title: inviteCode ? inviteTitle : "Block &amp; Horde — How long can you hold the fort?",
    description: inviteCode
      ? "You build the barricades. I’ll cover you. How many waves of zombies can we survive together? Tap to join my room."
      : "Build a fortress, set traps and blast through endless waves of zombies. Play solo or invite friends mid-battle. Free in your browser.",
    alt: inviteCode
      ? "One teammate repairs the barricade while another fires a minigun. Leviathan grips the wall behind them."
      : "Hundreds of players defend a fortress against a zombie horde. The six-eyed Leviathan towers over two armored Colossi.",
  });
}

export function challengeTitle(wave: number) {
  return "Can you beat wave " + wave + " in Block & Horde?";
}

export function challengeWave(link: string) {
  return Number(/^(?:\/beat\/|#beat=)([1-9]\d{0,4})\/?$/.exec(link)?.[1] ?? 0);
}

export function preview({
  path,
  card,
  title,
  description,
  alt,
}: {
  path: string;
  card: "home" | "invite" | "challenge" | "architecture" | "map";
  title: string;
  description: string;
  alt: string;
}) {
  const url = origin + path;
  const image = origin + "/share/" + card + ".jpg?v=5";
  return `<link rel="canonical" href="${url}">
<meta name="description" content="${description}">
<meta property="og:site_name" content="Block &amp; Horde">
<meta property="og:type" content="${card === "architecture" ? "article" : "website"}">
<meta property="og:locale" content="en_US">
<meta property="og:url" content="${url}">
<meta property="og:title" content="${title}">
<meta property="og:description" content="${description}">
<meta property="og:image" content="${image}">
<meta property="og:image:url" content="${image}">
<meta property="og:image:secure_url" content="${image}">
<meta property="og:image:type" content="image/jpeg">
<meta property="og:image:width" content="1200">
<meta property="og:image:height" content="630">
<meta property="og:image:alt" content="${alt}">
<meta name="twitter:card" content="summary_large_image">
<meta name="twitter:title" content="${title}">
<meta name="twitter:description" content="${description}">
<meta name="twitter:image" content="${image}">
<meta name="twitter:image:alt" content="${alt}">`;
}

// These pages need no room or leaderboard lookup. A challenge is a target,
// never a claim about a verified score. No names or match IDs enter the card.
export function sharePage(path: string) {
  const code = /^\/join\/([A-Z2-9]{6})\/?$/i.exec(path)?.[1].toUpperCase();
  const wave = challengeWave(path);
  if (!code && !wave) return null;
  const title = code ? inviteTitle : challengeTitle(wave).replace("&", "&amp;");
  const tags = code
    ? shareTags(code)
    : preview({
        path: "/beat/" + wave,
        card: "challenge",
        title,
        description:
          "Start at wave 1. Build barricades, loot gold crates and keep the zombies out. Get past wave " +
          wave +
          " to beat the challenge.",
        alt: "A survivor faces Leviathan and its glowing jaws across a fortress packed with players at sunset.",
      });
  const href = code ? "/#room=" + code : "/#beat=" + wave;
  const redirect = code
    ? '"/"+location.search+"#room=' +
      code +
      '"+(/^#match=[A-Z2-9]{12}$/.test(location.hash)?"&"+location.hash.slice(1):"")'
    : JSON.stringify(href);
  return `<!doctype html>
<html lang="en" prefix="og: https://ogp.me/ns#">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="theme-color" content="#110f20">
<meta name="robots" content="noindex, nofollow">
<meta name="referrer" content="no-referrer">
<title>${title}</title>
${tags}
${siteIcon}
<style>body{background:#110f20;color:#fff1d2;text-align:center;font:20px system-ui}a{color:#ffca53}</style>
</head>
<body>
<script>location.replace(${redirect})</script>
<p><a href="${href}">${code ? "Join Block &amp; Horde" : "Play the wave " + wave + " challenge"}</a></p>
<noscript>Turn on JavaScript to play.</noscript>
</body>
</html>`;
}
