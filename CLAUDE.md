# Family Recipe Book

A Quarto website. The repo holds both the site code and one `.qmd` per recipe.
GitHub Actions renders it and publishes to GitHub Pages on every push to `main`.

## Layout

```
_quarto.yml              site config (theme, navbar, search)
index.qmd                recipe listing page (cards, category filter, search)
recipes/_metadata.yml    applies the recipe filter + layout to every recipe
recipes/<slug>/index.qmd one folder per recipe; put its photo in the same folder
filters/recipe.lua       turns recipe front matter into the page layout
theme/prep-list*.scss    "Prep List" design (light + dark)
tier-list.qmd            Tier list page (drag recipes between S/A/B/C)
scripts/visual-recipe.mjs draws a recipe's Visual tab from its visual.json
assets/                  listing templates, recipe page + comments + tier list JS, placeholder image
```

Preview locally with `quarto preview`.

## Adding a recipe

1. Create `recipes/<slug>/index.qmd` (slug: lowercase, hyphenated title).
2. Save the photo next to it as `photo.jpg` (about 1600px wide is plenty).
3. Fill in the front matter below. Everything about the recipe lives in the
   front matter so it stays uniform and machine-readable (for the planned
   Google Keep shopping list and comments features).
4. The body is optional and shows as **Notes** at the bottom: substitutions,
   tips, what we changed. No intro stories or filler.

```yaml
---
title: "Lemony White Bean and Kale Soup"
short-title: "White Bean Soup"   # short name for the Tier list cards
date: 2026-12-10            # date added to the book
source:
  name: NYT Cooking         # shown as the link text
  url: https://cooking.nytimes.com/recipes/...   # original recipe
  # pinterest: https://pinterest.com/pin/...     # optional, if saved from a pin (kept for reference, not shown; `url` is always the actual recipe page)
image: photo.jpg
image-alt: "Bowl of white bean soup with kale"   # optional
time: 45 min
servings: 4                 # a number becomes "Serves 4"; text is shown as is
categories: [Soup, Vegetarian]   # add "S tier" / "A tier" / "B tier" / "C tier" to rank it
# visual: visual.html      # optional line drawings, adds a "Visual" tab (see below)
ingredients:                # flat list, or groups (see below)
  - { qty: "3 tbsp", item: "olive oil", staple: true }
  - { qty: "1", item: "yellow onion", note: "diced" }
  - { item: "salt and black pepper", staple: true }
steps:
  - "Heat the oil in a large pot over medium. Cook the onion until soft, 6–8 min."
  - "Add the garlic and cook until fragrant, 1 min."
---

Optional notes go here.
```

Grouped ingredients:

```yaml
ingredients:
  - group: For the chicken
    items:
      - { qty: "8", item: "chicken thighs" }
  - group: For the sauce
    items:
      - { qty: "1 cup", item: "Greek yogurt" }
```

Ingredient fields:

- `qty`: amount and unit as one string, shown in monospace (`"1½ lb"`, `"2 cans"`). Omit for "to taste" items.
- `item`: the thing to buy, without prep words (`"yellow onion"`, not `"diced onion"`). This is what goes on the shopping list.
- `note`: prep or detail (`"diced"`, `"about 3 lb"`), shown muted after the item.
- `staple: true`: pantry basics (salt, pepper, cooking oil, sugar, flour, water). Tagged on the page and skipped by the shopping list.
- `protein: true`: forces an item to the top of the shopping list. Usually not
  needed: meat, fish, tofu and beans are detected from the `item` text.
- `match`: extra words the steps use for this ingredient, e.g. `match: [herbs]`
  for "chopped dill or parsley". Only needed when the automatic matching misses.

Ingredients named in a step are colored green, and the first mention gets the
amount in brackets ("the onion [1]"). It's skipped when the step already gives
an amount ("2 tbsp oil"). Matching uses the `item` text: its last words
("potatoes" from "Yukon Gold potatoes") or its first real word ("chicken" from
"skin-on chicken thighs"), singular or plural.

