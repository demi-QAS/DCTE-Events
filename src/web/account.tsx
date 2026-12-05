/** @jsxImportSource hono/jsx */
// Signing in (admin and members), the Team page (invite volunteers) and Settings. Admin-only pages say so.

import { Hono, type Context } from 'hono';
import { ShorePage, AppPage, Csrf, type Flash } from './views/layout.js';
import { requireUser, createSession, destroySession, verifyPassword, hashPassword, passwordProblem, throttled, noteFailure, clearFailures, actorOf } from './auth.js';
import { getDb, audit } from '../db/store.js';
import { phonesMatch } from '../security/crypto.js';
import { listMembers, createMember, issueLink, checkLink, notePhoneFailure, setMemberActive, getMember, LINK_DAYS, MemberError } from '../domain/members.js';
import { sendAs, templates, publicUrl, googleConfigured, googleAuthorizeUrl, connectGmail, disconnectGmail } from '../email/gmail.js';
import { feedToken, rotateFeedToken } from '../domain/shares.js';
import { listBackups, backupKeyProblem } from '../backup.js';
import { randomBytes } from 'node:crypto';
import { getCookie, setCookie, deleteCookie } from 'hono/cookie';

export const account = new Hono();
const P = (c: Context, k: string): string => (c.req.param as (k: string) => string | undefined)(k) ?? '';

const ip = (c: Context) => c.req.header('x-forwarded-for')?.split(',')[0].trim() ?? 'local';
const safeNext = (n: string | undefined) => (n && /^\/[a-z0-9/_-]*$/i.test(n) && !n.startsWith('//') ? n : '/events');

// ---------- admin sign-in ----------

const Login = (p: { error?: string; next?: string }) => (
  <ShorePage title="Sign in">
    <main class="gate rise" id="main">
      <div class="kicker">DC TRANS EXPANSIVE · DC TRANS GUIDE</div>
      <h1>Welcome back.</h1>
      {p.error && <div class="alert" role="alert">{p.error}</div>}
      <form method="post" action={`/login${p.next ? `?next=${encodeURIComponent(p.next)}` : ''}`} class="stack">
        <label for="email">Email</label>
        <input id="email" name="email" class="bigin" type="email" autocomplete="username" required />
        <label for="pw">Password</label>
        <input id="pw" name="password" class="bigin" type="password" autocomplete="current-password" required />
        <button class="btn">Sign in</button>
      </form>
      <p class="muted" style="font-size:15px">Volunteers: open the private link from your invite email instead. It asks for your phone number, not a password.</p>
    </main>
  </ShorePage>
);

account.get('/login', (c) => c.html(<Login next={c.req.query('next')} />));
account.post('/login', async (c) => {
  const key = `login|${ip(c)}`;
  if (throttled(key)) return c.html(<Login error="Too many tries. Wait 15 minutes, then try again." />, 429);
  const b = await c.req.parseBody();
  const email = String(b.email ?? '').trim().toLowerCase();
  const u = await (await getDb()).get<{ id: number; pw_hash: string | null; active: number }>("SELECT id, pw_hash, active FROM users WHERE email = ? AND kind = 'admin'", email);
  if (!u || !u.active || !u.pw_hash || !verifyPassword(String(b.password ?? ''), u.pw_hash)) {
    noteFailure(key);
    await audit('system', null, 'login.failed', { email: email.slice(0, 80) });
    return c.html(<Login error="That email and password don't match." next={c.req.query('next')} />, 401);
  }
  clearFailures(key);
  await createSession(c, u.id, 'admin');
  await audit(`user:${u.id}`, null, 'login', null);
  return c.redirect(safeNext(c.req.query('next')));
});

account.post('/logout', requireUser(), async (c) => { await destroySession(c); return c.redirect('/login'); });

// ---------- members: private link + phone ----------

