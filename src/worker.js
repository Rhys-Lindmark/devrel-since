// ai.rhyslindmark.com/auto-devrel/since : what changed in a package since a date.
// Mounted by rhyslindmark-website's middleware, which strips the /auto-devrel/since prefix
// and maps /auto-devrel/since.md to /index.md.
import { parseFrom, npmReleases, pypiReleases, parseAtom, githubRepo, report, markdown, indexMarkdown, page } from './since.js';

const UA = 'ai.rhyslindmark.com/auto-devrel/since (+https://ai.rhyslindmark.com/auto-devrel/since)';
const get = (url, accept = 'application/json') =>
	fetch(url, { headers: { 'User-Agent': UA, Accept: accept }, cf: { cacheTtl: 3600, cacheEverything: true } });

async function releaseNotes(repo) {
	if (!repo) return [];
	try {
		const res = await get(`https://github.com/${repo}/releases.atom`, 'application/atom+xml');
		return res.ok ? parseAtom(await res.text()) : [];
	} catch {
		return [];
	}
}

async function lookup(eco, name, from) {
	if (eco === 'npm') {
		const res = await get(`https://registry.npmjs.org/${name.replace('/', '%2F')}`);
		if (res.status === 404) return { error: `npm has no package "${name}".`, status: 404 };
		if (!res.ok) return { error: `npm registry returned ${res.status}.`, status: 502 };
		const p = await res.json();
		const repo = githubRepo(p.repository, p.homepage, p.bugs?.url);
		return { eco, name, releases: npmReleases(p), from, latest: p['dist-tags']?.latest, repo, notes: await releaseNotes(repo), links: { npm: `https://www.npmjs.com/package/${name}`, Homepage: p.homepage } };
	}
	if (eco === 'pypi') {
		const res = await get(`https://pypi.org/pypi/${encodeURIComponent(name)}/json`);
		if (res.status === 404) return { error: `PyPI has no package "${name}".`, status: 404 };
		if (!res.ok) return { error: `PyPI returned ${res.status}.`, status: 502 };
		const j = await res.json();
		const urls = j.info?.project_urls || {};
		const repo = githubRepo(urls.Source, urls.Repository, urls['Source Code'], urls.Code, urls.GitHub, urls.Homepage, j.info?.home_page, ...Object.values(urls));
		return { eco, name, releases: pypiReleases(j), from, latest: j.info?.version, repo, notes: await releaseNotes(repo), links: { PyPI: `https://pypi.org/project/${name}/`, Changelog: urls.Changelog || urls['Release notes'] || urls.Changes } };
	}
	if (eco === 'github') {
		if (!/^[\w.-]+\/[\w.-]+$/.test(name)) return { error: 'Use /github/<owner>/<repo>.', status: 400 };
		const notes = await releaseNotes(name);
		if (!notes.length) return { error: `No releases feed for github.com/${name} (no releases, or the repo does not exist).`, status: 404 };
		const releases = notes.map((n) => ({ version: n.tag.replace(/^v(?=\d)/, ''), date: n.date })).reverse();
		return { eco, name, releases, from, repo: name, notes, links: {} };
	}
	return { error: 'Use /npm/<package>, /pypi/<package> or /github/<owner>/<repo>.', status: 404 };
}

const prefersHtml = (accept = '') => {
	const h = accept.search(/text\/html/i);
	const md = accept.search(/text\/(?:x-)?markdown/i);
	return h >= 0 && (md < 0 || h < md);
};

export default {
	async fetch(request) {
		if (!['GET', 'HEAD'].includes(request.method)) return new Response(null, { status: 405, headers: { Allow: 'GET, HEAD' } });
		const url = new URL(request.url);
		const accept = request.headers.get('accept') || '';
		const headers = { 'Cache-Control': 'public, max-age=1800', 'Access-Control-Allow-Origin': '*', Vary: 'Accept' };
		const md = (body, status = 200) => new Response(body, { status, headers: { ...headers, 'Content-Type': 'text/markdown; charset=utf-8' } });
		const html = (body, status = 200) => new Response(body, { status, headers: { ...headers, 'Content-Type': 'text/html; charset=utf-8' } });

		const path = url.pathname.replace(/\/+$/, '') || '/';
		if (path === '/index.md' || path === '/llms.txt') return md(indexMarkdown());
		if (path === '/' || path === '/index.html') return prefersHtml(accept) ? html(page('Since your cutoff', indexMarkdown(), { form: true })) : md(indexMarkdown());

		const m = path.match(/^\/(npm|pypi|github)\/(.+?)(\.md)?$/);
		if (!m) return md(`Not found.\n\n${indexMarkdown()}`, 404);
		const [, eco, rawName, mdSuffix] = m;
		const name = decodeURIComponent(rawName);
		const from = parseFrom(url.searchParams.get('from') || url.searchParams.get('cutoff'));
		if (!from) return md('`from` must be YYYY-MM or YYYY-MM-DD.', 400);

		let found;
		try {
			found = await lookup(eco, name, from);
		} catch (err) {
			return md(`Lookup failed: ${err.message}`, 502);
		}
		if (found.error) return md(`${found.error}\n\nUsage: https://ai.rhyslindmark.com/auto-devrel/since.md`, found.status);
		const r = report(found);
		if (url.searchParams.get('format') === 'json') return Response.json(r, { headers });
		const body = markdown(r);
		return !mdSuffix && prefersHtml(accept) ? html(page(`${name} since ${from}`, body)) : md(body);
	},
};
