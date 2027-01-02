import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { _electron as electron } from 'playwright';

function packagedExecutable(release) {
  const dirs = fs.readdirSync(release, { withFileTypes: true }).filter(entry => entry.isDirectory()).map(entry => entry.name);
  const candidates = dirs.flatMap(dir => {
    if (process.platform === 'darwin' && /^mac(?:-|$)/.test(dir)) {
      return [path.join(release, dir, 'Resume Ai.app', 'Contents', 'MacOS', 'Resume Ai')];
    }
    if (process.platform === 'win32' && /^win.*-unpacked$/.test(dir)) {
      return [path.join(release, dir, 'Resume Ai.exe')];
    }
    if (process.platform === 'linux' && /^linux.*-unpacked$/.test(dir)) {
      return ['resume-ai', 'Resume Ai'].map(name => path.join(release, dir, name));
    }
    return [];
  });
  const executable = candidates.find(file => fs.existsSync(file));
  if (!executable) throw new Error(`No packaged ${process.platform} app found in ${release}`);
  return executable;
}

test('packaged desktop launches and supports local feature flows', { timeout: 240_000 }, async t => {
  const release = path.resolve(process.env.RESUME_AI_RELEASE_DIR || 'release');
  const executablePath = packagedExecutable(release);
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'resume-ai-desktop-test-'));
  const userData = path.join(root, 'electron-user');
  fs.mkdirSync(userData);
  fs.mkdirSync(path.join(root, 'data'));
  const env = { ...process.env };
  for (const key of Object.keys(env)) {
    if (key.startsWith('CAREER_OPS_') || key === 'ELECTRON_RUN_AS_NODE') delete env[key];
  }
  env.CAREER_OPS_ROOT = root;
  env.CAREER_OPS_DESKTOP_USER_DATA = userData;
  let app;
  t.after(async () => {
    if (app) await app.close().catch(() => {});
    fs.rmSync(root, { recursive: true, force: true, maxRetries: 5 });
  });
  app = await electron.launch({ executablePath, env, timeout: 120_000 });
  const page = await app.firstWindow();
  await page.waitForURL(/^http:\/\/127\.0\.0\.1:\d+/, { timeout: 120_000 });
  await page.waitForLoadState('domcontentloaded');
  const base = new URL(page.url()).origin;
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  const get = async route => {
    const response = await page.request.get(base + route, { timeout: 30_000 });
    assert.ok(response.ok(), `${route}: HTTP ${response.status()} ${(await response.text()).slice(0, 400)}`);
    return response.json();
  };
  const write = async (method, route, data) => {
    const response = await page.request[method](base + route, { data, timeout: 30_000 });
    assert.ok(response.ok(), `${route}: HTTP ${response.status()} ${(await response.text()).slice(0, 400)}`);
    return response.json();
  };

  await t.test('main screens render in the desktop window', async () => {
    for (const route of ['/', '/explore', '/scheduled-scans', '/pipeline', '/followups', '/portals', '/analytics', '/cv', '/workspace', '/documents', '/output', '/config']) {
      const response = await page.goto(base + route, { waitUntil: 'domcontentloaded', timeout: 45_000 });
      assert.equal(response?.status(), 200, route);
      const main = page.locator('main');
      await main.waitFor({ state: 'visible' });
      await page.waitForFunction(() => Boolean(document.querySelector('main')?.innerText.trim()), null, { timeout: 45_000 });
      const text = await main.innerText();
      assert.ok(text.trim().length > 0, `${route} has no content`);
      assert.doesNotMatch(text, /Application error: a (?:client|server)-side exception/i, route);
    }
  });

  await t.test('CV editor saves and reloads a local draft', async () => {
    await page.goto(base + '/cv', { waitUntil: 'domcontentloaded' });
    const editor = page.locator('main textarea[placeholder^="# Your Name"]');
    await editor.waitFor({ state: 'visible' });
    const saved = page.waitForResponse(r => r.url() === base + '/api/cv' && r.request().method() === 'POST');
    await editor.fill('# Fictional Candidate\n\n## Skills\nTypeScript\n');
    assert.ok((await saved).ok());
    assert.match((await get('/api/cv')).content, /Fictional Candidate/);
    await page.reload({ waitUntil: 'domcontentloaded' });
    assert.match(await editor.inputValue(), /Fictional Candidate/);
  });

  await t.test('profile, portal filters, appearance and schedules persist', async () => {
    await write('post', '/api/profile', { name: 'Fictional Candidate', location: 'Remote', roles: ['Software Engineer'] });
    await write('post', '/api/portals', { roles: ['Software Engineer'], location: ['Remote'] });
    await write('put', '/api/appearance', { width: 'full', uiSize: 110 });
    assert.equal((await get('/api/appearance')).width, 'full');
    const job = await write('post', '/api/scheduled-jobs', { name: 'Fictional scan', engine: 'full', unit: 'hours', every: 24, timezone: 'UTC', startAt: new Date(Date.now() + 86400_000).toISOString() });
    assert.ok((await get('/api/scheduled-jobs')).jobs.some(item => item.id === job.id));
    assert.ok(fs.existsSync(path.join(root, 'config', 'profile.yml')));
    assert.ok(fs.existsSync(path.join(root, 'portals.yml')));
  });

  await t.test('pipeline status changes use the packaged core scripts', async () => {
    fs.writeFileSync(path.join(root, 'data', 'applications.md'), '# Fictional tracker\n\n| # | Date | Company | Role | Score | Status | PDF | Report | Notes |\n|---|------|---------|------|-------|--------|-----|--------|-------|\n| 11 | 2026-10-02 | Fixture Alpha | Engineer | 4.2/5 | Evaluated | — | | Fictional |\n');
    assert.ok((await get('/api/pipeline')).applications.some(item => item.company === 'Fixture Alpha'));
    await write('post', '/api/status', { n: '11', status: 'Applied', expectStatus: 'Evaluated' });
    assert.ok((await get('/api/pipeline')).applications.some(item => item.company === 'Fixture Alpha' && item.status === 'Applied'));
  });

  await t.test('packaged documents, templates, follow-ups and diagnostics respond', async () => {
    for (const route of ['/api/documents', '/api/templates?kind=cv', '/api/templates?kind=cover', '/api/followups?full=1', '/api/stats', '/api/clis', '/api/version']) await get(route);
    assert.equal((await get('/api/doctor')).available, true, 'packaged doctor must run');
    for (const kind of ['cv', 'cover']) {
      const { defaultName } = await get('/api/templates?kind=' + kind);
      assert.ok(defaultName, kind + ' has a default template');
      const preview = await page.request.get(base + '/api/templates/preview?kind=' + kind + '&name=' + encodeURIComponent(defaultName));
      assert.ok(preview.ok(), kind + ' template preview: HTTP ' + preview.status());
      assert.match(await preview.text(), /<html/i);
    }
  });
  await t.test('bundled browser renders a fictional PDF', async () => {
    const resources = path.resolve(path.dirname(executablePath), process.platform === 'darwin' ? '../Resources' : 'resources');
    const html = path.join(root, 'fixture.html');
    const pdf = path.join(root, 'fixture.pdf');
    fs.writeFileSync(html, '<!doctype html><html><body><h1>Fictional Candidate</h1><p>Software Engineer</p></body></html>');
    await promisify(execFile)(executablePath, [
      path.join(resources, 'engine', 'generate-pdf.mjs'), html, pdf, '--kind=cover', '--skip-fact-check',
    ], {
      env: { ...env, ELECTRON_RUN_AS_NODE: '1', CAREER_OPS_CODE_ROOT: path.join(resources, 'engine'),
        PLAYWRIGHT_BROWSERS_PATH: path.join(resources, 'playwright-browsers') },
      timeout: 90_000, windowsHide: true,
    });
    assert.equal(fs.readFileSync(pdf).subarray(0, 4).toString(), '%PDF');
  });
  assert.deepEqual(errors, [], 'renderer errors');
});
