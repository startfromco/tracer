// What every HTML Export shares (SOURCE.md §12.1): escaping, the page shell and the DESIGN.md styles.

/** The page around an HTML Export's body: no script, nothing loaded, every interpolated value escaped. */
export function exportPage({
  title,
  images = false,
  styles = '',
  host,
  facts,
  notice,
  body,
}: {
  title: string
  /** Whether `data:` images may load, for embedded Snapshots. */
  images?: boolean
  /** CSS added after the shared STYLES. */
  styles?: string
  host: string
  /** Joined with " · " under the host. */
  facts: string[]
  notice: string
  /** Trusted HTML, already escaped. */
  body: string
}): string {
  const csp = `default-src 'none';${images ? ' img-src data:;' : ''} style-src 'unsafe-inline'`
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="${csp}">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(title)}</title>
<style>${STYLES}${styles}</style>
</head>
<body>
<header>
<h1>${esc(host)}</h1>
<p class="muted">${facts.map(esc).join(' · ')}</p>
<p class="notice">${esc(notice)}</p>
</header>
${body}
</body>
</html>
`
}

/** `items` with the pinned ones first, each group keeping its order; `keys` are lower-cased display keys. */
export const pinnedFirst = <T>(items: T[], keys: readonly string[], keyOf: (item: T) => string) => {
  const pinned = (item: T) => keys.includes(keyOf(item).toLowerCase())
  return [...items.filter(pinned), ...items.filter((item) => !pinned(item))]
}

const ESCAPES: Record<string, string> = {
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&#39;',
}
export const esc = (value: string) => value.replace(/[&<>"']/g, (c) => ESCAPES[c])

// The panel's DESIGN.md tokens (src/sidepanel/index.css), following the system scheme.
export const STYLES = `
:root{color-scheme:light dark;--primary:#1a73e8;--primary-tint:#e8f0fe;--destructive:#d93025;--surface:#fff;--surface-sunken:#f1f3f4;--border:#dadce0;--text:#202124;--text-muted:#5f6368}
@media (prefers-color-scheme: dark){:root{--primary:#8ab4f8;--primary-tint:#28354a;--destructive:#f28b82;--surface:#202124;--surface-sunken:#292a2d;--border:#3c4043;--text:#e8eaed;--text-muted:#9aa0a6}}
@media (prefers-contrast: more){:root{--text-muted:var(--text);--border:var(--text-muted)}}
*{box-sizing:border-box;border-radius:0}
body{margin:0 auto;max-width:960px;padding:12px;background:var(--surface);color:var(--text);font:13px/1.4 system-ui,-apple-system,"Segoe UI",Roboto,sans-serif}
code,pre,.mono{font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;font-size:12px}
pre{margin:0;padding:6px;overflow:auto;background:var(--surface-sunken);white-space:pre-wrap;word-break:break-all}
h1{margin:0;font-size:16px;font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace}
.muted{color:var(--text-muted);font-size:12px;font-variant-numeric:tabular-nums}
.notice{margin:6px 0 0;padding:4px 6px;background:var(--surface-sunken);font-size:12px}
header{padding-bottom:8px;border-bottom:1px solid var(--border)}
details{border:1px solid var(--border);margin-top:8px}
details details{margin:6px}
summary{padding:4px 8px;cursor:default}
details.visit>summary{background:var(--surface-sunken);font-weight:600}
.badge{padding:0 4px;font-size:12px;background:var(--primary-tint);color:var(--primary);font-variant-numeric:tabular-nums}
.badge.grey{background:var(--surface-sunken);color:var(--text)}
.badge.error{background:var(--destructive);color:var(--surface)}
dl{margin:0;padding:4px 8px}
dl>div{display:flex;gap:8px;border-top:1px solid var(--border);padding:2px 0}
dt{width:40%;flex-shrink:0;font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;font-size:12px;word-break:break-all}
dd{margin:0;min-width:0;font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;font-size:12px;word-break:break-all}
.pinned{background:var(--primary-tint)}
figure{margin:6px 8px}
img{max-width:100%;border:1px solid var(--border)}
`
