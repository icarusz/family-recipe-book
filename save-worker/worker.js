// Tier list save helper (Cloudflare Worker).
//
// The site is static, so it can't hold a GitHub key. This worker holds it and
// commits tier moves from the Tier list page for anyone who knows the family
// code. Viewing never needs the code; only saving does. Nothing here is secret
// except the two settings below, which live in Cloudflare, not in this public repo:
//   GITHUB_TOKEN  fine-grained token: this repo only, Contents read and write
//   FAMILY_CODE   the shared code family members type once per device
// Plain settings in wrangler.toml: REPO, BRANCH, SITE_ORIGIN.

const TIER_RE = /^\s*["']?([SABC]) tier["']?\s*$/i;
const FILE_RE = /^recipes\/[a-z0-9][a-z0-9-]*\/index\.qmd$/;

export default {
  async fetch(req, env) {
    const cors = {
      "Access-Control-Allow-Origin": env.SITE_ORIGIN,
      "Access-Control-Allow-Methods": "POST, OPTIONS",
      "Access-Control-Allow-Headers": "Content-Type",
      "Access-Control-Max-Age": "86400",
      Vary: "Origin",
    };
    const reply = (status, body) =>
      new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json" } });

    if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: cors });
    if (req.method !== "POST") return reply(405, { error: "POST only" });

    let body;
    try { body = await req.json(); } catch { return reply(400, { error: "Bad request" }); }
    if (!(await sameCode(env.FAMILY_CODE, body.code))) return reply(403, { error: "That family code isn't right." });

    const path = new URL(req.url).pathname;
    if (path === "/check") return reply(200, { ok: true });
    if (path !== "/save") return reply(404, { error: "Not found" });

    const moves = Array.isArray(body.moves) ? body.moves : [];
    if (!moves.length || moves.length > 200) return reply(400, { error: "Nothing to save" });
    for (const m of moves) {
      if (!FILE_RE.test(String(m.file)) || !["S", "A", "B", "C", ""].includes(m.tier)) {
        return reply(400, { error: "Bad move" });
      }
    }
    try {
      await commit(env, moves);
      return reply(200, { ok: true });
    } catch (e) {
      return reply(e.status === 422 || e.status === 409 ? 409 : 502, { error: e.message });
    }
  },
};

// Compare codes without leaking how much matched (case and spaces don't matter).
async function sameCode(expected, given) {
  const norm = (s) => String(s || "").trim().toLowerCase().replace(/\s+/g, " ");
  if (!expected || !norm(given)) return false;
  const hash = async (s) => new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(norm(s))));
  const [a, b] = await Promise.all([hash(expected), hash(given)]);
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a[i] ^ b[i];
  return diff === 0;
}

async function gh(env, method, path, body) {
  const res = await fetch(`https://api.github.com/repos/${env.REPO}${path}`, {
    method,
    headers: {
      Authorization: `Bearer ${env.GITHUB_TOKEN}`,
      Accept: "application/vnd.github+json",
      "User-Agent": "recipe-book-tier-save",
      ...(body ? { "Content-Type": "application/json" } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  if (!res.ok) {
    const err = new Error(`GitHub ${method} ${path.split("?")[0]} failed: ${res.status}`);
    err.status = res.status;
    throw err;
  }
  return res.json();
}

function decode(b64) {
  const bin = atob(b64.replace(/\s/g, ""));
  return new TextDecoder().decode(Uint8Array.from(bin, (c) => c.charCodeAt(0)));
}

// Rewrite the flow-style "categories: [..]" line: drop any tier tag, add the new one.
export function retier(text, tier) {
  const re = /^categories:[ \t]*\[(.*)\][ \t]*$/m;
  const m = re.exec(text);
  const add = tier ? `${tier} tier` : "";
  if (!m) {
    if (!tier) return text;
    const end = text.indexOf("\n---", 3);
    if (!text.startsWith("---") || end < 0) throw new Error("Recipe has no front matter");
    return `${text.slice(0, end)}\ncategories: [${add}]${text.slice(end)}`;
  }
  const parts = m[1].split(",").map((s) => s.trim()).filter((s) => s && !TIER_RE.test(s));
  if (add) parts.push(add);
  return text.replace(re, `categories: [${parts.join(", ")}]`);
}

async function commit(env, moves) {
  const ref = await gh(env, "GET", `/git/ref/heads/${env.BRANCH}`);
  const head = ref.object.sha;
  const parent = await gh(env, "GET", `/git/commits/${head}`);
  const tree = await Promise.all(
    moves.map(async (m) => {
      const f = await gh(env, "GET", `/contents/${m.file}?ref=${head}`);
      return { path: m.file, mode: "100644", type: "blob", content: retier(decode(f.content), m.tier) };
    })
  );
  const newTree = await gh(env, "POST", "/git/trees", { base_tree: parent.tree.sha, tree });
  const lines = moves.map((m) => `${m.file.split("/")[1]} → ${m.tier ? m.tier + " tier" : "not tiered"}`);
  const title = moves.length === 1 ? `Tier list: ${lines[0]}` : `Tier list: move ${moves.length} recipes`;
  const c = await gh(env, "POST", "/git/commits", {
    message: `${title}\n\n${lines.join("\n")}\n\nMoved on the Tier list page.`,
    tree: newTree.sha,
    parents: [head],
  });
  await gh(env, "PATCH", `/git/refs/heads/${env.BRANCH}`, { sha: c.sha });
}