const WHY: Record<string, string> = {
  unknown: "We can't find that link. Check that you copied the whole thing from your email.",
  expired: 'This link has run out. Ask Demi for a fresh one.',
  revoked: 'A newer link was sent, so this one stopped working. Use the most recent email.',
  locked: 'Too many tries with the wrong phone number, so this link is locked. Ask for a fresh one.',
  inactive: 'This account is switched off. Ask Demi if that seems wrong.',
};

const Gate = (p: { token: string; name: string; error?: string }) => (
  <ShorePage title="Welcome">
    <main class="gate rise" id="main">
      <div class="kicker">DC TRANS EXPANSIVE · DC TRANS GUIDE</div>
      <h1>Hi {p.name.split(' ')[0]}. Come on in.</h1>
      <p style="font-size:18px">Enter the phone number Demi has on file for you. That's your key: no password to remember.</p>
      {p.error && <div class="alert" role="alert">{p.error}</div>}
      <form method="post" action={`/join/${p.token}`} class="stack">
        <label for="phone">Your phone number</label>
        <input id="phone" name="phone" class="bigin" type="tel" inputmode="tel" autocomplete="tel" placeholder="(202) 555-0100" required />
        <button class="btn">Wade in</button>
      </form>
      <p class="muted" style="font-size:14px">Your number is stored encrypted and only used to let you in.</p>
    </main>
  </ShorePage>
);

const Closed = (p: { why: string }) => (
  <ShorePage title="Link problem">
    <main class="gate rise" id="main"><div class="kicker">DC TRANS GUIDE</div><h1>That link didn't work</h1><p style="font-size:18px">{WHY[p.why] ?? WHY.unknown}</p></main>
  </ShorePage>
);

account.get('/join/:token', async (c) => {
  const chk = await checkLink(P(c, 'token'));
  if (!chk.ok) return c.html(<Closed why={chk.why} />, 410);
  return c.html(<Gate token={P(c, 'token')} name={chk.member.name} />);
});
account.post('/join/:token', async (c) => {
  const token = P(c, 'token');
  const chk = await checkLink(token);
  if (!chk.ok) return c.html(<Closed why={chk.why} />, 410);
  const key = `join|${ip(c)}`;
  if (throttled(key)) return c.html(<Gate token={token} name={chk.member.name} error="Too many tries from here. Wait 15 minutes." />, 429);
  if (!phonesMatch(chk.member.phone_hash, String((await c.req.parseBody()).phone ?? ''))) {
    noteFailure(key);
    await notePhoneFailure(chk.linkId, chk.member.id);
    const left = 4 - chk.failures;
    return c.html(<Gate token={token} name={chk.member.name} error={left > 0 ? `That number doesn't match the one on file. (${left} ${left === 1 ? 'try' : 'tries'} left.)` : 'That number doesn\'t match, and this link is now locked. Ask for a fresh one.'} />, 401);
  }
  await createSession(c, chk.member.id, 'member');
  await audit(`user:${chk.member.id}`, null, 'member.enter', null);
  return c.redirect('/events');
});

// ---------- team (admin) ----------

const admin = requireUser('admin');
const flashOf = (c: Context): Flash => { const f = c.req.query('ok') ?? c.req.query('err'); return f ? { text: f, err: !!c.req.query('err') } : null; };

