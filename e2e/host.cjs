// The host's side: change a drive, count someone without an account, add time, download attendance, and a whole class signing up at once.
// Needs a running app with demo accounts. BASE=http://localhost:3000 node e2e/host.cjs
const assert = require("node:assert/strict");
const { chromium } = require("playwright");
const BASE = process.env.BASE ?? "http://localhost:3000", SHOTS = process.env.SHOTS;

(async () => {
  const browser = await chromium.launch(), problems = [];
  const as = async (email) => {
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
    const r = await ctx.request.post(`${BASE}/api/auth/sign-in/email`, { headers: { origin: BASE }, data: { email, password: "demo-password" } });
    assert.equal(r.status(), 200);
    const p = await ctx.newPage(); p.setDefaultTimeout(12_000);
    p.on("pageerror", (e) => problems.push(e.message)); p.on("dialog", (d) => d.accept());
    return p;
  };
  const shot = (p, n) => SHOTS && p.screenshot({ path: `${SHOTS}/${n}.png`, fullPage: true });
  const step = (s) => console.log("ok ", s);

  const asha = await as("asha@demo.local"), rohan = await as("rohan@demo.local");
  await asha.goto(BASE);
  const all = await asha.evaluate(() => [...new Set([...document.querySelectorAll('a[href^="/c/"]')].map((a) => a.getAttribute("href")))]);
  let drive, livePage;
  for (const h of all) {
    if (!drive && (await (await asha.request.get(`${BASE}${h}/edit`, { maxRedirects: 0 })).status()) === 200) drive = h;
    if (!livePage && (await (await rohan.request.get(`${BASE}${h}/edit`, { maxRedirects: 0 })).status()) === 200) livePage = h;
  }
  assert(drive && livePage, "demo cleanups are missing");

  await asha.goto(`${BASE}${drive}/edit`);
  await asha.getByLabel("Meeting point").fill("New gate by the bakery");
  await asha.getByLabel("Start time").fill("08:15");
  await shot(asha, "edit");
  await asha.getByRole("button", { name: "Save changes" }).click();
  await asha.waitForURL(BASE + drive);
  await asha.getByText("New gate by the bakery").waitFor();
  await rohan.goto(`${BASE}/me`);
  await rohan.getByText(/has changed: it's now .*8:15/).first().waitFor();
  step("host changes a drive and the group hears about it");

  await rohan.goto(BASE + livePage);
  await rohan.getByLabel("Someone came without an account?").fill("=Guest 42");
  await rohan.getByRole("button", { name: "Add", exact: true }).click();
  await rohan.getByText("No account, only you see this name").first().waitFor();
  const until = () => rohan.getByText(/^Cleaning now, until/).textContent();
  const before = await until();
  await rohan.getByRole("button", { name: "Add 30 minutes" }).click();
  await rohan.waitForFunction((b) => ![...document.querySelectorAll("p")].some((p) => p.textContent === b), before);
  await shot(rohan, "host");
  const csv = await rohan.request.get(`${BASE}${livePage}/attendance`);
  assert.equal(csv.status(), 200);
  assert((await csv.text()).includes(`"'=Guest 42"`));
  assert.match(csv.headers()["content-disposition"], /filename="[a-z0-9-]+-\d{4}-\d\d-\d\d-attendance\.csv"/);
  assert.equal((await asha.request.get(`${BASE}${livePage}/attendance`)).status(), 404);
  step("host counts a guest, adds time and downloads attendance that nobody else can");

  const run = Date.now().toString(36);
  const got = await Promise.all(Array.from({ length: 40 }, async (_, i) => (await fetch(`${BASE}/api/auth/sign-up/email`, { method: "POST", headers: { origin: BASE, "content-type": "application/json" }, body: JSON.stringify({ name: `Student ${i}`, email: `class-${run}-${i}@example.com`, password: "a-long-password" }) })).status));
  assert.deepEqual(got.filter((s) => s !== 200), []);
  step("40 people on one network sign up at once");

  assert.deepEqual(problems, []);
  await browser.close();
  console.log("All steps passed.");
})().catch((e) => { console.error(e); process.exit(1); });
