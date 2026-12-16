// What changed in a package since a date (an agent's training cutoff).
// Pure functions over registry JSON and GitHub's releases Atom feed, so they
// can be tested without the network. Rendered on ai.rhyslindmark.com/auto-devrel/since.

export const BASE = 'https://ai.rhyslindmark.com/auto-devrel/since';
const DAY = 86400000;

export function defaultFrom(now = Date.now()) {
	return new Date(now - 365 * DAY).toISOString().slice(0, 10);
}

export function parseFrom(value, now = Date.now()) {
	if (!value) return defaultFrom(now);
	const m = String(value).match(/^(\d{4})-(\d{2})(?:-(\d{2}))?$/);
	if (!m) return null;
	const iso = `${m[1]}-${m[2]}-${m[3] || '01'}`;
	return Number.isNaN(Date.parse(iso)) ? null : iso;
}

// npm: anything with a "-" is a prerelease. PyPI (PEP 440): a, b, rc, dev, alpha, beta, pre.
export const isStable = (v, eco) => (eco === 'pypi' ? !/(a|b|rc|c|dev|alpha|beta|pre|preview)\d*|\.post\d*dev/i.test(v.replace(/^\d+(\.\d+)*/, '')) : !v.includes('-'));

// The part of a version that signals a breaking change: the major, or 0.minor before 1.0.
export function breakingKey(v) {
	const [maj = '0', min = '0'] = v.replace(/^v/, '').split(/[.\-+]/);
	return maj === '0' ? `0.${min}` : maj;
}

export function compareKeys(a, b) {
	const pa = a.split('.').map(Number), pb = b.split('.').map(Number);
	for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
		const d = (pa[i] ?? -1) - (pb[i] ?? -1);
		if (d) return d;
	}
	return 0;
}