account.get('/team', admin, async (c) => {
  const members = await listMembers();
  const fresh = c.req.query('link');
  return c.html(
    <AppPage title="Team" user={c.get('user')} csrf={c.get('csrf')} active="/team" flash={flashOf(c)}>
      <h1>Team</h1>
      <p class="muted">Volunteers sign in with a private link and their phone number. They can add and edit events, build roundups, export and share. Only you can invite people, delete things and change settings.</p>
      {fresh && <div class="linkbox"><b>Their private link (works {LINK_DAYS} days):</b><input readonly value={fresh} aria-label="Private link" /><button class="btn small" data-copy={fresh}>Copy</button></div>}
      <div class="cols">
        <section class="box">
          <h2>People</h2>
          {members.length ? (
            <div class="tablewrap"><table class="list">
              <thead><tr><th>Name</th><th>Email</th><th>Phone</th><th>Last seen</th><th><span class="sr">Actions</span></th></tr></thead>
              <tbody>{members.map((m) => (
                <tr>
                  <td>{m.name}{!m.active && <span class="status archived"> off</span>}</td><td>{m.email ?? '—'}</td><td class="mono">•••• {m.phone_last4}</td><td>{m.last_seen_at?.slice(0, 10) ?? 'never'}</td>
                  <td class="row">
                    <form method="post" action={`/team/${m.id}/link`}><Csrf v={c.get('csrf')} /><button class="btn small ghost">{m.email ? 'Email a fresh link' : 'New link'}</button></form>
                    <form method="post" action={`/team/${m.id}/${m.active ? 'off' : 'on'}`}><Csrf v={c.get('csrf')} /><button class={`btn small ${m.active ? 'danger' : 'ghost'}`}>{m.active ? 'Switch off' : 'Switch on'}</button></form>
                  </td>
                </tr>))}</tbody>
            </table></div>
          ) : <p>No one yet. Invite the DCTE volunteers who make the roundup.</p>}
        </section>
        <section class="box">
          <h2>Invite someone</h2>
          <form method="post" action="/team" class="form">
            <Csrf v={c.get('csrf')} />
            <label>Name<input name="name" required maxlength={120} /></label>
            <label>Phone number<span class="hint">Their key for signing in. Stored encrypted.</span><input name="phone" type="tel" required /></label>
            <label>Email (optional)<span class="hint">If set and Gmail is connected, the invite goes out from your Gmail. Otherwise you'll get the link to send yourself.</span><input name="email" type="email" /></label>
            <button class="btn">Invite</button>
          </form>
        </section>
      </div>
    </AppPage>,
  );
});

async function deliver(c: Context, memberId: number) {
  const m = (await getMember(memberId))!;
  const token = await issueLink(m.id, actorOf(c));
  const link = `${publicUrl(new URL(c.req.url).origin)}/join/${token}`;
  if (m.email) {
    const r = await sendAs(c.get('user').id, { to: m.email, kind: 'invite', ...templates.invite({ from: c.get('user').name, name: m.name.split(' ')[0], link, days: LINK_DAYS }) });
    if (r.status === 'sent') return c.redirect(`/team?ok=${encodeURIComponent(`Invite emailed to ${m.email}.`)}`);
    return c.redirect(`/team?link=${encodeURIComponent(link)}&err=${encodeURIComponent(`Not emailed (${r.why}) Copy the link below and send it yourself.`)}`);
  }
  return c.redirect(`/team?link=${encodeURIComponent(link)}&ok=${encodeURIComponent(`Send ${m.name} this link.`)}`);
}

account.post('/team', admin, async (c) => {
  const b = await c.req.parseBody();
  try {
    const m = await createMember({ name: String(b.name ?? ''), email: String(b.email ?? '') || null, phone: String(b.phone ?? '') }, actorOf(c));
    return deliver(c, m.id);
  } catch (e) {
    if (e instanceof MemberError) return c.redirect(`/team?err=${encodeURIComponent(e.message)}`);
    throw e;
  }
});
account.post('/team/:id/link', admin, async (c) => deliver(c, Number(P(c, 'id'))));
account.post('/team/:id/off', admin, async (c) => { await setMemberActive(Number(P(c, 'id')), false, actorOf(c)); return c.redirect('/team?ok=Switched%20off.%20Their%20sessions%20and%20links%20stopped%20working.'); });
account.post('/team/:id/on', admin, async (c) => { await setMemberActive(Number(P(c, 'id')), true, actorOf(c)); return c.redirect('/team?ok=Switched%20on.%20Send%20them%20a%20fresh%20link.'); });

// ---------- settings (admin) ----------

