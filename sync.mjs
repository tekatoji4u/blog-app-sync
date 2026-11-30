// Đồng bộ app từ GitHub/Vercel lên Blogger (nhãn APP).
// Nguồn app: (1) repo GitHub có topic "blog-app", (2) danh sách trong apps.json.
// Mỗi bài có dấu ẩn <!-- blog-app-sync:ID:HASH --> để không đăng trùng và chỉ cập nhật khi nội dung đổi.
import { readFileSync, existsSync, mkdirSync } from 'node:fs';
import { createHash } from 'node:crypto';

const env = process.env;
const BLOG_URL = env.BLOG_URL || 'https://haidang4u.blogspot.com/';
const LABEL = env.BLOG_LABEL || 'APP';
const GH_OWNER = env.GH_OWNER || 'tekatoji4u';
const TOPIC = env.GH_TOPIC || 'blog-app';
const DRY_RUN = env.DRY_RUN === '1';
const REPO = env.GITHUB_REPOSITORY; // repo chứa công cụ này, dùng để lưu ảnh chụp màn hình
const BLOGGER = 'https://www.googleapis.com/blogger/v3';

async function http(url, opts = {}) {
  const res = await fetch(url, opts);
  const text = await res.text();
  if (!res.ok) throw new Error(`${opts.method || 'GET'} ${url} -> ${res.status}: ${text.slice(0, 500)}`);
  return text ? JSON.parse(text) : {};
}

async function googleToken() {
  const body = new URLSearchParams({
    client_id: env.GOOGLE_CLIENT_ID,
    client_secret: env.GOOGLE_CLIENT_SECRET,
    refresh_token: env.GOOGLE_REFRESH_TOKEN,
    grant_type: 'refresh_token',
  });
  return (await http('https://oauth2.googleapis.com/token', { method: 'POST', body })).access_token;
}

async function vercelUrl(repoUrl) {
  if (!env.VERCEL_TOKEN) return null;
  const q = new URLSearchParams({ repoUrl });
  if (env.VERCEL_TEAM_ID) q.set('teamId', env.VERCEL_TEAM_ID);
  const { projects = [] } = await http(`https://api.vercel.com/v9/projects?${q}`, {
    headers: { Authorization: `Bearer ${env.VERCEL_TOKEN}` },
  });
  const p = projects[0];
  if (!p) return null;
  const alias = p.targets?.production?.alias?.[0];
  return `https://${alias || `${p.name}.vercel.app`}`;
}

async function githubApps() {
  const headers = { Accept: 'application/vnd.github+json' };
  if (env.GH_TOKEN) headers.Authorization = `Bearer ${env.GH_TOKEN}`;
  const q = encodeURIComponent(`user:${GH_OWNER} topic:${TOPIC}`);
  const { items = [] } = await http(`https://api.github.com/search/repositories?q=${q}&per_page=100`, { headers });
  const apps = [];
  for (const r of items) {
    let extra = {};
    try {
      const f = await http(`https://api.github.com/repos/${r.full_name}/contents/blog.json`, { headers });
      extra = JSON.parse(Buffer.from(f.content, 'base64').toString('utf8'));
    } catch { /* không có blog.json: dùng thông tin repo */ }
    const url = extra.url || r.homepage || (await vercelUrl(r.html_url));
    if (!url) { console.warn(`Bỏ qua ${r.full_name}: chưa có link app (thêm Website cho repo hoặc blog.json)`); continue; }
    apps.push({
      id: r.name.toLowerCase(),
      name: extra.name || r.name.replace(/[-_]+/g, ' '),
      description: extra.description || r.description || '',
      url,
      image: extra.image,
      repo: r.html_url,
    });
  }
  return apps;
}

function manualApps() {
  return existsSync('apps.json') ? JSON.parse(readFileSync('apps.json', 'utf8')) : [];
}

