# Tier list save helper

A tiny Cloudflare Worker (free plan) that lets the Tier list page save drags.
The site is static, so it can't keep a GitHub key; this worker keeps it, checks
the shared family code, and commits the new tier tags to `main`.

Viewing the site never needs the code. Family members type it once per device
when they first tap **Save**.

## One-time setup

1. **GitHub key.** github.com → Settings → Developer settings → Fine-grained
   tokens → Generate. Repository access: only `icarusz/family-recipe-book`.
   Permissions: **Contents: Read and write**. Copy the token.
2. **Cloudflare.** Make a free account at dash.cloudflare.com.
3. **Deploy** (from this folder):

   ```sh
   npx wrangler login
   npx wrangler deploy
   npx wrangler secret put GITHUB_TOKEN   # paste the token
   npx wrangler secret put FAMILY_CODE    # pick the family code
   ```

   `deploy` prints the worker URL, like `https://recipe-tier-save.<you>.workers.dev`.
4. Put that URL in `tier-list.qmd`: `data-save-url="https://…workers.dev"`, and push.

To change the code later, run `npx wrangler secret put FAMILY_CODE` again;
everyone types the new one on their next save. Tokens expire: when saves start
failing, make a new token and repeat `secret put GITHUB_TOKEN`.