/** Everything needed to get Gmail working, with the exact values the app expects. */
function GmailBox({ c, me }: { c: Context; me: { email: string; gmail_address: string | null } }) {
  const base = publicUrl(new URL(c.req.url).origin);
  const want = `${base}/settings/google/callback`;
  const have = process.env.GOOGLE_REDIRECT_URI ?? '';
  const missing = ['GOOGLE_CLIENT_ID', 'GOOGLE_CLIENT_SECRET', 'GOOGLE_REDIRECT_URI'].filter((k) => !process.env[k]);
  const onOtherHost = new URL(c.req.url).host !== new URL(base).host;
  return (
    <div class="stack">
      <p>Optional. Without it, the Team page gives you each invite link to send yourself.</p>
      {missing.length > 0 && <p class="notice">Not set up: Railway is missing {missing.join(', ')}.</p>}
      {have && have !== want && <p class="alert">GOOGLE_REDIRECT_URI is <code>{have}</code> but should be <code>{want}</code>. Fix it in Railway and in Google Cloud (Credentials → your OAuth client → Authorized redirect URIs). They must match exactly.</p>}
      {onOtherHost && <p class="alert">You're on {new URL(c.req.url).host}, but GUIDE_PUBLIC_URL says {new URL(base).host}. Open Settings at {base} before connecting, or the sign-in can't finish.</p>}
      <div class="linkbox"><b>Redirect URI to paste into Google Cloud:</b><input readonly value={want} aria-label="Redirect URI" /><button class="btn small" type="button" data-copy={want}>Copy</button></div>
      {missing.length === 0 && (me.gmail_address
        ? <><p>Invites go out from <b>{me.gmail_address}</b>.</p><form method="post" action="/settings/gmail/disconnect"><Csrf v={c.get('csrf')} /><button class="btn small ghost">Disconnect Gmail</button></form></>
        : <form method="post" action="/settings/gmail/connect"><Csrf v={c.get('csrf')} /><p>Google will ask you to sign in. Use <b>{me.email}</b>: the app only accepts the Gmail that matches your admin email.</p><button class="btn small">Connect Gmail</button></form>)}
      <p class="muted">Personal @gmail.com accounts: Google keeps unreviewed apps in "testing", and those connections expire after about a week. A Google Workspace address set to "Internal" doesn't expire. When DCTE's own email is ready, change your admin email to it, then reconnect.</p>
    </div>
  );
}

account.get('/settings', admin, async (c) => {
  const db = await getDb();
  const me = (await db.get<{ email: string; gmail_address: string | null }>('SELECT email, gmail_address FROM users WHERE id = ?', c.get('user').id))!;
  const backups = listBackups();
  const feed = `${publicUrl(new URL(c.req.url).origin)}/cal/${await feedToken()}.ics`;
  return c.html(
    <AppPage title="Settings" user={c.get('user')} csrf={c.get('csrf')} active="/settings" flash={flashOf(c)}>
      <h1>Settings</h1>
      <div class="cols">
        <div class="stack">
          <section class="box">
            <h2>Email</h2>
            <GmailBox c={c} me={me} />
          </section>
          <section class="box">
            <h2>Change password or email</h2>
            <form method="post" action="/settings/account" class="form">
              <Csrf v={c.get('csrf')} />
              <label>Email<input name="email" type="email" value={me.email} required /></label>
              <label>New password (leave blank to keep)<span class="hint">12+ characters. Use your password manager.</span><input name="password" type="password" autocomplete="new-password" /></label>
              <label>Current password<input name="current" type="password" autocomplete="current-password" required /></label>
              <button class="btn small">Save</button>
            </form>
          </section>
        </div>
        <div class="stack">
          <section class="box">
            <h2>Calendar subscribe link</h2>
            <p>Anyone with this link sees approved and posted events in their calendar app. Replace it if it ends up somewhere it shouldn't; the old one stops working.</p>
            <div class="linkbox"><input readonly value={feed} aria-label="Subscribe link" /><button class="btn small" data-copy={feed}>Copy</button></div>
            <form method="post" action="/settings/feed"><Csrf v={c.get('csrf')} /><button class="btn small danger" data-confirm="Replace the subscribe link? Everyone subscribed to the old one stops getting updates.">Replace link</button></form>
          </section>
          <section class="box">
            <h2>Backups</h2>
            {backupKeyProblem() ? <p class="alert">Backups are off: {backupKeyProblem()}.</p> : <p>Encrypted copies of the database every 24 hours. Newest: {backups[0]?.at.toISOString().slice(0, 16).replace('T', ' ') ?? 'none yet'} ({backups.length} kept).</p>}
            <p class="muted">Photos live on the same volume: keep Railway's volume backups on too.</p>
          </section>
        </div>
      </div>
    </AppPage>,
  );
});

