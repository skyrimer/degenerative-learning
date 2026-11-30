# Degenerative Learning

A focused YouTube library for language models, reinforcement learning, agent engineering, ML systems, and mathematical foundations.

Features include topic filters, custom interests, video durations, watch later, playback history, resume positions, and an Android launcher icon.

## Run locally

Use Node.js 22 or later.

```sh
npm ci
npm test
npm run dev
```

Open http://localhost:4173/degenerative-learning/.

## GitHub Pages

The site contains static files. GitHub Actions builds and deploys it after pushes to `main`.

The same workflow checks trusted YouTube channel feeds on pushes and every six hours. You can also run **Deploy GitHub Pages** manually from **Actions**.

GitHub schedules can be delayed. GitHub can disable schedules after 60 days without repository activity. Check **Actions** if the displayed channel-check time stops changing.

The browser's **Refresh** button reloads the latest published snapshot. It does not start a GitHub Actions run.

```sh
npm run refresh
npm run build
```

`refresh` fetches public uploads and duration metadata. `build` copies the application and metadata into `dist/`.

If every channel fails, the refresh exits with an error and does not replace the published site. If a duration cannot be refreshed, the previous verified value is retained. Unknown durations display as unavailable.

Channel feeds contain limited recent uploads. Discovery accepts videos published within two years. Selected foundational videos can be older.

## Android installation

Open the site in Android Chrome. Use the browser menu to install it or add it to the Home Screen. Installed launches use standalone display mode.

Video playback requires internet access. The application does not download YouTube videos.

## Personal data

Interests, watch later, and hidden videos stay in browser local storage. They are not uploaded to GitHub.

Watch history also stays local until you choose **History sync → Sign in with GitHub**. Use the same GitHub account on each device.

Signed-in history and resume positions are stored in Supabase, with owner-only database policies. Discovered-video details accompany history so another device can display the video.

Existing guest history merges into the account when you sign in. Older guest records cannot replace newer account progress. Signing out restores guest history. Account caches and pending offline updates remain in that browser for the next sign-in.

Playback saves locally every five seconds. Pending changes sync automatically. Opening a video, returning to the app, or selecting **Sync now** checks cloud history.

The latest activity timestamp wins for each field. A newer rewind replaces an older, further playback position. Keep device clocks set automatically.

A different website origin has separate local storage. History from the previous hosted site does not transfer automatically.

## Configure history sync

The frontend remains on GitHub Pages. Supabase supplies GitHub sign-in and private database storage.

1. Create a Supabase Free project.
2. Apply both SQL migrations in `supabase/migrations/`, in filename order.
3. Create a GitHub OAuth app. Set its homepage to the published app URL and its redirect URI to `https://YOUR_PROJECT.supabase.co/auth/v1/callback`.
4. Enable the GitHub provider in Supabase. Enter the OAuth client ID and secret there.
5. Set the Supabase Site URL and allowed redirect URL to the published app URL, including its trailing slash.
6. Add repository variables `SUPABASE_URL` and `SUPABASE_PUBLISHABLE_KEY` under **Settings → Secrets and variables → Actions → Variables**.
7. Push to `main` or run the deployment workflow.

Use a modern `sb_publishable_...` key. The build rejects secret and service-role keys. OAuth client secrets belong only in Supabase.

For local development, put the two public configuration values in an ignored `.env.local` file. Add the local app URL to Supabase's allowed redirects.

```text
SUPABASE_URL=https://YOUR_PROJECT.supabase.co
SUPABASE_PUBLISHABLE_KEY=sb_publishable_...
```

Without these values, videos and local history work, but sign-in is disabled.

`supabase/tests/watch_history.sql` checks the deployed merge function and access policies. Run it with an administrative SQL connection. Its temporary users and data are rolled back.

## Sources

The catalog includes technical creators, university lectures, and official research channels. ETH course pages are linked under **Interests → Video sources**.

New channel uploads are filtered by topic and are not individually reviewed. Some ETH recordings require Moodle or open in the ETH Video Portal.
