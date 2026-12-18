#!/usr/bin/env node
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import process from 'node:process';
import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';

function loadPlaywright() {
  const candidates = [];
  if (process.env.NODE_PATH) {
    for (const p of process.env.NODE_PATH.split(path.delimiter).filter(Boolean)) {
      candidates.push(path.resolve(p, 'playwright/index.js'));
    }
  }
  candidates.push(path.resolve(process.cwd(), 'node_modules/playwright/index.js'));
  const req = createRequire(import.meta.url);
  for (const c of candidates) {
    if (fs.existsSync(c)) {
      return req(c);
    }
  }
  return req('playwright');
}

const { chromium } = loadPlaywright();

const READ_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);

export function installReadonlyGuard(context, guardConfig, auditLog) {
  const blockedPaths = guardConfig.blockedPaths || [];
  const allowedPostPaths = new Set(guardConfig.allowedPostPaths || []);

  return context.route('**/*', async (route) => {
    const req = route.request();
    const method = req.method().toUpperCase();
    let pathname = '/';
    try {
      pathname = new URL(req.url()).pathname;
    } catch {
      pathname = req.url();
    }

    const recordBlock = (reason) => {
      auditLog.push({
        ts: new Date().toISOString(),
        method,
        pathname,
        reason,
        action: 'aborted',
      });
      return route.abort('blockedbyclient');
    };

    if (blockedPaths.some((prefix) => pathname.startsWith(prefix))) {
      return recordBlock('blocked_path');
    }
    if (READ_METHODS.has(method)) {
      return route.continue();
    }
    if (method === 'POST') {
      if (allowedPostPaths.has(pathname)) {
        return route.continue();
      }
      return recordBlock('disallowed_post');
    }
    return recordBlock('disallowed_method');
  });
}

function lengthBucket(len) {
  if (len === 0) return '0';
  if (len <= 10) return '1-10';
  if (len <= 100) return '11-100';
  return '100+';
}

export function extractJsonSkeleton(value, depth = 0) {
  if (depth > 8) return 'max_depth';
  if (value === null) return 'null';
  if (Array.isArray(value)) {
    return {
      type: 'array',
      length_bucket: lengthBucket(value.length),
      item_schema: value.length > 0 ? extractJsonSkeleton(value[0], depth + 1) : 'unknown',
    };
  }
  const t = typeof value;
  if (t === 'string' || t === 'number' || t === 'boolean') return t;
  if (t === 'object') {
    const props = {};
    for (const k of Object.keys(value)) {
      props[k] = extractJsonSkeleton(value[k], depth + 1);
    }
    return { type: 'object', properties: props };
  }
  return 'unknown';
}

export function monitorRateLimit(page, state) {
  page.on('response', (res) => {
    if (res.status() === 403) {
      state.rateLimited = true;
      state.rateLimitUrl = new URL(res.url()).pathname;
    }
  });
}

function launchBrowser(headlessOverride) {
  const channel = process.env.PW_CHANNEL || undefined;
  const headless = headlessOverride !== undefined ? headlessOverride : process.env.PW_HEADLESS !== '0';
  return chromium.launch({ headless, channel });
}

export function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export function normalizeRouteTemplate(pathname) {
  if (!pathname) return '/';
  return pathname
    .split('/')
    .map((seg) => {
      if (!seg) return '';
      if (/^[0-9]+$/.test(seg)) return ':id';
      if (/^[0-9a-f]{8}-[0-9a-f-]{27}$/i.test(seg)) return ':id';
      if (/^[A-Z]{1,4}[-_]?[0-9]{4,}[A-Za-z0-9-]*$/.test(seg)) return ':id';
      return seg;
    })
    .join('/') || '/';
}

export async function launchReadonlyContext({ headless = false, channel, guardConfig, auditLog }) {
  const browser = await chromium.launch({
    headless,
    channel: channel || process.env.PW_CHANNEL || undefined,
  });
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  await installReadonlyGuard(context, guardConfig || {}, auditLog || []);
  const page = await context.newPage();
  return { browser, context, page };
}

