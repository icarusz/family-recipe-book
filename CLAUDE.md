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
assets/                  listing card template, recipe page JS, placeholder image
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
date: 2026-12-10            # date added to the book
source:
  name: NYT Cooking         # shown as the link text
  url: https://cooking.nytimes.com/recipes/...   # original recipe
  # pinterest: https://pinterest.com/pin/...     # optional, if saved from a pin
image: photo.jpg
image-alt: "Bowl of white bean soup with kale"   # optional
time: 45 min
servings: 4                 # a number becomes "Serves 4"; text is shown as is
categories: [Soup, Vegetarian]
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
vinegar, common dried spices...). `staple: false` keeps an item on the To buy
list. A group whose name says "pick one", "choose one" or "optional" is listed
on its own so the alternatives aren't all copied.

Steps: one string per step, rewritten concisely in our own words. Markdown is
allowed. Durations like `5 min`, `40–45 minutes`, `1 hour` are highlighted
automatically.

## Design ("Prep List")

Inter Tight 800 titles, Inter body, JetBrains Mono for quantities, times and
step numbers (01, 02). Light: white bg, #151515 text, tomato accent #d4442a.
Dark (follows the device): #121212 bg, accent #ff6a4d. Square corners (2px),
hairline dividers. Phone: single column. iPad and wider: ingredients beside steps.
