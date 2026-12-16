# `dotplan-site`

Static Astro landing page, one-liner installer (`/install.sh`), raw format spec (`/format.txt`), and agent runbook (`/llms.txt`) for [`dotplan`](https://github.com/iJustinCabral/dotplan).

## Local Development

```bash
npm install
npm run dev
```

## Joining the Live `.plan` Directory

Hosting a public `dotplan serve` instance? Open a PR adding an entry to [`public/directory.json`](public/directory.json):

```json
{
  "handle": "alice",
  "name": "Alice (Workshop)",
  "ssh": "ssh alice@plan.example.com",
  "plan_url": "https://example.com/plan.txt",
  "site": "https://example.com",
  "tagline": "Short one-liner about what you build."
}
```

## Static Production Build (DigitalOcean App Platform)

- **Build command:** `npm run build`
- **Output directory:** `dist`

```bash
npm run build
npm run preview
```