export async function waitForInteractiveLogin(page, { checkPath = '/api/current_user', timeoutMs = 300000, pollMs = 3000 } = {}) {
  console.log('[INTERACTIVE_LOGIN] Browser window opened. Please complete login manually...');
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    try {
      const status = await page.evaluate(async (cp) => {
        try {
          const r = await fetch(cp, { credentials: 'include' });
          if (!r.ok) return { loggedIn: false };
          const data = await r.json();
          const u = data.user || {};
          return {
            loggedIn: Boolean(data.logged_in || data.loggedIn),
            role: u.role || null,
            user_tag: u.user_tag || null,
          };
        } catch {
          return { loggedIn: false };
        }
      }, checkPath);
      if (status.loggedIn) {
        console.log(`[INTERACTIVE_LOGIN] Login detected. role=${status.role || 'unknown'}`);
        return { role: status.role || 'unknown', user_tag: status.user_tag || null };
      }
    } catch {
      // ignore navigation-in-progress errors
    }
    await sleep(pollMs);
  }
  throw new Error('LOGIN_TIMEOUT');
}

function sanitizeTextValue(text, replaceMap) {
  if (!text) return '';
  let out = String(text);
  if (replaceMap && replaceMap.size > 0) {
    const entries = Array.from(replaceMap.entries()).sort((a, b) => b[0].length - a[0].length);
    for (const [raw, placeholder] of entries) {
      if (raw && raw.length >= 2) {
        out = out.split(raw).join(placeholder);
      }
    }
  }
  out = out.replace(/\b\d{4,}(?:\.\d+)?\b/g, 'NUM_MASKED');
  return out.trim();
}

