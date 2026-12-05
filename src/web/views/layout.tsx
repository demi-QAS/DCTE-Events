/** @jsxImportSource hono/jsx */
import type { Child } from 'hono/jsx';
import type { User } from '../auth.js';
import { asset } from '../assets.js';

const Head = (p: { title: string; csrf?: string; styles?: string[] }) => (
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <meta name="robots" content="noindex, nofollow" />
    {p.csrf && <meta name="csrf" content={p.csrf} />}
    <title>{p.title}</title>
    {(p.styles ?? []).map((s) => <link rel="stylesheet" href={asset(s)} />)}
    <link rel="stylesheet" href={asset('guide.css')} />
  </head>
);

export const Waves = () => (
  <div class="shore-waves" aria-hidden="true">
    <svg class="w1" viewBox="0 0 470 150" preserveAspectRatio="none" height="150"><path d="M0 60 C80 25 160 25 240 60 S400 95 470 60 V150 H0Z" fill="#ffffff" /></svg>
    <svg class="w2" viewBox="0 0 470 110" preserveAspectRatio="none" height="110"><path d="M0 40 C70 10 150 10 235 40 S395 70 470 40 V110 H0Z" fill="#5bcefa" /></svg>
  </div>
);

export const Wash = () => (
  <div class="wash" aria-hidden="true">
    <div class="foam"><svg viewBox="0 0 390 80" preserveAspectRatio="none"><path d="M0 46 C65 8 130 8 195 46 S325 84 390 46 V80 H0Z" fill="#ffffff" /></svg><div class="body"></div></div>
    <div class="water"><svg viewBox="0 0 390 80" preserveAspectRatio="none"><path d="M0 40 C70 4 140 4 210 40 S330 76 390 36 V80 H0Z" fill="#5bcefa" /></svg><div class="body"></div></div>
  </div>
);

/** Sign-in and public pages: pink sand, ocean at the bottom. */
export const ShorePage = (p: { title: string; children: Child; waves?: boolean; scripts?: string[]; lang?: string }) => (
  <html lang={p.lang ?? 'en'}>
    <Head title={`${p.title} · DC Trans Guide`} />
    <body>
      <a class="skip" href="#main">Skip to content</a>
      {p.children}
      {p.waves !== false && <Waves />}
      {(p.scripts ?? []).map((s) => <script src={asset(s)} defer></script>)}
    </body>
  </html>
);

export type Flash = { text: string; err?: boolean } | null;

const NAV = [
  ['/events', 'Events'], ['/sources', 'Sources'], ['/roundup', 'Roundup'], ['/recurring', 'Recurring'], ['/venues', 'Venues'], ['/review', 'Review'], ['/shares', 'Share & subscribe'], ['/help', 'Help'],
] as const;

/** The workspace: everyone signed in sees the same tools; the admin also sees Team and Settings. */
export const AppPage = (p: { title: string; user: User; csrf: string; active?: string; flash?: Flash; children: Child; scripts?: string[]; styles?: string[]; wide?: boolean; reviewCount?: number }) => (
  <html lang="en">
    <Head title={`${p.title} · DC Trans Guide`} csrf={p.csrf} styles={p.styles} />
    <body class="admin">
      <a class="skip" href="#main">Skip to content</a>
      <nav class="anav" aria-label="Main">
        <a class="brand" href="/events">DC Trans Guide<small>DC TRANS EXPANSIVE</small></a>
        {NAV.map(([href, label]) => <a href={href} aria-current={p.active === href ? 'page' : undefined}>{label}{href === '/review' && p.reviewCount ? <span class="count">{p.reviewCount}</span> : null}</a>)}
        {p.user.kind === 'admin' && <><a href="/team" aria-current={p.active === '/team' ? 'page' : undefined}>Team</a><a href="/settings" aria-current={p.active === '/settings' ? 'page' : undefined}>Settings</a></>}
        <form method="post" action="/logout"><input type="hidden" name="_csrf" value={p.csrf} /><button title={`Signed in as ${p.user.name}`}>Sign out</button></form>
      </nav>
      <main id="main" class={`amain${p.wide ? ' wide' : ''}`}>
        {p.flash && <div class={`flash${p.flash.err ? ' err' : ''}`} role={p.flash.err ? 'alert' : 'status'}>{p.flash.text}</div>}
        {p.children}
      </main>
      <footer class="afoot">DC Trans Guide · built on The People's 990 Community Reports · Emoji graphics by Twemoji (CC-BY 4.0)</footer>
      <script src={asset('common.js')} defer></script>
      {(p.scripts ?? []).map((s) => <script src={asset(s)} defer></script>)}
    </body>
  </html>
);

export const Csrf = (p: { v: string }) => <input type="hidden" name="_csrf" value={p.v} />;

/** Data for page scripts, as JSON the browser reads but never runs. */
export const Data = (p: { id: string; value: unknown }) => (
  <script type="application/json" id={p.id} dangerouslySetInnerHTML={{ __html: JSON.stringify(p.value).replace(/</g, '\\u003c') }}></script>
);