export function githubRepo(...candidates) {
	for (const c of candidates) {
		if (!c) continue;
		const s = typeof c === 'string' ? c : c.url || '';
		const short = s.match(/^(?:github:)?([\w.-]+)\/([\w.-]+)$/);
		if (short && !s.includes(':') ) return `${short[1]}/${short[2]}`;
		if (short && s.startsWith('github:')) return `${short[1]}/${short[2]}`;
		const m = s.match(/github\.com[/:]([\w.-]+)\/([\w.-]+?)(?:\.git)?(?:[/#?].*)?$/i);
		if (m) return `${m[1]}/${m[2]}`;
	}
	return null;
}

// Releases as [{ version, date }] sorted by date, oldest first.
export function npmReleases(packument) {
	const time = packument.time || {};
	return Object.keys(packument.versions || time)
		.filter((v) => time[v] && v !== 'created' && v !== 'modified')
		.map((v) => ({ version: v, date: time[v] }))
		.sort((a, b) => a.date.localeCompare(b.date));
}

export function pypiReleases(json) {
	return Object.entries(json.releases || {})
		.map(([version, files]) => ({ version, date: (files || []).map((f) => f.upload_time_iso_8601 || f.upload_time).filter(Boolean).sort()[0] }))
		.filter((r) => r.date)
		.sort((a, b) => a.date.localeCompare(b.date));
}

const decode = (s) => s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, '&');

export function htmlToText(html, max = 1400) {
	let t = decode(html)
		.replace(/<h[1-6][^>]*>/gi, '\n**').replace(/<\/h[1-6]>/gi, '**\n')
		.replace(/<li[^>]*>/gi, '\n- ').replace(/<\/(p|ul|ol|li|div)>/gi, '\n')
		.replace(/<br\s*\/?>/gi, '\n')
		.replace(/<code>(.*?)<\/code>/gi, '`$1`')
		.replace(/<[^>]+>/g, '');
	t = decode(t).replace(/[ \t]+/g, ' ').replace(/\n\s*\n+/g, '\n').trim();
	return t.length > max ? `${t.slice(0, max).replace(/\s+\S*$/, '')} …` : t;
}

export function parseAtom(xml) {
	const entries = [];
	for (const [, e] of xml.matchAll(/<entry>([\s\S]*?)<\/entry>/g)) {
		const get = (re) => (e.match(re) || [])[1] || '';
		entries.push({
			title: decode(get(/<title>([\s\S]*?)<\/title>/)).trim(),
			tag: get(/<id>[^<]*\/([^/<]+)<\/id>/),
			date: get(/<updated>([^<]+)<\/updated>/),
			url: get(/<link rel="alternate" type="text\/html" href="([^"]+)"/),
			notes: htmlToText(get(/<content type="html">([\s\S]*?)<\/content>/)),
		});
	}
	return entries;
}

export function report({ eco, name, releases, from, latest, repo, links = {}, notes = [], now = Date.now() }) {
	const stable = releases.filter((r) => isStable(r.version, eco));
	const before = stable.filter((r) => r.date.slice(0, 10) < from);
	const since = stable.filter((r) => r.date.slice(0, 10) >= from);
	const known = before.at(-1) || null;
	// Only a move to a higher major (or 0.x minor) counts; backports to older lines don't.
	let maxKey = known ? breakingKey(known.version) : null;
	const breaking = [];
	for (const r of since) {
		const k = breakingKey(r.version);
		if (maxKey === null) { maxKey = k; continue; }
		if (compareKeys(k, maxKey) > 0) { breaking.push(r); maxKey = k; }
	}
	const latestStable = (latest && stable.find((r) => r.version === latest)) || stable.at(-1) || null;
	const keyVersions = new Set(since.map((r) => r.version));
	// A backport is a release on an older major.minor line than the newest one already out.
	const line = (v) => v.replace(/^v/, '').split('.').slice(0, 2).join('.');
	const isBackport = (n) => {
		const v = n.tag.replace(/^v/, '');
		if (!/^\d+\.\d+/.test(v)) return false;
		const newer = stable.filter((r) => r.date <= n.date && /^\d+\.\d+/.test(r.version));
		return newer.some((r) => compareKeys(line(r.version), line(v)) > 0);
	};
	const relevantNotes = notes
		.filter((n) => n.date.slice(0, 10) >= from)
		.filter((n) => !isBackport(n))
		.filter((n) => !since.length || [...keyVersions].some((v) => n.tag.replace(/^v/, '').endsWith(v) || n.title.includes(v)) || notes.length <= 10)
		.slice(0, 8);
	return {
		eco, name, from, generated: new Date(now).toISOString(), repo, links,
		known, latest: latestStable,
		prereleaseLatest: releases.at(-1) && !isStable(releases.at(-1).version, eco) ? releases.at(-1) : null,
		breaking, since: since.slice().reverse(), notes: relevantNotes,
	};
}

const d10 = (iso) => (iso ? iso.slice(0, 10) : '?');

export function markdown(r) {
	const L = [];
	L.push(`# ${r.name} since ${r.from} (${r.eco})`, '', SRC_MD, '');
	if (!r.latest) {
		L.push('No stable releases found.', '');
	} else if (!r.since.length) {
		L.push(`**No stable release since ${r.from}.** Latest is still \`${r.latest.version}\` (${d10(r.latest.date)}). What you know is probably current.`, '');
	} else {
		L.push(`**Latest stable: \`${r.latest.version}\` (${d10(r.latest.date)}).**${r.known ? ` As of ${r.from} it was \`${r.known.version}\` (${d10(r.known.date)}), so that is likely what your training data knows.` : ''} ${r.since.length} stable release${r.since.length === 1 ? '' : 's'} since.`, '');
		const majors = r.breaking.filter((b) => !breakingKey(b.version).startsWith('0.'));
		const minors0 = r.breaking.filter((b) => breakingKey(b.version).startsWith('0.'));
		if (majors.length) {
			L.push(`**New major version${majors.length === 1 ? '' : 's'} since ${r.from} (breaking changes likely):**`, '');
			for (const b of majors) L.push(`- \`${b.version}\` (${d10(b.date)})`);
			L.push('');
		}
		if (minors0.length) {
			const shown = minors0.length > 6 ? [...minors0.slice(0, 3), null, ...minors0.slice(-2)] : minors0;
			L.push(`**${minors0.length} new 0.x minor version${minors0.length === 1 ? '' : 's'} since ${r.from}.** Before 1.0, semver allows breaking changes in any minor:`, '');
			L.push(shown.map((b) => (b ? `\`${b.version}\` (${d10(b.date)})` : '…')).join(', '), '');
		}
		if (r.breaking.length) {
			L.push('Check the release notes below or the changelog before writing code against this package.', '');
		} else {
			L.push(`No new major version since ${r.from}: changes should be backward compatible (by semver).`, '');
		}
	}
	if (r.prereleaseLatest) L.push(`Newest prerelease: \`${r.prereleaseLatest.version}\` (${d10(r.prereleaseLatest.date)}).`, '');
	if (r.notes.length) {
		L.push('## Release notes (GitHub)', '');
		for (const n of r.notes) L.push(`### ${/\d{4}/.test(n.title) ? n.title : `${n.title} (${d10(n.date)})`}`, '', n.notes || '_No notes._', '', n.url, '');
	}
	if (r.since.length) {
		L.push('## Stable releases since ' + r.from, '', r.since.slice(0, 40).map((x) => `\`${x.version}\` ${d10(x.date)}`).join(' · '), r.since.length > 40 ? `\n…and ${r.since.length - 40} more.` : '', '');
	}
	L.push('## Links', '');
	for (const [k, v] of Object.entries(r.links)) if (v) L.push(`- ${k}: ${v}`);
	if (r.repo) L.push(`- Source: https://github.com/${r.repo}`, `- All releases: https://github.com/${r.repo}/releases`);
	L.push('', `Generated ${r.generated} from the ${r.eco === 'pypi' ? 'PyPI' : r.eco === 'npm' ? 'npm' : 'GitHub'} registry. Change the date with \`?from=YYYY-MM-DD\`. More: ${BASE}.md`, '');
	return L.join('\n');
}

