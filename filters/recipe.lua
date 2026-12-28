-- recipe.lua: renders a recipe page from structured front matter.
--
-- The recipe format lives in the YAML front matter (title, source, image,
-- time, servings, categories, ingredients, steps). This filter turns it into
-- the "Prep List" layout. Anything written in the document body is shown
-- under "Notes" at the bottom of the page. See CLAUDE.md for the format.

local function esc(s)
  s = tostring(s or "")
  return (s:gsub("&", "&amp;"):gsub("<", "&lt;"):gsub(">", "&gt;"):gsub('"', "&quot;"))
end

local function str(v)
  if v == nil then return nil end
  local t = pandoc.utils.type(v)
  if t == "string" or t == "number" or t == "boolean" then return tostring(v) end
  return pandoc.utils.stringify(v)
end

local function truthy(v)
  if v == nil then return false end
  if type(v) == "boolean" then return v end
  local s = str(v)
  return s == "true" or s == "yes"
end

-- Markdown (already parsed by pandoc) to inline HTML.
local function to_html(v)
  if v == nil then return "" end
  local t = pandoc.utils.type(v)
  local blocks
  if t == "Inlines" then
    blocks = { pandoc.Plain(v) }
  elseif t == "Blocks" then
    blocks = v
  else
    blocks = { pandoc.Plain({ pandoc.Str(str(v)) }) }
  end
  local html = pandoc.write(pandoc.Pandoc(blocks), "html", { wrap_text = "none" })
  return (html:gsub("^%s+", ""):gsub("%s+$", ""))
end

-- Wrap durations ("6–8 min", "1 1/2 hours", "30 seconds") in a span so they
-- render in mono + accent color.
local units = { "minutes", "minute", "mins", "min", "hours", "hour", "hrs", "hr", "seconds", "second", "secs", "sec" }
local function mark_times(html)
  for _, u in ipairs(units) do
    html = html:gsub("(%d[^%a<>]-%s?" .. u .. ")%f[^%a]", '<span class="rb-t">%1</span>')
  end
  -- undo accidental double wraps
  html = html:gsub('<span class="rb%-t"><span class="rb%-t">(.-)</span></span>', '<span class="rb-t">%1</span>')
  return html
end

-- ---------- Ingredients inside steps ----------
-- Each ingredient mentioned in a step is colored, and its first mention gets
-- the amount from the ingredient list in brackets: "the onion [1]". Names are
-- matched from the `item` text ("Yukon Gold potatoes" matches "potatoes",
-- "garlic clove" matches "garlic"). Add `match: [herbs]` to an ingredient for
-- words the automatic matching misses.

-- Words that are never an ingredient on their own.
local skip_words = {}
for w in ([[a an and or of the to for with in each plus about
  red white black green yellow brown golden gold fresh dried ground smoked
  plain whole large small medium big chopped minced diced sliced grated
  kosher sea fine coarse flaky extra virgin extra-virgin bone-in skin-on
  boneless skinless raw unsalted salted sweet hot cold light dark canned
  frozen peeled pure old-fashioned rolled all-purpose whole-milk low-fat
  unsweetened heavy can cans clove cloves bunch pinch pinches]]):gmatch("%S+") do
  skip_words[w] = true
end

local fractions = { "½", "¼", "¾", "⅓", "⅔", "⅛" }