Shopping list tab: every recipe page has a "Shopping list" tab (link
straight to it with `#shopping`). It has a **To buy** list (protein first, with
a Copy button) and a **Staples** list of things we probably have on hand. An
item is a staple if it has `staple: true` or its name matches the pantry list in
`filters/recipe.lua` (salt, pepper, sugar, flour, butter, eggs, garlic, oils,
vinegar, common dried spices, hot sauce, chicken broth or stock, red pepper
flakes...). Give a staple its own line ("salsa" and "hot sauce", not "salsa and
hot sauce"), or the other item drops off the To buy list. `staple: false` keeps an item on the To buy
list. A group whose name says "pick one", "choose one" or "optional" is listed
on its own so the alternatives aren't all copied.

Visual tab (optional, `#visual`): `visual: visual.html` shows line drawings of
the recipe. Describe the steps in `recipes/<slug>/visual.json`, then run
`node scripts/visual-recipe.mjs <slug>` to write `visual.html`, and commit both.
The icons, vessels, layout and JSON fields are in that script; add new icons
there. iPad and wider gets one line where it fits (up to four pans and ovens), phones get one
row per step. Keep it terse:

- Pans and ovens sit evenly spaced on one horizontal line, joined by arrows.
- When a drawing wraps onto more rows, a thin, faded arrow always carries the line from the end of one row to the start of the next (phones: an arrow down between steps). The script draws these. The first row starts at the left and takes as much as fits; the rest goes on a short last row, right-justified under the end of the first; the script does this on its own, so leave out `row: true` (it forces a row to start at that step); `separate: true` leaves the arrow out for a step that starts a new component in its own pan.
- When two pans cook side by side and end up together, `join: true` on the last step draws it between them, with an arrow from each side. One more step before the two pans still fits on the same line. When that doesn't fit, the last step and the pan on its right move to the next row together. The joined step may leave out `items` (frosting and cake meeting).
- Ingredients stand in one row above; one red line gathers them and one arrow drops them in.
- The oven has the time in its window and the temperature underneath. Its `note` is only for what the drawing can't show: a different pan, the rack, or stirring.
- Stovetop steps get flames under the pot, with the time and the heat below (`stove`).
- Words are only amounts, ingredient names and how each one is prepped, no captions.
- Always say the prep (grated, chopped, sliced, melted...) under the name when the recipe has one.
- Red pepper flakes are always the spice jar (`pepper-flakes`), whatever the recipe calls them.
- Never draw preheating, moving food between pans, resting or serving.
- When the written recipe's amounts, times or temperatures change, update the drawing too.

Filter box (Recipes page): searches the title plus every ingredient's `item` and
`note`. Several words must all match ("chicken lemon"). The text comes from the
front matter through `assets/recipe-cards.ejs`, so new recipes need nothing extra.

Tags (`categories`): reuse an existing tag where one fits, spelled exactly the
same (`Sheet pan`, not `Sheet Pan`), so the filters don't split.

Hidden data: a recipe can carry data that is never shown on the page, in a
second YAML block at the very bottom of the file, under one `data:` key. Pandoc
merges it into the page metadata, so filters can read it as `meta.data`, but
nothing renders it. Use it like a small document store (e.g. last cooked).

```yaml
---
# Data: kept with the recipe, never shown on the page.
data:
  last-cooked: 2026-12-01
---
```

Steps: one string per step, rewritten concisely in our own words. Markdown is
allowed. Durations like `5 min`, `40–45 minutes`, `1 hour` are highlighted
automatically.

## Comments

Every recipe page ends with a **Comment** button and the comments, newest first,
under all tabs. They live in `recipes/<slug>/comments.json`, created by the first
comment. Keep that file when a recipe is edited, and move it along if the folder
is renamed:

```json
[
  { "date": "2026-12-25T22:10:00.000Z", "text": "Doubled the garlic. Better." }
]
```

Submit commits to `main` with the same family code as the Tier list (asked once
per device). The page shows the comments it was built with, then fetches the file
from GitHub so new ones appear before the site republishes. To edit or delete a
comment, change the file. **Speak** uses the browser's speech recognition and is
hidden where there is none. The repo is public, so comments are too. The code is
asked for in its own form with the comment box hidden, so password autofill can't
fill the wrong box, and a comment containing the code is refused.

`assets/comments-js.html` is the page script; `assets/family-save-js.html` holds
the key unlocking and GitHub calls shared with the Tier list.

## Tier list

`tier-list.qmd` (navbar "Tier list") ranks recipes S, A, B, C, plus "Not yet
tiered". A recipe's tier is the `S tier`/`A tier`/`B tier`/`C tier` tag in its
`categories`. The page starts empty; picking tags shows recipes that have every
picked tag ("All" shows everything). Opening it from the Recipes page with a
category picked starts with that tag (`#tags=...`). The Recipes page's category
list hides the tier tags (in `theme/prep-list.scss`). Cards show the photo and
`short-title`.

Anyone can drag cards between tiers (touch: press and hold, then drag). Moves are
kept in the browser until saved. **Save** asks for the shared family code once per
device and commits the new tier tags straight to `main` through the GitHub API
(one commit per save; the site republishes). Viewing never needs the code.

The GitHub key lives in `assets/tier-save-key.json` only *locked* with the family
code (PBKDF2 + AES-GCM). Set it up or change the code/key at
`tier-list.html#setup`: paste a fine-grained token (this repo only, Contents:
read and write) and the code, and the page commits the locked copy itself. While
that file is `{}`, only **Copy** is offered. Never commit a plain token or the code.

## Design ("Prep List")

Inter Tight 800 titles, Inter body, JetBrains Mono for quantities, times and
step numbers (01, 02). Light: white bg, #151515 text, tomato accent #d4442a.
Dark (follows the device): #121212 bg, accent #ff6a4d. Square corners (2px),
hairline dividers. Phone: single column. iPad and wider: ingredients beside steps.
