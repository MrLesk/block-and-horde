// Both the static build and the invite route put this before the embedded game
// assets, so a link preview can read the entire card from the first few KB.
export const origin = "https://blockandhorde.com";

export function shareTags(inviteCode?: string) {
  const url = origin + (inviteCode ? "/join/" + inviteCode : "/");
  const image = origin + (inviteCode ? "/share/invite.jpg" : "/share/home.jpg");
  const title = inviteCode ? "Join me in Block &amp; Horde" : "Block &amp; Horde — Arcade Zombie Survival";
  const description = inviteCode
    ? "Join my co-op game right in your browser. Let’s build barricades and see how many waves of zombies we can survive."
    : "Build barricades and survive endless waves of zombies. Play solo or with friends in your browser. No download or account needed.";
  const alt = inviteCode
    ? "Block &amp; Horde logo and a gold Join my game banner beside a survivor facing a horde of zombies."
    : "Block &amp; Horde logo beside a pixel art survivor defending a barricade at sunset.";
  return `<link rel="canonical" href="${url}">
<meta name="description" content="${description}">
<meta property="og:site_name" content="Block &amp; Horde">
<meta property="og:type" content="website">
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

// Only a valid code can enter the HTML. Serving the preview never opens or
// checks a room. Browsers continue to the same game as legacy hash links.
export function invitePage(path: string) {
  const code = /^\/join\/([A-Z2-9]{6})\/?$/i.exec(path)?.[1].toUpperCase();
  if (!code) return null;
  return `<!doctype html>
<html lang="en" prefix="og: https://ogp.me/ns#">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="theme-color" content="#110f20">
<meta name="robots" content="noindex, nofollow">
<meta name="referrer" content="no-referrer">
<title>Join me in Block &amp; Horde</title>
${shareTags(code)}
<style>body{background:#110f20;color:#fff1d2;text-align:center;font:20px system-ui}a{color:#ffca53}</style>
</head>
<body>
<script>location.replace("/"+location.search+"#room=${code}"+(/^#match=[A-Z2-9]{12}$/.test(location.hash)?"&"+location.hash.slice(1):""))</script>
<p><a href="/#room=${code}">Join Block &amp; Horde</a></p>
<noscript>Turn on JavaScript to play.</noscript>
</body>
</html>`;
}