account.post('/settings/account', admin, async (c) => {
  const b = await c.req.parseBody();
  const db = await getDb();
  const u = (await db.get<{ pw_hash: string }>('SELECT pw_hash FROM users WHERE id = ?', c.get('user').id))!;
  if (!verifyPassword(String(b.current ?? ''), u.pw_hash)) return c.redirect('/settings?err=Your%20current%20password%20didn%27t%20match.');
  const email = String(b.email ?? '').trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[a-z]{2,}$/i.test(email)) return c.redirect('/settings?err=That%20email%20doesn%27t%20look%20right.');
  const pw = String(b.password ?? '');
  if (pw) {
    const p = passwordProblem(pw);
    if (p) return c.redirect(`/settings?err=${encodeURIComponent(p)}`);
    await db.run('UPDATE users SET pw_hash = ? WHERE id = ?', hashPassword(pw), c.get('user').id);
  }
  await db.run('UPDATE users SET email = ? WHERE id = ?', email, c.get('user').id);
  await audit(actorOf(c), null, 'admin.account', { email_changed: email !== c.get('user').email, password_changed: !!pw });
  return c.redirect('/settings?ok=Saved.');
});

account.post('/settings/feed', admin, async (c) => { await rotateFeedToken(actorOf(c)); return c.redirect('/settings?ok=New%20subscribe%20link%20made.%20Share%20it%20again.'); });

account.post('/settings/gmail/connect', admin, async (c) => {
  const state = randomBytes(18).toString('base64url');
  setCookie(c, 'guide_oauth', state, { httpOnly: true, sameSite: 'Lax', path: '/', maxAge: 600, secure: new URL(c.req.url).protocol === 'https:' });
  return c.redirect(googleAuthorizeUrl(state, c.get('user').email ?? ''));
});
async function googleCallback(c: Context) {
  const state = getCookie(c, 'guide_oauth');
  deleteCookie(c, 'guide_oauth', { path: '/' });
  if (c.req.query('error')) return c.redirect(`/settings?err=${encodeURIComponent(`Google said: ${c.req.query('error')}. Nothing was connected.`)}`);
  if (!state || state !== c.req.query('state')) return c.redirect('/settings?err=That%20Google%20sign-in%20didn%27t%20come%20back%20to%20the%20same%20address%20it%20started%20from.%20Open%20Settings%20at%20your%20GUIDE_PUBLIC_URL%20and%20try%20again.');
  try {
    const email = await connectGmail(c.get('user').id, c.get('user').email ?? '', c.req.query('code') ?? '');
    return c.redirect(`/settings?ok=${encodeURIComponent(`Connected ${email}.`)}`);
  } catch (e) { return c.redirect(`/settings?err=${encodeURIComponent((e as Error).message)}`); }
}
// Both paths work: the second is the one older Community Reports setups used.
account.get('/settings/google/callback', admin, googleCallback);
account.get('/admin/google/callback', admin, googleCallback);
account.post('/settings/gmail/disconnect', admin, async (c) => { await disconnectGmail(c.get('user').id); return c.redirect('/settings?ok=Gmail%20disconnected.'); });
