# DC Trans Guide: deploy checklist

## Updating an app that's already live

1. In GitHub, replace the repo's files with this version's files (upload all of them; GitHub keeps history). The repo's top level must show `Dockerfile`, `package.json`, `src/`, `seed/`.
2. Railway rebuilds on its own. Variables stay as they are. Make sure `PORT=8791` is set (the app and Railway's domain must agree on the port).
3. In the deploy logs, look for `Patch 2026-12-05-venues applied: { merged: 13, text: 9, filled: … }`. It runs once: it merges duplicate venues, turns routes like "Fort Totten Metro to Union Market" into plain location text, and fills in addresses, websites and Instagram links that were blank. It never overwrites anything typed in the app.
4. New column `website` on venues is added on boot. Nothing else to do.

## First-time setup

About 30 minutes. Have open: GitHub, Railway, your password manager.

**Cost:** Railway Hobby is $5/month and includes $5 of usage. Slide rendering is the heavy part; expect $5–10/month. GitHub private repos are free. Every library and font in the app is free and open-licensed.

1. **GitHub.** New **private** repository, e.g. `dc-trans-guide`. Best long-term: create it under a DCTE GitHub organization with you as admin, so DCTE owns it. Upload this folder's contents (not `node_modules`, not `data`).
   - `seed/seed.json` holds the standardized event list (public events plus DCTE's venue access notes). Keep the repo private.
2. **Railway.** New Project → Deploy from GitHub repo → pick it. It builds from the Dockerfile.
   - Add a **Volume** with mount path exactly **`/data`**. Turn on the volume's backups.
   - Keep **1 replica** (one SQLite database on one volume).
3. **Variables** (copy from `.env.example`). Put the two secrets in your password manager *first*:
   - `GUIDE_SECRET`: `openssl rand -base64 48`. Never change it.
   - `GUIDE_BACKUP_KEY`: a different long passphrase.
   - `GUIDE_PUBLIC_URL`: the address from step 4.
   - `GUIDE_ADMIN_EMAIL`, `GUIDE_ADMIN_NAME`, `GUIDE_ADMIN_PASSWORD` (12+ characters): creates you on first boot. **Delete the password variable after you sign in.**
4. **Domain.** Settings → Networking → Generate Domain, or add your own subdomain (a DNS change at your registrar).
5. **First boot** loads the events, recurring events, venues, organizers and review list from `seed/seed.json` automatically. Sign in at `/login`.
6. **Gmail (optional).** Settings → Email shows the exact redirect URI to use and flags any mismatch. Google Cloud console → new project → enable **Gmail API** → OAuth consent screen with scopes `openid`, `email`, `gmail.send` → OAuth client (Web) with that redirect URI. Put the ID and secret in `GOOGLE_CLIENT_ID` / `GOOGLE_CLIENT_SECRET`, set `GOOGLE_REDIRECT_URI` to the same URI, redeploy, then Settings → Connect Gmail **while on your GUIDE_PUBLIC_URL address**, signed into the Gmail that matches your admin email. Until then, Team shows each invite link for you to send yourself.
   - Personal @gmail.com: the consent screen must be "External" in testing mode with you added as a test user; Google expires those connections after about a week. A Workspace address set to "Internal" doesn't expire.
7. **Test it on yourself.** Team → invite yourself with your own phone. Open the link in a private window, enter the number, add an event, build a roundup, download a draft.
8. **Invite the DCTE volunteers.**

Upgrades: push to GitHub; Railway rebuilds. New tables are created on boot. Data on the volume is untouched.

## Security notes
- One admin (email + password). 5 wrong tries in 15 minutes locks sign-in. 12-hour sessions. You chose no authenticator app; `GUIDE_SECRET` and a strong password are the whole lock, so use your password manager.
- Volunteers: private link + phone number. Phone numbers are stored encrypted. 5 wrong numbers lock the link. Switching someone off ends their sessions and links immediately.
- Share links and the calendar feed show public information only. Share links expire after 90 days and can be revoked; the feed link can be replaced in Settings.
- Map tiles load from CARTO, which sees the viewer's IP address. Address lookups go from the server to OpenStreetMap's Nominatim (venue names only, one a second). Everything else (scripts, fonts, libraries) is served by this app.
- **Keep the repo private.** `seed/seed.json` is DCTE's working data (vetted source list, venue access notes, past events).