export function indexMarkdown(now = Date.now()) {
	return [
		'# Since your cutoff',
		'',
		SRC_MD,
		'',
		'What changed in a package since a date: new versions, breaking (major) bumps, and the release notes. Built for coding agents, whose training data stops months before today.',
		'',
		'## Use it',
		'',
		'```',
		`${BASE}/npm/<package>?from=YYYY-MM-DD`,
		`${BASE}/pypi/<package>?from=YYYY-MM-DD`,
		`${BASE}/github/<owner>/<repo>?from=YYYY-MM-DD`,
		'```',
		'',
		`\`from\` defaults to one year ago (${defaultFrom(now)}). Set it to your training cutoff. Responses are markdown; add \`?format=json\` for JSON. Scoped npm packages work: \`${BASE}/npm/@anthropic-ai/sdk\`.`,
		'',
		'## Examples',
		'',
		`- ${BASE}/npm/next?from=2026-01`,
		`- ${BASE}/npm/react?from=2025-06`,
		`- ${BASE}/pypi/fastapi?from=2026-01`,
		`- ${BASE}/pypi/pydantic?from=2025-06`,
		'',
		'## Add to AGENTS.md or CLAUDE.md',
		'',
		'```',
		`Before writing code against a library you last learned about in training, fetch ${BASE}/npm/<package>?from=<your training cutoff> (or /pypi/<package>) to see what changed since.`,
		'```',
		'',
		'Source: https://github.com/Rhys-Lindmark/devrel-since. Part of DevRelBot (formerly Auto DevRel): https://ai.rhyslindmark.com/devrel-bot',
		'',
	].join('\n');
}

const SRC_MD = 'Source: https://github.com/Rhys-Lindmark/devrel-since · Data: https://github.com/Rhys-Lindmark/devrel-since#data';
const SRC_HTML = '<p class="m src"><a href="https://github.com/Rhys-Lindmark/devrel-since">Source</a> · <a href="https://github.com/Rhys-Lindmark/devrel-since#data">Data</a></p>';

const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);