export async function captureSanitizedDomSummary(page, { replaceMap } = {}) {
  const rawSummary = await page.evaluate(() => {
    const isVisible = (el) => {
      if (!el) return false;
      const st = window.getComputedStyle(el);
      if (st.display === 'none' || st.visibility === 'hidden' || st.opacity === '0') return false;
      const rect = el.getBoundingClientRect();
      return rect.width > 0 && rect.height > 0;
    };
    const txt = (el) => (el && el.innerText ? el.innerText.replace(/\s+/g, ' ').trim() : '');

    const navLinks = Array.from(document.querySelectorAll('nav a, nav button, .nav a, .nav-tabs a, .el-menu-item, [role="tab"]'))
      .filter(isVisible)
      .map((el) => txt(el))
      .filter(Boolean)
      .slice(0, 30);

    const kpiCards = Array.from(document.querySelectorAll('.kpi-card, .stat-card, .card, .metric-card, [class*="kpi"], [class*="summary"]'))
      .filter(isVisible)
      .map((el) => txt(el).slice(0, 120))
      .filter(Boolean)
      .slice(0, 20);

    const filters = Array.from(document.querySelectorAll('select, input, textarea'))
      .filter(isVisible)
      .map((el) => {
        const tag = el.tagName.toLowerCase();
        const type = el.getAttribute('type') || tag;
        const name = el.getAttribute('name') || el.getAttribute('id') || '';
        const placeholder = el.getAttribute('placeholder') || '';
        let label = '';
        if (el.id) {
          const lb = document.querySelector(`label[for="${el.id}"]`);
          if (lb) label = txt(lb);
        }
        if (!label && el.parentElement) {
          const lb = el.parentElement.querySelector('label');
          if (lb) label = txt(lb);
        }
        let optionCount = 0;
        if (tag === 'select') {
          optionCount = el.querySelectorAll('option').length;
        }
        return { tag, type, name, label, placeholder, optionCount };
      })
      .slice(0, 40);

    const tables = Array.from(document.querySelectorAll('table')).filter(isVisible);
    const primaryTable = tables[0];
    const tableColumns = primaryTable
      ? Array.from(primaryTable.querySelectorAll('thead th, tr:first-child th')).map((th) => txt(th)).filter(Boolean)
      : [];
    const visibleRowCount = primaryTable
      ? Array.from(primaryTable.querySelectorAll('tbody tr')).filter(isVisible).length
      : 0;

    const buttons = Array.from(document.querySelectorAll('button, input[type="button"], input[type="submit"]'))
      .filter(isVisible)
      .map((b) => txt(b) || b.getAttribute('value') || '')
      .filter(Boolean)
      .slice(0, 30);

    const modals = Array.from(document.querySelectorAll('.modal.show, .modal[style*="display: block"], [role="dialog"], .drawer.open, .el-dialog'))
      .filter(isVisible)
      .map((m) => ({
        title: txt(m.querySelector('.modal-title, .dialog-title, h2, h3, h4, .el-dialog__title')) || '',
        labels: Array.from(m.querySelectorAll('label, th, .detail-label, .field-label')).map((l) => txt(l)).filter(Boolean).slice(0, 60),
        textPreview: txt(m).slice(0, 300),
      }));

    const banners = Array.from(document.querySelectorAll('.alert, .error, .empty-state, [role="alert"], .toast, .notice'))
      .filter(isVisible)
      .map((el) => txt(el).slice(0, 200))
      .filter(Boolean)
      .slice(0, 10);

    const paginationText = Array.from(document.querySelectorAll('.pagination, [class*="page"], .pager'))
      .filter(isVisible)
      .map((el) => txt(el).slice(0, 120))
      .filter(Boolean)
      .slice(0, 5);

    return {
      title: document.title,
      pathname: window.location.pathname,
      hash: window.location.hash,
      navLinks,
      kpiCards,
      filters,
      tableColumns,
      visibleRowCount,
      buttons,
      modals,
      banners,
      paginationText,
    };
  });

  const cleanList = (arr) => (arr || []).map((s) => sanitizeTextValue(s, replaceMap));
  return {
    title: sanitizeTextValue(rawSummary.title, replaceMap),
    route_template: normalizeRouteTemplate(rawSummary.pathname),
    hash: sanitizeTextValue(rawSummary.hash, replaceMap),
    nav_links: cleanList(rawSummary.navLinks),
    kpi_cards: cleanList(rawSummary.kpiCards),
    filters: (rawSummary.filters || []).map((f) => ({
      tag: f.tag,
      type: f.type,
      name: f.name,
      label: sanitizeTextValue(f.label, replaceMap),
      placeholder: sanitizeTextValue(f.placeholder, replaceMap),
      options_summary: f.optionCount > 0 ? `MASKED_OPTIONS(${f.optionCount})` : null,
    })),
    table_columns: cleanList(rawSummary.tableColumns),
    visible_row_count: rawSummary.visibleRowCount,
    buttons: cleanList(rawSummary.buttons),
    modals: (rawSummary.modals || []).map((m) => ({
      title: sanitizeTextValue(m.title, replaceMap),
      labels: cleanList(m.labels),
      text_preview: sanitizeTextValue(m.textPreview, replaceMap),
    })),
    banners: cleanList(rawSummary.banners),
    pagination: cleanList(rawSummary.paginationText),
  };
}

