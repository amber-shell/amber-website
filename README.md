# AmberShell - documentation website

User and developer documentation of AmberShell (VitePress). Russian at the root, English under `/en/`.

```powershell
npm ci
npm run build      # builds into .vitepress/dist and checks internal links
npm run preview    # view the built site
```

`npm run dev` (live preview) uses the dev server of VitePress 1.x, which has known vulnerabilities in the local dev
server only (not in the built static site): run it only while editing.

`DOCS_BASE` - the site path on the host (for example `/docs/`), the root by default.