local function words(s)
  local t = {}
  for w in s:gmatch("%S+") do t[#t + 1] = w end
  return t
end

-- set[phrase] = priority; 1 beats 2 when two ingredients match the same words.
local function add_forms(set, phrase, prio)
  local function put(k) if not set[k] or set[k] > prio then set[k] = prio end end
  put(phrase)
  local w = phrase:match("(%S+)$")
  local stem = phrase:sub(1, #phrase - #w)
  if w:match("oes$") or w:match("[sxz]es$") or w:match("[cs]hes$") then
    put(stem .. w:sub(1, -3))
  elseif w:match("ies$") then
    put(stem .. w:sub(1, -4) .. "y")
  elseif w:match("[^s]s$") then
    put(stem .. w:sub(1, -2))
  elseif w:match("y$") and not w:match("[aeiou]y$") then
    put(stem .. w:sub(1, -2) .. "ies")
  elseif w:match("[sxz]$") or w:match("[cs]h$") or w:match("o$") then
    put(stem .. w .. "es")
  else
    put(phrase .. "s")
  end
end

-- Phrases a step might use for one ingredient. For "Yukon Gold potatoes":
-- "yukon gold potatoes", "gold potatoes", "potatoes" (priority 1) and
-- "yukon", "yukon gold" (priority 2, the front of the name).
local function ingredient_keys(ing)
  local set = {}
  if ing.match ~= nil then
    local t = pandoc.utils.type(ing.match)
    local list = (t == "List" or type(ing.match) == "table") and ing.match or { ing.match }
    for _, m in ipairs(list) do
      local k = str(m):lower():gsub("^%s+", ""):gsub("%s+$", "")
      if k ~= "" then add_forms(set, k, 1) end
    end
  end
  local item = (str(ing.item) or ""):lower():gsub("%b()", ""):gsub("[^%w%s%-'\128-\255]", " ")
  -- "dill or parsley", "spinach, cheddar and ham" name several things
  item = item:gsub("%s+and%s+", ","):gsub("%s+or%s+", ",")
  for part in item:gmatch("[^,]+") do
    local w = words(part)
    local front_ok = true -- every word before i is a skip word
    for i = 1, #w do
      if i > 1 and not skip_words[w[i - 1]] then front_ok = false end
      for j = i, #w do
        -- keep runs that end at the back of the name ("potatoes") or start
        -- at its first real word ("chicken" in "skin-on chicken thighs")
        local front = front_ok
        if j == #w or front then
          local phrase = table.concat(w, " ", i, j)
          if not (i == j and skip_words[w[i]]) and not skip_words[w[j]] and #phrase > 2 then
            add_forms(set, phrase, j == #w and 1 or 2)
          end
        end
      end
    end
  end
  local keys = {}
  for k, prio in pairs(set) do keys[#keys + 1] = { key = k, prio = prio } end
  return keys
end

local function flat_ingredients(list)
  local out = {}
  for _, entry in ipairs(list or {}) do
    if entry.group ~= nil and entry.items ~= nil then
      for _, ing in ipairs(entry.items) do out[#out + 1] = ing end
    else
      out[#out + 1] = entry
    end
  end
  return out
end

-- Returns a function that marks ingredients in one step's HTML. It remembers
-- which amounts were already shown, so only the first mention gets brackets.
local function ingredient_marker(list)
  local keys = {}
  for idx, ing in ipairs(flat_ingredients(list)) do
    for _, kp in ipairs(ingredient_keys(ing)) do
      local k = kp.key
      keys[#keys + 1] = {
        prio = kp.prio,
        pat = "%f[%w]" .. k:gsub("[%^%$%(%)%%%.%[%]%*%+%-%?]", "%%%0") .. "%f[^%w]",
        len = #k, idx = idx, qty = str(ing.qty) or "",
      }
    end
  end
  local shown = {}

  local function mark_text(text)
    local lower = text:lower()
    local out, pos = {}, 1
    while true do
      local best
      for _, k in ipairs(keys) do
        local s, e = lower:find(k.pat, pos)
        if s and (not best or s < best.s or (s == best.s and (e > best.e or
            (e == best.e and k.prio < best.k.prio)))) then
          best = { s = s, e = e, k = k }
        end
      end
      if not best then break end
      local k = best.k
      out[#out + 1] = text:sub(pos, best.s - 1)
      local html = '<span class="rb-i" data-ing="' .. k.idx .. '">' .. text:sub(best.s, best.e)
      -- skip the amount when the step already gives one ("2 tbsp oil")
      local before = lower:sub(1, best.s - 1)
      local tail = before:gsub("%s+$", ""):gsub("%a+$", ""):gsub("%s+$", "")
      local has_qty = tail:match("%d$") ~= nil
      for _, f in ipairs(fractions) do
        if tail:sub(-#f) == f then has_qty = true end
      end
      if k.qty ~= "" and not shown[k.idx] and not has_qty then
        html = html .. ' <span class="rb-iq">[' .. esc(k.qty) .. "]</span>"
      end
      shown[k.idx] = true
      out[#out + 1] = html .. "</span>"
      pos = best.e + 1
    end
    out[#out + 1] = text:sub(pos)
    return table.concat(out)
  end

  return function(html)
    if #keys == 0 then return html end
    -- only touch text between tags
    return (html:gsub("()([^<>]+)()", function(s, text, e)
      local prev = html:sub(1, s - 1)
      if prev:match("<[^>]*$") then return nil end
      return mark_text(text)
    end))
  end
end

local function ingredient_li(ing, idx)
  local qty = str(ing.qty)
  local item = to_html(ing.item)
  local note = ing.note and to_html(ing.note) or nil
  local staple = truthy(ing.staple)
  local parts = {}
  if qty and qty ~= "" then
    parts[#parts + 1] = '<span class="rb-q">' .. esc(qty) .. "</span> "
  end
  parts[#parts + 1] = item
  if note and note ~= "" then
    parts[#parts + 1] = ', <span class="rb-ing-note">' .. note .. "</span>"
  end
  local id = "ing-" .. idx
  return string.format(
    '<li data-qty="%s" data-item="%s"%s><label for="%s"><input type="checkbox" id="%s">' ..
    '<span class="rb-txt">%s</span>%s</label></li>',
    esc(qty or ""), esc(str(ing.item) or ""), staple and ' data-staple="true"' or "",
    id, id, table.concat(parts), staple and '<span class="rb-staple">staple</span>' or "")
end

local function ingredients_html(list)
  local out, idx = {}, 0
  local function render_items(items)
    out[#out + 1] = '<ul class="rb-ing">'
    for _, ing in ipairs(items) do
      idx = idx + 1
      out[#out + 1] = ingredient_li(ing, idx)
    end
    out[#out + 1] = "</ul>"
  end
  local flat = {}
  for _, entry in ipairs(list) do
    if entry.group ~= nil and entry.items ~= nil then
      if #flat > 0 then render_items(flat); flat = {} end
      out[#out + 1] = '<p class="rb-group">' .. esc(str(entry.group)) .. "</p>"
      render_items(entry.items)
    else
      flat[#flat + 1] = entry
    end
  end
  if #flat > 0 then render_items(flat) end
  return table.concat(out, "\n")
end

-- ---------- Shopping list ----------
-- The "Shopping list" tab splits the ingredients in two: what to buy (protein
-- first) and staples we probably have on hand. `staple: true` / `staple: false`
-- on an ingredient always wins; otherwise the item text is matched against the
-- word lists below. `protein: true` forces an item to the top.

local function has_word(s, w)
  return s:find("%f[%w]" .. w:gsub("[%^%$%(%)%%%.%[%]%*%+%-%?]", "%%%0") .. "%f[^%w]") ~= nil
end
local function has_any(s, list)
  for _, w in ipairs(list) do if has_word(s, w) then return true end end
  return false
end

local pantry_words = {
  "salt", "black pepper", "peppercorns", "sugar", "flour", "butter", "garlic",
  "oil", "vinegar", "baking soda", "baking powder", "cornstarch", "vanilla",
  "water", "eggs", "egg", "honey", "soy sauce", "hot sauce",
  "red pepper flakes", "crushed red pepper", "chili flakes", "chile flakes",
  "cumin", "paprika", "cinnamon", "nutmeg", "chili powder", "cayenne",
  "oregano", "bay leaf", "bay leaves", "garlic powder", "onion powder",
}
local not_pantry = { "bell pepper", "peanut butter", "sugar snap" }

local protein_words = {
  "chicken", "beef", "steak", "pork", "bacon", "ham", "prosciutto", "pancetta",
  "sausage", "sausages", "chorizo", "turkey", "lamb", "veal", "duck",
  "ground meat", "meatballs", "salmon", "tuna", "cod", "halibut", "fish",
  "shrimp", "prawns", "scallops", "mussels", "clams", "crab", "lobster",
  "tofu", "tempeh", "beans", "chickpeas", "lentils",
}
local not_protein = { "broth", "stock", "bouillon", "green beans", "string beans" }

local function is_staple(ing, name)
  if ing.staple ~= nil then return truthy(ing.staple) end
  name = name:gsub("%-", " ") -- "red-pepper flakes"
  if name == "pepper" then return true end
  -- any chicken broth or stock, also "chicken or vegetable stock"
  if has_word(name, "chicken") and has_any(name, { "broth", "stock" }) then return true end
  return has_any(name, pantry_words) and not has_any(name, not_pantry)
end

local function is_protein(ing, name)
  if ing.protein ~= nil then return truthy(ing.protein) end
  return has_any(name, protein_words) and not has_any(name, not_protein)
end

-- Groups named like "Filling (pick one combo)" hold alternatives; they get
-- their own block so they don't all end up on the grocery list.
local function is_choice_group(name)
  name = name:lower()
  return name:find("pick one") or name:find("choose one") or name:find("optional")
end

local function shop_li(ing, tag)
  local qty = str(ing.qty)
  local item = str(ing.item) or ""
  local line = (qty and qty ~= "") and (qty .. " " .. item) or item
  local out = '<li data-line="' .. esc(line) .. '">'
  if qty and qty ~= "" then out = out .. '<span class="rb-q">' .. esc(qty) .. "</span> " end
  out = out .. esc(item)
  if tag then out = out .. '<span class="rb-tag">' .. tag .. "</span>" end
  return out .. "</li>"
end

local function shopping_html(list)
  local protein, other, staples, choices = {}, {}, {}, {}
  local function sort(ing, choice_group)
    local name = (str(ing.item) or ""):lower()
    if is_staple(ing, name) then
      staples[#staples + 1] = shop_li(ing)
    elseif choice_group then
      local c = choices[#choices]
      c.items[#c.items + 1] = shop_li(ing)
    elseif is_protein(ing, name) then
      protein[#protein + 1] = shop_li(ing, "protein")
    else
      other[#other + 1] = shop_li(ing)
    end
  end
  for _, entry in ipairs(list or {}) do
    if entry.group ~= nil and entry.items ~= nil then
      local gname = str(entry.group) or ""
      local choice = is_choice_group(gname)
      if choice then choices[#choices + 1] = { name = gname, items = {} } end
      for _, ing in ipairs(entry.items) do sort(ing, choice) end
    else
      sort(entry, false)
    end
  end

  local h = {}
  local function add(s) h[#h + 1] = s end
  local buy = {}
  for _, li in ipairs(protein) do buy[#buy + 1] = li end
  for _, li in ipairs(other) do buy[#buy + 1] = li end
  add('<section class="rb-sec rb-shop-buy" aria-label="To buy">')
  add('<h2>To buy <button type="button" class="rb-copy" data-copy=".rb-shop-buy">Copy list</button></h2>')
  if #buy > 0 then
    add('<ul class="rb-shop">' .. table.concat(buy, "\n") .. "</ul>")
  else
    add('<p class="rb-shop-empty">Nothing to buy beyond staples.</p>')
  end
  add("</section>")
  for _, c in ipairs(choices) do
    if #c.items > 0 then
      add('<section class="rb-sec rb-shop-choice" aria-label="' .. esc(c.name) .. '">')
      add("<h2>" .. esc(c.name) .. "</h2>")
      add('<ul class="rb-shop">' .. table.concat(c.items, "\n") .. "</ul></section>")
    end
  end
  if #staples > 0 then
    add('<section class="rb-sec rb-shop-staples" aria-label="Staples">')
    add("<h2>Staples <small>probably on hand</small></h2>")
    add('<ul class="rb-shop rb-shop-muted">' .. table.concat(staples, "\n") .. "</ul></section>")
  end
  return table.concat(h, "\n")
end

-- ---------- Visual tab ----------
-- `visual: visual.html` names a file in the recipe's folder that holds the
-- line drawings (inline SVG, so they follow light and dark mode).
local function visual_html(name)
  local dir = pandoc.path.directory(quarto.doc.input_file)
  local path = pandoc.path.join({ dir, name })
  local f = io.open(path, "r")
  if not f then error("visual recipe file not found: " .. path) end
  local html = f:read("*a")
  f:close()
  return html
end

-- ---------- Comments ----------
-- comments.json in the recipe's folder: [{ "date": ISO time, "text": "..." }].
-- The page (assets/comments-js.html) draws the list, adds newer comments from
-- GitHub, and saves new ones back to that file.
local function comments_html()
  local dir = pandoc.path.directory(quarto.doc.input_file)
  local json = "[]"
  local f = io.open(pandoc.path.join({ dir, "comments.json" }), "r")
  if f then
    json = f:read("*a"):gsub("<", "\\u003c")
    f:close()
  end
  return '<section class="rb-sec rb-comments" aria-label="Comments" data-file="recipes/'
    .. esc(pandoc.path.filename(dir)) .. '/comments.json">'
    .. '<script type="application/json" class="rb-comments-data">' .. json .. "</script></section>"
end

function Pandoc(doc)
  local m = doc.meta
  if m.ingredients == nil and m.steps == nil then return doc end

  local h = {}
  local function add(s) h[#h + 1] = s end

  add('<article class="rb-recipe">')
  add('<div class="rb-top' .. (m.image and ' has-photo' or '') .. '"><div class="rb-head">')
  add('<h1 class="rb-title">' .. esc(str(m.title)) .. "</h1>")

  local meta = {}
  if m.time then meta[#meta + 1] = '<span class="rb-num">' .. esc(str(m.time)) .. "</span>" end
  if m.servings then
    local s = str(m.servings)
    if s:match("^%d+$") then s = "Serves " .. s end
    meta[#meta + 1] = "<span>" .. esc(s) .. "</span>"
  end
  if m.categories then
    local cats = {}
    for _, c in ipairs(m.categories) do cats[#cats + 1] = esc(str(c)) end
    if #cats > 0 then meta[#meta + 1] = "<span>" .. table.concat(cats, " · ") .. "</span>" end
  end
  if m.source and m.source.url then
    local name = m.source.name and str(m.source.name) or "Original recipe"
    meta[#meta + 1] = '<a href="' .. esc(str(m.source.url)) .. '" target="_blank" rel="noopener">' .. esc(name) .. " ↗</a>"
  elseif m.source and m.source.name then
    meta[#meta + 1] = "<span>" .. esc(str(m.source.name)) .. "</span>"
  end
  if m.source and m.source.pinterest then
    meta[#meta + 1] = '<a href="' .. esc(str(m.source.pinterest)) .. '" target="_blank" rel="noopener">Pinterest ↗</a>'
  end
  if #meta > 0 then add('<div class="rb-meta">' .. table.concat(meta, "") .. "</div>") end
  add('<button type="button" class="rb-wake" aria-pressed="false" hidden><i></i>Keep screen on</button>')
  add("</div>")

  if m.image then
    local alt = m["image-alt"] and str(m["image-alt"]) or str(m.title)
    add('<figure class="rb-photo"><img src="' .. esc(str(m.image)) .. '" alt="' .. esc(alt) .. '"></figure>')
  end
  add("</div>")

  add('<div class="rb-tabs" role="tablist" aria-label="Recipe views">')
  add('<button type="button" role="tab" id="rb-tab-recipe" aria-controls="rb-panel-recipe" aria-selected="true">Recipe</button>')
  if m.visual then
    add('<button type="button" role="tab" id="rb-tab-visual" aria-controls="rb-panel-visual" aria-selected="false" tabindex="-1">Visual</button>')
  end
  if m.ingredients then
    add('<button type="button" role="tab" id="rb-tab-shop" aria-controls="rb-panel-shop" aria-selected="false" tabindex="-1">Shopping list</button>')
  end
  add("</div>")
  if m.visual then
    add('<div class="rb-panel rb-panel-visual" id="rb-panel-visual" role="tabpanel" aria-labelledby="rb-tab-visual" hidden>')
    add(visual_html(str(m.visual)))
    add("</div>")
  end
  if m.ingredients then
    add('<div class="rb-panel rb-panel-shop" id="rb-panel-shop" role="tabpanel" aria-labelledby="rb-tab-shop" hidden>')
    add(shopping_html(m.ingredients))
    add("</div>")
  end
  add('<div class="rb-panel" id="rb-panel-recipe" role="tabpanel" aria-labelledby="rb-tab-recipe">')
  add('<div class="rb-body">')
  if m.ingredients then
    add('<section class="rb-sec rb-sec-ing" aria-label="Ingredients">')
    add('<h2>Ingredients <button type="button" class="rb-reset" hidden>Clear checks</button></h2>')
    add(ingredients_html(m.ingredients))
    add("</section>")
  end
  if m.steps then
    add('<section class="rb-sec rb-sec-steps" aria-label="Steps"><h2>Steps</h2><ol class="rb-steps">')
    local mark_ingredients = ingredient_marker(m.ingredients)
    for _, step in ipairs(m.steps) do
      add("<li><span>" .. mark_times(mark_ingredients(to_html(step))) .. "</span></li>")
    end
    add("</ol></section>")
  end
  add("</div>")

  local blocks = { pandoc.RawBlock("html", table.concat(h, "\n")) }
  -- Quarto adds its own hidden divs (navbar and page metadata: ids "quarto-..." or a UUID)
  -- to the body. Keep them out of Notes so a recipe without notes has no Notes box.
  local notes, quarto_divs = {}, {}
  for _, b in ipairs(doc.blocks) do
    if b.t == "Div" and (b.identifier:match("^quarto%-") or b.identifier:match("^%x+%-%x+%-%x+%-%x+%-%x+$")) then
      quarto_divs[#quarto_divs + 1] = b
    else
      notes[#notes + 1] = b
    end
  end
  if #notes > 0 then
    blocks[#blocks + 1] = pandoc.RawBlock("html", '<section class="rb-sec rb-sec-notes" aria-label="Notes"><h2>Notes</h2><div class="rb-notes">')
    for _, b in ipairs(notes) do blocks[#blocks + 1] = b end
    blocks[#blocks + 1] = pandoc.RawBlock("html", "</div></section>")
  end
  for _, b in ipairs(quarto_divs) do blocks[#blocks + 1] = b end
  blocks[#blocks + 1] = pandoc.RawBlock("html", "</div>") -- closes the recipe panel
  -- Below the panels, so it shows under every tab
  blocks[#blocks + 1] = pandoc.RawBlock("html", comments_html() .. "\n</article>")

  doc.blocks = blocks
  return doc
end