async function runSelfTest() {
  let receivedWriteCount = 0;
  const server = http.createServer((req, res) => {
    const urlPath = (req.url || '/').split('?')[0];
    if (req.method === 'GET' && urlPath === '/') {
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
      res.end('<html><body><h1>SelfTest</h1></body></html>');
      return;
    }
    if (req.method === 'GET' && urlPath === '/ok') {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ ok: true, customer: 'SECRET_TEST_VALUE' }));
      return;
    }
    if (req.method === 'POST' && urlPath === '/api/query') {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ items: [{ id: 1, name: 'SECRET_ITEM' }] }));
      return;
    }
    if (urlPath === '/api/rate-limit') {
      res.writeHead(403, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: 'rate limited' }));
      return;
    }
    receivedWriteCount += 1;
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ mutated: true }));
  });

  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const addr = server.address();
  const baseUrl = `http://127.0.0.1:${addr.port}`;

  const browser = await launchBrowser();
  const context = await browser.newContext();
  const auditLog = [];
  await installReadonlyGuard(
    context,
    {
      blockedPaths: ['/api/write/'],
      allowedPostPaths: ['/api/query'],
    },
    auditLog
  );

  const page = await context.newPage();
  const state = { rateLimited: false, rateLimitUrl: null };
  monitorRateLimit(page, state);
  await page.goto(`${baseUrl}/`);

  const results = await page.evaluate(async () => {
    const run = async (url, method = 'GET') => {
      try {
        const r = await fetch(url, { method });
        return { url, method, ok: r.ok, status: r.status, blocked: false };
      } catch (err) {
        return { url, method, ok: false, status: 0, blocked: true, error: String(err) };
      }
    };
    return {
      getOk: await run('/ok', 'GET'),
      allowedPost: await run('/api/query', 'POST'),
      blockedPost: await run('/api/write/new', 'POST'),
      disallowedPost: await run('/api/other-post', 'POST'),
      putBlocked: await run('/api/item/1', 'PUT'),
      deleteBlocked: await run('/api/item/1', 'DELETE'),
      rateLimit: await run('/api/rate-limit', 'GET'),
    };
  });

  const samplePayload = {
    customer_name: 'SENSITIVE_CUSTOMER_ABC',
    amount: 98765.43,
    nested: [{ project_no: 'PR_SENSITIVE_001', active: true }],
  };
  const skeleton = extractJsonSkeleton(samplePayload);
  const skeletonText = JSON.stringify(skeleton);
  const leaks = ['SENSITIVE_CUSTOMER_ABC', '98765.43', 'PR_SENSITIVE_001'].filter((s) =>
    skeletonText.includes(s)
  );

  await context.close();
  await browser.close();
  server.close();

  const passed =
    results.getOk.status === 200 &&
    results.allowedPost.status === 200 &&
    results.blockedPost.blocked === true &&
    results.disallowedPost.blocked === true &&
    results.putBlocked.blocked === true &&
    results.deleteBlocked.blocked === true &&
    receivedWriteCount === 0 &&
    auditLog.length === 4 &&
    state.rateLimited === true &&
    results.rateLimit.status === 403 &&
    leaks.length === 0;

  const report = {
    passed,
    receivedWriteCount,
    blockedCount: auditLog.length,
    rateLimitTripped: state.rateLimited,
    skeletonLeaks: leaks.length,
    results,
    auditLog,
  };
  console.log(JSON.stringify(report, null, 2));
  process.exit(passed ? 0 : 1);
}

function parseArgs(argv) {
  const args = {};
  for (let i = 0; i < argv.length; i += 1) {
    const k = argv[i];
    if (k === '--self-test' || k === '--interactive-login') {
      args[k.slice(2)] = true;
    } else if (k.startsWith('--') && i + 1 < argv.length) {
      args[k.slice(2)] = argv[i + 1];
      i += 1;
    }
  }
  return args;
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  if (args['self-test']) {
    await runSelfTest();
    return;
  }
  if (!args.config) {
    console.error('Usage: readonly_capture.mjs --self-test | --config <capture-config.json> [--cred-file <path> | --interactive-login]');
    process.exit(2);
  }
  const cfg = JSON.parse(fs.readFileSync(path.resolve(args.config), 'utf-8'));
  console.log(JSON.stringify({ status: 'CONFIG_READY', baseUrl: cfg.baseUrl, throttleMs: cfg.throttleMs || 600 }, null, 2));
}

const isMain = process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href;
if (isMain) {
  main().catch((err) => {
    console.error(err);
    process.exit(1);
  });
}
