# DC Trans Guide

DC Trans Expansive's events workspace: the events list, the calendar, venues with access info, and the weekly
Instagram roundup ("DC Trans Guide"), built as slides you can download. Forked from The People's 990 Community
Reports (server, sign-in, security, backups, The Tide), with Stomping Grounds' venue data and map.

## What it does

- **Events**: a spreadsheet-style list you edit in place (Tabulator) and a calendar (FullCalendar). Add events through The Tide: six short waves with a live slide preview.
- **Recurring events**: "1st Tuesday", "Last Saturday", "every Wednesday", "2nd and 4th Sunday". They fill themselves into the calendar and the roundup list. "Always include" is the old *Include X* column.
- **Venues**: access info lives once per venue and fills into every event there. "Never mark accessible" locks ♿ off (As You Are). Map of every venue.
- **Roundup**: pick the week (Thursday to Wednesday), tick recurring and one-off events, add a line for this week, reorder. The Tips & Tricks rules are checked as you go. The mix meter counts DCTE's priority list. Pick a People's 990 theme or upload a photo, English or Spanish. Download a zip: Instagram PNGs (1080 × 1350), Stories (1080 × 1920), a print PDF, the caption and alt text. A day with nothing picked comes out as a blank day slide (or hidden, your choice).
- **Share & subscribe**: tick events and get a read-only link with Add to Google Calendar buttons, a .ics file and a CSV (which Google Sheets can pull live with `=IMPORTDATA()`). One calendar subscribe link for the whole guide.
- **Sources**: DCTE's "Places to Check" as a weekly checklist. Ticks reset every roundup week; everyone sees who checked what. "Only ones to check today" for places with a set day.
- **Review**: everything the import couldn't decide on its own.
- **Venue addresses and links**: each venue has an address, website and Instagram. "Suggest addresses" asks OpenStreetMap for the most-used venues with no address; you tick the right ones. Share pages link venue names to their site and add a directions link.
- **Home and Help** (public): what the guide is, the accessibility key, how organizers get listed, and the weekly workflow step by step. English and Spanish.
- **Accessibility**: labeled forms, skip links, keyboard-friendly checklists, plain-table views of every list (`/simple/events`, `/simple/recurring`, `/simple/venues`), alt text for every slide. Checked with axe-core (WCAG 2.2 AA rules): every page we wrote passes. The spreadsheet-style lists (Tabulator) and calendar (FullCalendar) have known ARIA gaps in those libraries, which is why the simple tables exist.

## Who can do what

| | Admin (one) | Volunteers |
|---|---|---|
| Sign in | email + password | private link + phone number |
| Events, recurring, venues, roundup, exports, share links | ✓ | ✓ |
| Invite or switch off people, delete records, settings | ✓ | |

## Run it on your computer

Node.js 22 or later.

```bash
npm install
npm run seed -- "Your Name" you@example.com      # the one admin; asks for a 12+ character password
npm run import -- seed/seed.json                  # loads the standardized workbook's data
npm start                                         # http://127.0.0.1:8791/login
npm test                                          # end to end on a throwaway database
npm run typecheck
```

## Deploy

See **DEPLOY.md**. Railway, from a private GitHub repo, with a volume at `/data`.

## Where things live

- `src/domain/format.ts`: how an event reads on a slide, both languages. All fixed slide words are in `COPY`.
- `src/domain/roundups.ts`: weekly selection, the Tips & Tricks checks, the mix meter.
- `src/domain/items.ts`: recurring rules → dated items.
- `src/render/slides.ts`: themes and slide layouts (Satori + resvg, no browser).
- `src/domain/shares.ts`: share links, the subscribe feed, .ics, Google Calendar links, CSV.
- `src/domain/geocode.ts`: address suggestions (OpenStreetMap Nominatim).
- `src/cli/patches.ts` + `seed/patches/`: one-time data fixes for a live database. Each runs once and only fills blanks.
- `src/web/home.tsx`: the public home page and Help (all copy, both languages, lives here).

## Credits and licenses

Libraries: Hono, Tabulator (MIT), FullCalendar (MIT), Leaflet (BSD-2), Satori and resvg-js (MPL-2.0), pdf-lib (MIT), fflate (MIT).
Fonts (OFL): Inter, Fraunces, DM Mono, Lilita One. Emoji: Twemoji (code MIT, graphics CC-BY 4.0, credited in the app footer). Map tiles: © OpenStreetMap contributors © CARTO.
