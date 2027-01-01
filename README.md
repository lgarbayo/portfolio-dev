# Luis Garbayo — Portfolio

> Software & AI engineering, healthcare technology, and a playable portfolio.

[Visit lgarbayo.com](https://lgarbayo.com) · [Blog](https://lgarbayo.com/en/blog/) · [Medium](https://medium.com/@lugarbayo)

![Cover: LUIS GARBAYO in big hand-cut letters on two lines, white on black, with a small ink figure typing at his desk](docs/images/hero.png)

## About

My personal portfolio brings together my work in software and AI, with a particular
interest in healthcare and building technology that improves people's lives.

The site is available in **English, Spanish and Galician**, in a dark and a light theme, and
drawn like ink on paper: black, white and gray, a pixel typeface, and an ink figure who does
the work. Purple belongs to the welcome screen and to the windows inside the game; elsewhere
it only lights up on a few things you point at. A fixed frame holds the page: a header with
my name, the languages, a QR code and the theme switch, and a bottom bar with the current
section, the copyright, a link to this code and the time in Madrid.

Its original 2D game remains available through **Game Mode**, using the same portfolio
content as the main website.

## Website previews

### Cover and contents

A welcome screen types *work in progress...* and, on *Let's see*, plays the intro of my
channel: the figure gets up from his desk and jumps. He lands on the cover, back in his
chair, and the letters of my name shake. The cover lifts like the page of a notebook, by
scrolling or by pulling its corner.

Under it, the contents: one panel per section, plus Game Mode. The figure acts out each one
when you point at it; when nobody does, the panels take turns. The home ends there — every
section is its own page, and my name in the header leads back. So is every window inside them:
each project, job or group of technologies has an address that can be shared, and *back*
closes it.

![Contents, in the light theme: six panels like a comic page, each with the ink figure in a different scene](docs/images/contents.png)

### About, experience and education

Three speech bubbles next to a black and white photo that peeks out of its frame. The figure
runs and jumps from one to the next. Each bubble opens a window with the full list, and each
entry opens another with its tasks, photos and links.

![About: three speech bubbles reading AI, DEV and UNI, with the ink figure standing on one, and a cut-out black and white photo of Luis](docs/images/about.png)

### Projects

A wall of short videos, one per featured project, in black and white. Point at one and it
takes its colors, while the bottom bar says which it is; open it for the video, key points,
stack and links. *More projects* opens the rest, and other activities roll by underneath.

![Projects: a wall of tilted video cards in black and white, one of them in color](docs/images/projects.png)

### Skills

An ink keyboard, drawn as SVG, with the ink figure hopping from key to key. Skills instead of
logos, one row each: how I use AI, what I build and what I do with people. Every key opens the
projects, jobs or articles that show it, each with a line about what was done there. Point at a
key to call the figure over, click or type it to open it, drag to turn the board, and
optionally enable key sounds. The technologies are one list, behind the last link.

![Skills: an ink keyboard with line drawings on its keys —a plug, a microphone, a tooth, a pencil—, the figure standing on one, and the groups underneath](docs/images/skills.png)

### Press and blog

Two panels: in one the figure talks into a microphone, in the other he writes. They open the
press coverage and the articles, with the RSS feed.

![Press and blog: the figure at a microphone on the left and a sheet of paper with a pencil on the right](docs/images/press.png)

<details>
<summary>Contact and mobile</summary>

A line-drawn globe you can turn. The ink figure starts somewhere far away and runs home to
Ourense, the marked point; after that, he goes wherever you point.

![Contact: email, links and résumé on the left, a line-drawn globe on the right, with the figure running home to the point that marks Ourense](docs/images/contact.png)

On phones everything stacks in one column, and the things that react to the cursor take
turns on their own.

<img src="docs/images/hero-mobile.png" alt="Mobile cover: the name on two lines with the ink figure at his desk" width="390" />

</details>

Screenshots are stored in `docs/images/` and show the local production build.

## Motion

- **Between pages:** the ink figure brings the new page in, a different way each time —
  towing it on a rope, pulling it down like a blind, pushing the old one out. It moves the
  browser's own View Transition snapshots (`src/lib/carry.ts`).
- **Between themes:** an eclipse on the switch and, at totality, the figure brings the same
  page in the other theme.
- **On arrival:** section titles type themselves the first time they show.
- **While loading:** late images show a skeleton with a sweep of light, and come in by steps.
  When the next page is late, its layout shows up in pencil and the figure hops across it
  until he can bring the real one (`src/lib/page-loading.ts`).

Everything has a still fallback: with reduced motion or without JavaScript the same content
is there, already drawn in the HTML, without the effects.

## Portfolio sections

1. **Home:** the cover and, underneath, the contents.
2. **About:** who I am, experience and education, with languages, certifications and
   English/Spanish CVs.
3. **Projects:** the wall of featured work, more projects and other activities.
4. **Skills:** the keyboard and the list of technologies.
5. **Press & blog:** coverage in HISTORA, Faro de Vigo, La Voz de Galicia, Atlántico and
   La Región, and the articles. The full index, tag pages and localized RSS feeds live under
   `/blog`, with a link to my articles on Medium.
6. **Contact:** email (click to copy), links, CVs and the globe.

Links to the old one-page site (`/en/#projects`) still land on the right page. Blog pages have
a way back and a breadcrumb, and end with cards to the next place to go. `/links` — where the
QR in the header points — gathers every channel in one list.

## Game Mode

Inspired by the **iconic worlds of Super Mario Bros**, the game features custom-designed
character sprites and four worlds — about, projects, experience and contact — that blend
nostalgia with the portfolio. The game keeps its own colors; the windows each world opens
look like the rest of the site and share its content, with a link to the full section. It
plays with the keyboard or with touch controls, in the three languages.

![Sprite sheet: four frames of a pixel-art character with brown hair and a blue jumper — standing, walking, jumping and facing forward](public/assets/sprites/player.png)

## Tech Stack

**Astro** and **TypeScript** for the site, **Phaser 3** for the game and **GSAP** for the
reveals. The keyboard is SVG and the globe a 2D canvas, both without libraries.
Titles and labels use **Departure Mono**; body text uses **JetBrains Mono**.

Phaser loads only when you open game mode: `npm run build` fails if it ends up in a page's
initial payload.

## Development

```bash
npm install
npm run dev          # local dev server
npm run build        # type check, build, translation coverage, asset and bundle checks
npm run preview      # serve the production build
npm run medium:sync  # refresh the saved copy of the Medium feed
```

The development server defaults to `http://localhost:4321`. Opening `/` selects
the visitor's language and lands on the cover; the name in the header leads back to the
contents, and from there to the cover.

For a quick validation without generating a production build:

```bash
npm run check
npm run coverage:i18n
```

## Structure

```text
src/
  content/      portfolio content as validated collections (one file per entry, per locale)
  data/         a saved copy of the Medium feed, used when Medium does not answer
  i18n/         interface strings (en.json is the contract; es.json and gl.json translate it)
  components/   layout, sections, the header, the bottom bar and page links
  game/         the Phaser game — host.ts is its only entry point
  assets/       the drawings as data: lettering, the figure's poses, the photo outline, the world
  lib/          shared data and client behaviour (sections, transitions, keyboard, globe, game)
public/assets/  committed images, project clips, logos, flags and game assets
docs/images/    website screenshots used in this README
scripts/        build-time checks, the Medium sync and the generators of the lettering, the globe and the QR
```

Adding a project, a job or a blog post means adding a file under `src/content/` — no
component needs editing.

Press articles live in `src/lib/press.ts`. Project selection and order are shared
through `getPortfolioProjects()` in `src/lib/content.ts`, so the website and Game Mode
show the same projects.

## Content and locales

English is the default locale. `/en/`, `/es/` and `/gl/` are all prefixed, and `/` redirects
based on stored preference, then browser language. Content falls back to English when a
translation is missing — blog posts included: they are listed in every locale, labelled as
untranslated, and link to the URL where the article actually exists.

Adding a locale means adding it to `src/i18n/config.ts` (which also holds the BCP-47 tag used
for date formatting), a `src/i18n/<code>.json` dictionary, and one `<slug>.<code>.md` per
content entry. `npm run build` reports what is still missing.

Astro watches content files while `npm run dev` is running. Keep `.astro/` intact:
the development server uses its generated files and content store. Neither `dev`
nor `build` deletes this directory, so a build can run alongside the development server.

## Blog

Articles are Markdown files in `src/content/posts/`, named `<slug>.<locale>.md` like the rest
of the content. Four fields are required — `title`, `description`, `pubDate` and `slug` — and
`draft: true` keeps a post visible in `npm run dev` while hiding it from production, the feed
and the sitemap. An optional `motion` clip (with its `motionAlt`) appears at the top of
the article card and links to the article; it only plays on screen, and never with
reduced motion.

Every locale gets a feed at `/<locale>/rss.xml`. Opening one in a browser shows a readable
page rather than raw XML — that is `public/rss/styles.xsl`, a stylesheet the browser applies
on its own, leaving the file itself untouched for feed readers. The blog half of
Press & blog appears only once a published post exists.

**Medium.** I also publish on [Medium](https://medium.com/@lugarbayo). The blog
links to it, and the links page shows it next to the blog with its article count. The
build reads the Medium RSS feed (`src/lib/medium.ts`); if Medium does not answer, it uses the
copy in `src/data/medium-feed.xml`, which `npm run medium:sync` refreshes.

## Analytics

Google Analytics 4, and it stays off unless you turn it on. The whole thing hangs off one
environment variable:

```bash
PUBLIC_GA_ID=G-XXXXXXXXXX   # Analytics → Admin → Data streams → the web stream
```

Leave it unset — as `.env.example` does — and no tag, no consent banner and no request to
Google survive the build. That is the default for local work and for anyone who clones this.

Two things the default GA setup would get wrong here, both handled in code:

- **Navigation is client-side.** The `ClientRouter` moves between pages with `pushState`, so
  the automatic page view only ever fires once. Page views are sent by hand on
  `astro:page-load`, after the swap, which is the only moment the title is right. Turn off
  *Page changes based on browser history events* in Enhanced Measurement or every navigation
  counts twice.
- **Part of the site isn't a link.** The QR, the CV viewer, game mode, the Skills keyboard —
  none of them change the URL. They send their own events, declared either as `data-track`
  attributes in the markup or as `track()` calls in the module that owns the interaction. The
  windows do have one, so opening a project counts as a page view; closing it doesn't.

Nothing loads from Google until the visitor accepts: no tag, no request, not even the
cookieless pings that consent mode would send. Whoever declines or ignores the notice is not
counted. The three advertising signals stay denied for good and are never asked about.

`src/lib/analytics.ts` has the full reasoning and the event list.

## Generated media

Everything the site serves is committed, so a build only fetches the Medium feed, and it has
a saved copy for when that fails. The drawn pieces have their own scripts:

**Cover lettering** — `scripts/hero/draw_name.py` holds the letters, drawn by hand as
coordinates, wears their edges and vectorizes them with potrace into
`src/assets/hero/name.json`.

**Contact globe** — `scripts/globe/make_world.py` turns Natural Earth's public domain
polygons into the outlines in `src/assets/contact/world.json`, which the browser draws.

**Links QR** — `scripts/make-links-qr.mjs` writes `public/assets/ui/links-qr.svg`.

**Project clips** — short silent loops in `public/assets/projects/clips/`, each with its still
image. `public/assets/projects/sources.json` says where each one comes from.

**Favicon** — the site's little figure running on the spot, with a stop to wave.
`src/lib/favicon.ts` draws and animates it from `src/assets/favicon/poses.json`;
`public/favicon.svg`, `public/favicon.ico` and the four PNG sizes (`-16`, `-32`, `-96` and
`-180`) are its first frame.

## License

MIT — see [LICENSE.md](LICENSE.md).

© 2026 Luis Garbayo Fernández

## Additional Credits

- **Character Sprite**: Custom design by Luis Garbayo Fernández
- **Typeface**: [Departure Mono](https://departuremono.com) by Helena Zhang, SIL Open Font License 1.1
- **Land polygons**: [Natural Earth](https://www.naturalearthdata.com), public domain
- **Game Inspiration**: Super Mario Bros® is a registered trademark of Nintendo Co., Ltd.
  This project is a personal portfolio and is not affiliated with, endorsed by, or connected to Nintendo.
