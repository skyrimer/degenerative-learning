# Degenerative Learning

A focused YouTube library for language models, reinforcement learning, agent engineering, ML systems, and mathematical foundations.

Features include topic filters, custom interests, video durations, watch later, playback history, resume positions, and an Android launcher icon.

## Run locally

Use Node.js 22 or later. No npm packages or API keys are required.

```sh
npm test
npm run dev
```

Open http://localhost:4173/degenerative-learning/.

## GitHub Pages

The site contains static files. GitHub Actions builds and deploys it after pushes to `main`.

The same workflow checks trusted YouTube channel feeds every six hours. You can also run **Deploy GitHub Pages** manually from **Actions**.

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

Interests, watch later, hidden videos, and playback history stay in browser local storage. They are not uploaded to GitHub.

A different website origin has separate local storage. History from the previous hosted site does not transfer automatically.

## Sources

The catalog includes technical creators, university lectures, and official research channels. ETH course pages are linked under **Interests → Video sources**.

New channel uploads are filtered by topic and are not individually reviewed. Some ETH recordings require Moodle or open in the ETH Video Portal.
