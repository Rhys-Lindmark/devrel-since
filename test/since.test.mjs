import assert from 'node:assert/strict';
import test from 'node:test';
import { parseFrom, isStable, breakingKey, githubRepo, npmReleases, pypiReleases, parseAtom, htmlToText, report, markdown, mdToHtml } from '../src/since.js';

const NOW = Date.UTC(2026, 11, 15);

test('from: month or day, default a year back, junk rejected', () => {
	assert.equal(parseFrom('2026-01', NOW), '2026-01-01');
	assert.equal(parseFrom('2025-06-15', NOW), '2025-06-15');
	assert.equal(parseFrom('', NOW), '2025-12-15');
	assert.equal(parseFrom('last year', NOW), null);
});

test('stable versions and breaking keys', () => {
	assert.equal(isStable('19.3.1', 'npm'), true);
	assert.equal(isStable('19.3.0-canary-abc', 'npm'), false);
	assert.equal(isStable('2.10.0rc1', 'pypi'), false);
	assert.equal(isStable('0.168.1', 'pypi'), true);
	assert.equal(isStable('3.0.0b2', 'pypi'), false);
	assert.equal(breakingKey('19.3.1'), '19');
	assert.equal(breakingKey('0.168.1'), '0.168');
	assert.equal(breakingKey('v2.0.0'), '2');
});

test('github repo from npm and pypi metadata', () => {
	assert.equal(githubRepo({ url: 'git+https://github.com/react/react.git' }), 'react/react');
	assert.equal(githubRepo('github:vercel/next.js'), 'vercel/next.js');
	assert.equal(githubRepo(null, 'https://fastapi.tiangolo.com/', 'https://github.com/fastapi/fastapi'), 'fastapi/fastapi');
	assert.equal(githubRepo('https://github.com/pydantic/pydantic/issues'), 'pydantic/pydantic');
	assert.equal(githubRepo('https://example.com'), null);
});

test('npm and pypi release lists sort by date and skip npm bookkeeping keys', () => {
	const p = { versions: { '1.0.0': {}, '2.0.0': {} }, time: { created: '2020', modified: '2026', '2.0.0': '2026-03-01T00:00:00Z', '1.0.0': '2025-01-01T00:00:00Z' } };
	assert.deepEqual(npmReleases(p).map((r) => r.version), ['1.0.0', '2.0.0']);
	const j = { releases: { '0.2.0': [{ upload_time_iso_8601: '2026-02-01T00:00:00Z' }], '0.1.0': [{ upload_time: '2025-01-01T00:00:00' }], '0.0.9': [] } };
	assert.deepEqual(pypiReleases(j).map((r) => r.version), ['0.1.0', '0.2.0']);
});

test('atom entries become text notes', () => {
	const xml = `<feed><entry><id>tag:github.com,2008:Repository/1/v2.0.0</id><updated>2026-03-01T00:00:00Z</updated>
<link rel="alternate" type="text/html" href="https://github.com/o/r/releases/tag/v2.0.0"/><title>v2.0.0</title>
<content type="html">&lt;h2&gt;Breaking&lt;/h2&gt;&lt;ul&gt;&lt;li&gt;Removed &lt;code&gt;foo()&lt;/code&gt;&lt;/li&gt;&lt;/ul&gt;</content></entry></feed>`;
	const [e] = parseAtom(xml);
	assert.equal(e.tag, 'v2.0.0');
	assert.equal(e.url, 'https://github.com/o/r/releases/tag/v2.0.0');
	assert.match(e.notes, /\*\*Breaking\*\*/);
	assert.match(e.notes, /- Removed `foo\(\)`/);
	assert.ok(htmlToText('a'.repeat(3000), 100).length < 110);
});

const releases = [
	{ version: '1.4.0', date: '2025-03-01T00:00:00Z' },
	{ version: '1.5.0', date: '2025-08-01T00:00:00Z' },
	{ version: '2.0.0-beta.1', date: '2026-01-01T00:00:00Z' },
	{ version: '2.0.0', date: '2026-02-01T00:00:00Z' },
	{ version: '2.1.0', date: '2026-06-01T00:00:00Z' },
];

test('report finds what training knew, breaking bumps and what is new', () => {
	const r = report({ eco: 'npm', name: 'pkg', releases, from: '2025-06-01', latest: '2.1.0', repo: 'o/r', now: NOW,
		notes: [{ title: 'v2.0.0', tag: 'v2.0.0', date: '2026-02-01T00:00:00Z', url: 'u', notes: 'Breaking' }] });
	assert.equal(r.known.version, '1.4.0');
	assert.equal(r.latest.version, '2.1.0');
	assert.deepEqual(r.breaking.map((b) => b.version), ['2.0.0']);
	assert.deepEqual(r.since.map((s) => s.version), ['2.1.0', '2.0.0', '1.5.0']);
	const md = markdown(r);
	assert.match(md, /Latest stable: `2\.1\.0`/);
	assert.match(md, /New major version since 2025-06-01/);
	assert.match(md, /### v2\.0\.0/);
});

test('nothing new since the date says so', () => {
	const md = markdown(report({ eco: 'npm', name: 'pkg', releases, from: '2026-07-01', latest: '2.1.0', now: NOW }));
	assert.match(md, /No stable release since 2026-07-01/);
});

test('our markdown-to-HTML escapes package text', () => {
	const h = mdToHtml('# <script>x</script>\n- `a<b`\n**bold** https://x.dev/a');
	assert.ok(!h.includes('<script>x'));
	assert.match(h, /<code>a&lt;b<\/code>/);
	assert.match(h, /<a href="https:\/\/x\.dev\/a">/);
});

test('backports do not count as breaking, 0.x minors are summarized, majors listed', () => {
	const rel = [
		{ version: '0.9.0', date: '2025-01-01T00:00:00Z' },
		{ version: '0.10.0', date: '2025-07-01T00:00:00Z' },
		{ version: '0.11.0', date: '2025-08-01T00:00:00Z' },
		{ version: '0.10.5', date: '2025-08-02T00:00:00Z' },
		{ version: '1.0.0', date: '2026-01-01T00:00:00Z' },
	];
	const r = report({ eco: 'npm', name: 'p', releases: rel, from: '2025-06-01', now: NOW });
	assert.deepEqual(r.breaking.map((b) => b.version), ['0.10.0', '0.11.0', '1.0.0']);
	const md = markdown(r);
	assert.match(md, /New major version since 2025-06-01/);
	assert.match(md, /2 new 0\.x minor versions/);
});

test('release notes for backports to older lines are skipped', () => {
	const rel = [
		{ version: '19.1.0', date: '2025-03-01T00:00:00Z' },
		{ version: '19.3.0', date: '2026-09-01T00:00:00Z' },
		{ version: '19.1.10', date: '2026-10-14T00:00:00Z' },
		{ version: '19.3.1', date: '2026-10-14T00:00:01Z' },
	];
	const note = (tag, date) => ({ title: `${tag} (October 14th, 2026)`, tag: `v${tag}`, date, url: 'u', notes: 'x' });
	const r = report({ eco: 'npm', name: 'react', releases: rel, from: '2025-06-01', now: NOW,
		notes: [note('19.3.1', '2026-10-14T00:00:01Z'), note('19.1.10', '2026-10-14T00:00:00Z')] });
	assert.deepEqual(r.notes.map((n) => n.tag), ['v19.3.1']);
	assert.match(markdown(r), /### 19\.3\.1 \(October 14th, 2026\)\n/);
});
