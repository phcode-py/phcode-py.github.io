# Agent guidelines

Personal website of Philipp Reinhardt (preinhardt.com). Jekyll on GitHub Pages,
built from `main`. See `README.md` for writing posts and previewing.

## Visual language

The site is plain and Wikipedia-like. Every page, including standalone pages
such as galleries, must look like it belongs to it.

- **Layout.** Use `_layouts/default.html` (posts: `post.html`). Do not build
  standalone HTML pages with their own masthead, fonts or colour scheme. For
  wide figures set `wide: true`; for page-specific CSS set `stylesheet:` in the
  front matter and build on the variables in `assets/css/site.css`.
- **Colours.** Only the variables in `site.css`: text `#202122`, muted
  `#54595d`, links `#36c`, rules `#a2a9b1`, light rules `#eaecf0`, code and
  panel background `#f8f9fa`. White background. No tinted panels, badges,
  gradients, shadows or accent colours beyond these.
- **Type.** Body and UI: Helvetica/Arial. Georgia (serif, weight 400, with a
  grey rule underneath) is reserved for `h1` and `h2`. `h3` and smaller headings
  are bold sans-serif. No other fonts, no web fonts, no all-caps labels, no
  letter-spaced eyebrows.
- **Links.** Blue, no underline until hover. No button styling.
- **Breadcrumbs.** Pages below a post start with the post's eyebrow pattern:
  `Philipp Reinhardt / Blog / <post> / <page>`.
- **Tables.** Full width of the reading column, bold sans header with a grey
  rule, light rules between rows, tabular numbers, numeric columns right-aligned
  (`---:` in Markdown). No outer cell padding, no zebra stripes, no boxes.
- **Figures.** Thin `#dce1e5` borders, muted captions in `.875rem`. Images keep
  descriptive alt text.
- **Prose** is justified with hyphenation; keep text in `.reading-column`
  (about 44rem) on wide pages.
- **Scripts.** The home page has no JavaScript. Use JS only where a page needs
  interaction, and load nothing from external hosts.

## Wording

- Do not invent names, brands or titles (e.g. naming the experiment a
  "benchmark" product). Refer to things as the article does: "the dataset of
  200 questions", "the article", "the gallery".
- British spelling, plain sentences, no marketing tone.

## Checking changes

- Preview locally (`bundle exec jekyll serve`) and look at the affected pages on
  desktop and narrow widths before committing.
- Changes go directly to `main`; commit only when asked.