async function screenshot(app) {
  if (app.image || !REPO) return;
  const file = `screenshots/${app.id}.png`;
  if (!existsSync(file)) {
    try {
      const { chromium } = await import('playwright');
      const browser = await chromium.launch();
      const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
      await page.goto(app.url, { waitUntil: 'networkidle', timeout: 45000 });
      await page.waitForTimeout(2000);
      mkdirSync('screenshots', { recursive: true });
      await page.screenshot({ path: file });
      await browser.close();
    } catch (e) {
      console.warn(`Không chụp được ${app.url}: ${e.message}`);
      return;
    }
  }
  app.image = `https://raw.githubusercontent.com/${REPO}/main/${file}`;
}

const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);

function render(app) {
  const body = [
    app.image && `<a href="${esc(app.url)}" target="_blank" rel="noopener"><img src="${esc(app.image)}" alt="${esc(app.name)}" style="max-width:100%;border-radius:12px;border:1px solid #ddd"/></a>`,
    app.description && `<p>${esc(app.description)}</p>`,
    `<p style="text-align:center"><a href="${esc(app.url)}" target="_blank" rel="noopener" style="display:inline-block;padding:12px 32px;background:#1a73e8;color:#fff;border-radius:8px;text-decoration:none;font-weight:bold">Mở app</a></p>`,
    app.repo && `<p style="font-size:90%">Mã nguồn: <a href="${esc(app.repo)}" target="_blank" rel="noopener">GitHub</a></p>`,
  ].filter(Boolean).join('\n');
  const hash = createHash('sha1').update(app.name + body).digest('hex').slice(0, 10);
  return { hash, content: `<!-- blog-app-sync:${app.id}:${hash} -->\n<div class="blog-app">\n${body}\n</div>` };
}

async function main() {
  const apps = [...manualApps(), ...(await githubApps())];
  const seen = new Set();
  const unique = apps.filter((a) => !seen.has(a.id) && seen.add(a.id));
  console.log(`Tìm thấy ${unique.length} app.`);

  const token = await googleToken();
  const auth = { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' };
  const blog = await http(`${BLOGGER}/blogs/byurl?url=${encodeURIComponent(BLOG_URL)}`, { headers: auth });

  // Gom các bài đã đăng bởi công cụ này (kể cả bản nháp)
  const existing = new Map();
  let pageToken = '';
  do {
    const q = new URLSearchParams({ labels: LABEL, maxResults: '500', fetchBodies: 'true', view: 'ADMIN' });
    q.append('status', 'live'); q.append('status', 'draft'); q.append('status', 'scheduled');
    if (pageToken) q.set('pageToken', pageToken);
    const res = await http(`${BLOGGER}/blogs/${blog.id}/posts?${q}`, { headers: auth });
    for (const p of res.items || []) {
      const m = /<!-- blog-app-sync:([^:]+):(\w+) -->/.exec(p.content || '');
      if (m) existing.set(m[1], { id: p.id, hash: m[2], url: p.url });
    }
    pageToken = res.nextPageToken;
  } while (pageToken);

  for (const app of unique) {
    await screenshot(app);
    const { hash, content } = render(app);
    const old = existing.get(app.id);
    if (old && old.hash === hash) { console.log(`= ${app.name}: không đổi`); continue; }
    const post = { title: app.name, content, labels: [LABEL] };
    if (DRY_RUN) { console.log(`${old ? '~ cập nhật' : '+ đăng mới'} (thử) ${app.name} -> ${app.url}`); continue; }
    if (old) {
      await http(`${BLOGGER}/blogs/${blog.id}/posts/${old.id}`, { method: 'PATCH', headers: auth, body: JSON.stringify(post) });
      console.log(`~ Đã cập nhật ${app.name}: ${old.url}`);
    } else {
      const res = await http(`${BLOGGER}/blogs/${blog.id}/posts/`, { method: 'POST', headers: auth, body: JSON.stringify(post) });
      console.log(`+ Đã đăng ${app.name}: ${res.url}`);
    }
  }
}

main().catch((e) => { console.error(e); process.exit(1); });