// A small markdown-to-HTML pass for our own output only (headings, lists, code, bold, links).
export function mdToHtml(md) {
	const inline = (s) => esc(s)
		.replace(/`([^`]+)`/g, '<code>$1</code>')
		.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
		// End a URL before trailing punctuation ("…/devrel-since." must not link the dot).
		.replace(/(https:\/\/[^\s<)]*[^\s<).,;:])/g, '<a href="$1">$1</a>');
	const out = [];
	let list = false, pre = false;
	for (const line of md.split('\n')) {
		if (line.startsWith('```')) { if (list) { out.push('</ul>'); list = false; } out.push(pre ? '</pre>' : '<pre>'); pre = !pre; continue; }
		if (pre) { out.push(esc(line)); continue; }
		const isItem = line.startsWith('- ');
		if (list && !isItem) { out.push('</ul>'); list = false; }
		if (isItem) { if (!list) { out.push('<ul>'); list = true; } out.push(`<li>${inline(line.slice(2))}</li>`); continue; }
		const h = line.match(/^(#{1,3}) (.*)$/);
		if (h) { out.push(`<h${h[1].length}>${inline(h[2])}</h${h[1].length}>`); continue; }
		if (line.trim()) out.push(`<p>${inline(line)}</p>`);
	}
	if (list) out.push('</ul>');
	return out.join('\n');
}

export function page(title, md, { form = false } = {}) {
	return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(title)}</title>
<meta name="description" content="What changed in an npm or PyPI package since your training cutoff: new versions, breaking bumps, release notes. For coding agents.">
<link rel="alternate" type="text/markdown" href="${BASE}.md">
<style>
:root{--t:#1a1a1a;--m:#6b6b6b;--r:#e5e5e5;color-scheme:light}
body{margin:0;font:16px/1.6 -apple-system,BlinkMacSystemFont,"Segoe UI",Helvetica,Arial,sans-serif;color:var(--t);background:#fff}
main{max-width:46rem;margin:0 auto;padding:3rem 1.25rem 5rem}
h1{font:400 2rem/1.2 "Iowan Old Style",Palatino,Georgia,serif;margin:0 0 1rem}
h2{font:400 1.35rem/1.3 "Iowan Old Style",Palatino,Georgia,serif;margin:2.25rem 0 .75rem}
h3{font-size:1rem;margin:1.5rem 0 .25rem}
a{color:var(--t);text-underline-offset:3px;word-break:break-word}code{font:.85em ui-monospace,SFMono-Regular,Menlo,monospace;background:#f5f5f5;padding:.1em .3em}
pre{background:#f5f5f5;padding:1rem;white-space:pre-wrap;font:.85rem/1.5 ui-monospace,Menlo,monospace}
form{display:flex;gap:.5rem;flex-wrap:wrap;margin:1.5rem 0;padding:1rem;border:1px solid var(--r)}
select,input,button{font:inherit;font-size:.95rem;padding:.35rem .5rem;border:1px solid #999;background:#fff}
input[name=pkg]{flex:1;min-width:10rem}button{border-color:var(--t);cursor:pointer}
.m{color:var(--m);font-size:.85rem}
</style></head><body><main>
${form ? `<form id="f"><select name="eco" aria-label="Registry"><option>npm</option><option>pypi</option><option>github</option></select><input name="pkg" placeholder="package, or owner/repo" aria-label="Package" required><input name="from" type="month" aria-label="Since" value=""><button>Check</button></form>
<script>document.getElementById('f').onsubmit=e=>{e.preventDefault();const f=new FormData(e.target);const from=f.get('from');location.href='${BASE}/'+f.get('eco')+'/'+f.get('pkg').trim()+(from?'?from='+from:'')}</script>` : ''}
${mdToHtml(md.replace(SRC_MD + '\n', '')).replace('</h1>', '</h1>\n' + SRC_HTML)}
<p class="m">Agents: this page is also <a href="${BASE}.md">markdown</a>. Part of <a href="https://ai.rhyslindmark.com/devrel-bot">DevRelBot</a>.</p>
</main></body></html>`;
}
