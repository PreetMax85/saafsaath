// Two people run a whole cleanup in real browsers. Needs a running app: BASE=http://localhost:3000 node e2e/core-loop.cjs
const assert = require("node:assert/strict");
const { chromium } = require("playwright");
const BASE = process.env.BASE ?? "http://localhost:3000";
const PLACE = { latitude: 18.5231, longitude: 73.8412, accuracy: 10 };
const run = Date.now().toString(36);

(async () => {
  const browser = await chromium.launch();
  const problems = [];
  const person = async (name) => {
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, geolocation: PLACE, permissions: ["geolocation"] });
    const page = await ctx.newPage();
    page.setDefaultTimeout(12_000);
    page.on("pageerror", (e) => problems.push(`${name}: ${e.message}`));
    page.on("dialog", (d) => d.accept());
    return page;
  };
  const signUp = async (p, name) => {
    await p.getByRole("button", { name: "Create an account" }).click();
    await p.getByLabel("Your name").fill(name);
    await p.getByLabel("Email").fill(`${name.toLowerCase()}-${run}@example.com`);
    await p.getByLabel("Password").fill("a-long-password");
    await p.getByRole("button", { name: "Create account" }).click();
  };
  const agree = async (p) => {
    await p.getByLabel("I'm 18 or older").check();
    await p.getByLabel("I'll follow these rules").check();
    await p.getByRole("button", { name: "Agree and continue" }).click();
  };
  // A freshly drawn picture each time, as a phone camera would give.
  const picture = async (p, seed) => Buffer.from((await p.evaluate((s) => {
    const c = document.createElement("canvas"); c.width = 640; c.height = 480;
    const g = c.getContext("2d");
    for (let i = 0; i < 60; i++) { g.fillStyle = `hsl(${(i * 47 + s) % 360} 60% 50%)`; g.fillRect(Math.random() * 600, Math.random() * 440, 80, 60); }
    return c.toDataURL("image/jpeg").split(",")[1];
  }, seed)), "base64");
  const upload = async (p, kind) => {
    const files = p.locator('input[type="file"]');
    await files.nth(kind === "before" ? 0 : 1).setInputFiles({ name: "p.jpg", mimeType: "image/jpeg", buffer: await picture(p, kind.length * 31) });
    await p.getByText(`Add another ${kind} photo`).waitFor();
  };
  const step = (s) => console.log("ok ", s);

  const host = await person("Host"), guest = await person("Guest"), stranger = await person("Stranger");
  await host.goto(`${BASE}/new`);
  await signUp(host, "Hostia");
  await agree(host);
  await host.getByRole("button", { name: "Near me" }).click();
  await host.getByText("Shown publicly as: Shivajinagar").or(host.getByText("Shown publicly as: Deccan")).waitFor();
  await host.getByLabel("Meeting point").fill("Secret blue gate");
  await host.getByRole("button", { name: "Start cleaning now" }).click();
  await host.waitForURL(/\/c\/\w+$/);
  const url = host.url();
  const code = (await host.getByLabel("Check-in code").locator(".num").textContent()).trim();
  assert.match(code, /^\d{6}$/);
  step("host signs up, accepts safety rules and starts a live cleanup");

  await stranger.goto(url);
  const html = await stranger.content();
  assert(!html.includes("Secret blue gate") && !html.includes("18.523") && !html.includes(code));
  step("a stranger sees neither the exact place nor the code, even in page source");

  await guest.goto(url);
  await guest.getByRole("link", { name: "Log in to join" }).click();
  await signUp(guest, "Guestia");
  await guest.getByRole("link", { name: "Read the safety rules and join" }).click();
  await agree(guest);
  await guest.getByRole("button", { name: "Ask to join" }).click();
  await guest.getByText("Waiting for Hostia").waitFor();
  assert(!(await guest.content()).includes("Secret blue gate"));
  await host.getByRole("button", { name: "Accept" }).click({ timeout: 20_000 });
  await guest.getByText("Secret blue gate").waitFor({ timeout: 20_000 });
  step("guest asks to join and sees the place only once accepted");

  await guest.getByRole("button", { name: "Check in with my location" }).click();
  await guest.getByRole("button", { name: "I'm leaving now" }).waitFor();
  await guest.getByLabel("Message").fill("I'm here, orange cap");
  await guest.getByRole("button", { name: "Send" }).click();
  await host.getByText("I'm here, orange cap").waitFor({ timeout: 20_000 });
  step("guest checks in by location and chats");

  await upload(host, "before");
  await upload(host, "after");
  await host.getByText("Finish and count bags").click();
  await host.getByLabel("Bags filled").fill("3");
  await host.getByText("Handed to waste collectors").click();
  await host.getByRole("button", { name: "Finish cleanup" }).click();
  await host.getByText("bags off the street").waitFor();
  step("host adds photos and finishes");

  await stranger.goto(url);
  await stranger.getByText("bags off the street").waitFor();
  assert(!(await stranger.content()).includes("Secret blue gate"));
  const og = await stranger.request.get(`${url}/opengraph-image`);
  assert.equal(og.headers()["content-type"], "image/png");
  step("the result page is public, still without the exact place");

  assert.deepEqual(problems, []);
  await browser.close();
  console.log("All steps passed.");
})().catch((e) => { console.error(e); process.exit(1); });
