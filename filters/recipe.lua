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
  if #meta > 0 then add('<div class="rb-meta">' .. table.concat(meta, "") .. "</div>") end
  add('<button type="button" class="rb-wake" aria-pressed="false" hidden><i></i>Keep screen on</button>')
  add("</div>")

  if m.image then
    local alt = m["image-alt"] and str(m["image-alt"]) or str(m.title)
    add('<figure class="rb-photo"><img src="' .. esc(str(m.image)) .. '" alt="' .. esc(alt) .. '"></figure>')
  end
  add("</div>")

  add('<div class="rb-body">')
  if m.ingredients then
    add('<section class="rb-sec rb-sec-ing" aria-label="Ingredients">')
    add('<h2>Ingredients <button type="button" class="rb-reset" hidden>Clear checks</button></h2>')
    add(ingredients_html(m.ingredients))
    add("</section>")
  end
  if m.steps then
    add('<section class="rb-sec rb-sec-steps" aria-label="Steps"><h2>Steps</h2><ol class="rb-steps">')
    for _, step in ipairs(m.steps) do
      add("<li><span>" .. mark_times(to_html(step)) .. "</span></li>")
    end
    add("</ol></section>")
  end
  add("</div>")

  local blocks = { pandoc.RawBlock("html", table.concat(h, "\n")) }
  if #doc.blocks > 0 then
    blocks[#blocks + 1] = pandoc.RawBlock("html", '<section class="rb-sec rb-sec-notes" aria-label="Notes"><h2>Notes</h2><div class="rb-notes">')
    for _, b in ipairs(doc.blocks) do blocks[#blocks + 1] = b end
    blocks[#blocks + 1] = pandoc.RawBlock("html", "</div></section>")
  end
  blocks[#blocks + 1] = pandoc.RawBlock("html", "</article>")

  doc.blocks = blocks
  return doc
end
