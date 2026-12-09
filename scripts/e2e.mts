/**
 * Behaviour checks in a real browser against a production build.
 *   npm run e2e            (starts `next start` itself if nothing answers on BASE_URL)
 *   E2E_ONLY="site-map tracing" npm run e2e   (only the checks whose name contains it)
 * Covers what unit tests can't: deep links, keyboard control, unit switching, error copy.
 */
import { chromium } from "playwright-core";
import { spawn, type ChildProcess } from "node:child_process";
import { LOOKS } from "../src/lab/camphawk/looks.ts";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { traceProblems } from "../studio/campground-maps/trace.mjs";
import { decisionProblems } from "../src/lab/camphawk/round2/maps/decisions.ts";
import { MOCK_TOKEN, startVectorworksMock } from "./vectorworks-mock.mts";

const ROOT = join(import.meta.dirname, "..");
const BASE = process.env.BASE_URL ?? "http://localhost:3110";
// The CampHawk lab's password for a server this script starts. Against a running server, set it
// to whatever that server uses.
const LAB_PASSWORD = process.env.LAB_PASSWORD ?? "e2e-lab-password";
const up = async () => { try { return (await fetch(BASE)).status < 500; } catch { return false; } };

let server: ChildProcess | undefined;
if (!(await up())) {
  server = spawn("npx", ["next", "start", "-p", new URL(BASE).port], { cwd: ROOT, stdio: "ignore", detached: true, env: { ...process.env, LAB_PASSWORD } });
  for (let i = 0; i < 60 && !(await up()); i++) await new Promise((r) => setTimeout(r, 500));
}
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || "/opt/pw-browsers/chromium" });
const results: string[] = [];
// E2E_ONLY=<text> runs only the checks whose name contains it (for a mutation run, say).
const ONLY = process.env.E2E_ONLY;
async function check(name: string, fn: () => Promise<void>) {
  if (ONLY && !name.includes(ONLY)) return;
  try { await fn(); results.push(`ok   ${name}`); } catch (e) { results.push(`FAIL ${name}\n     ${(e as Error).message.split("\n").slice(0, 4).join(" / ")}`); }
}
try {
  const page = await browser.newPage();
  await page.addInitScript("globalThis.__name = (f) => f");
  const leftTension = () => page.locator("section[aria-label=Results] .text-title").first().innerText();

  await check("deep link loads the rig from the URL (2,000 lb off-center → 1,602 lb)", async () => {
    await page.goto(`${BASE}/workshop/bridle-calculator?span=12&load=2000&x=4&drop=6&rise=0&u=imperial`);
    await page.waitForFunction(() => document.querySelector("section[aria-label=Results] .text-title")?.textContent?.includes("1,602"));
  });

  await check("arrow keys on the bridle point move it 0.1 per press", async () => {
    const handle = page.getByRole("slider", { name: "Bridle point" });
    await handle.focus();
    for (let i = 0; i < 10; i++) await page.keyboard.press("ArrowRight");
    assert.equal(await handle.getAttribute("aria-valuenow"), "5");
  });

  await check("switching to m · kg converts the rig (it doesn’t just relabel it)", async () => {
    await page.goto(`${BASE}/workshop/bridle-calculator?span=12&load=2000&x=4&drop=6&rise=0&u=imperial`);
    await page.waitForFunction(() => document.querySelector("section[aria-label=Results] .text-title")?.textContent?.includes("1,602"));
    await page.getByRole("radio", { name: /m · kg/ }).click();
    assert.equal(await page.getByLabel("Span between beams").inputValue(), "3.7");
    assert.equal(await page.getByLabel("Load").inputValue(), "907");
    assert.match(await leftTension(), /^727/);
    assert.match(page.url(), /u=metric/);
  });

  await check("typing something that isn’t a number explains it in words and shows no stale tension", async () => {
    await page.getByLabel("Span between beams").fill("abc");
    await page.getByText("Enter a number.").waitFor();
    await page.getByText("Fix the highlighted measurement to see tensions.").waitFor();
    assert.match(await leftTension(), /^–/);
    // Leaving the field keeps the bad draft and its error; it doesn't snap back to an old number.
    await page.getByLabel("Span between beams").blur();
    assert.equal(await page.getByLabel("Span between beams").inputValue(), "abc");
    assert.match(await leftTension(), /^–/);
  });

  await check("impossible geometry is explained with ✕ and shows no fake tension", async () => {
    await page.goto(`${BASE}/workshop/bridle-calculator?span=10&load=500&x=0&drop=5&rise=0&u=imperial`);
    await page.getByRole("region", { name: "Results" }).getByText("Keep the bridle point between the two beams.").waitFor();
    assert.match(await leftTension(), /^–/);
  });

  await check("home: the primary action reaches the workshop", async () => {
    await page.goto(BASE);
    await page.getByRole("link", { name: /Enter the workshop/ }).click();
    await page.waitForURL(/\/workshop$/);
    await page.getByRole("heading", { name: "Tools", level: 1 }).waitFor();
  });

  await check("study: a wrong answer says so in words, shows the key and the working, and survives a reload", async () => {
    await page.goto(`${BASE}/workshop/etcp-rigger-study/practice/a`);
    await page.evaluate(() => localStorage.clear());
    await page.reload();
    const q2 = page.locator("#a02");
    await q2.getByRole("button", { name: /60°/ }).click();
    await q2.getByText("Not quite. The answer is C.").waitFor();
    await q2.getByText("Your answer · incorrect").waitFor(); // icon + word, with the state name for screen readers
    await q2.getByText("Correct answer").waitFor();
    await page.getByText("1 of 25 answered").waitFor();
    await page.reload();
    await page.locator("#a02").getByText("Not quite. The answer is C.").waitFor();
    await page.getByText("1 of 25 answered").waitFor();
  });

  await check("study: an answer can’t be changed once it’s locked in", async () => {
    const q2 = page.locator("#a02");
    await q2.getByRole("button", { name: /120°/ }).click({ force: true }); // aria-disabled, so Playwright would refuse
    await page.getByText("1 of 25 answered").waitFor();
    assert.equal(await q2.getByText("Not quite. The answer is C.").count(), 1);
  });

  // ---- Private area: password-only sign-in, session cookie, lock on every path and file ----
  type Opts = Parameters<typeof browser.newContext>[0];
  async function fresh(opts: Opts = {}) {
    const ctx = await browser.newContext(opts);
    const p = await ctx.newPage();
    await p.addInitScript("globalThis.__name = (f) => f");
    return { ctx, p };
  }
  async function signIn(p: import("playwright-core").Page, password = LAB_PASSWORD) {
    await p.getByLabel("Password", { exact: true }).fill(password);
    await p.getByLabel("Password", { exact: true }).press("Enter");
  }

  await check("private: the Private tab sits next to Home and Workshop, and is marked current on private pages", async () => {
    const { ctx, p } = await fresh();
    for (const path of ["/", "/workshop"]) {
      await p.goto(BASE + path);
      const nav = p.getByRole("navigation", { name: "Main" });
      assert.deepEqual(await nav.getByRole("link").allInnerTexts(), ["Home", "Workshop", "Private"]);
      assert.equal(await nav.getByRole("link", { name: "Private" }).getAttribute("aria-current"), null);
    }
    await p.getByRole("navigation", { name: "Main" }).getByRole("link", { name: "Private" }).click();
    await p.waitForURL(/\/private\/sign-in\?next=%2Fprivate$/);
    assert.equal(await p.getByRole("navigation", { name: "Main" }).getByRole("link", { name: "Private" }).getAttribute("aria-current"), "page");
    await ctx.close();
  });

  await check("private: the sign-in page asks for a password and nothing else, in the site’s own design", async () => {
    const { ctx, p } = await fresh();
    await p.goto(`${BASE}/private`);
    await p.waitForURL(/\/private\/sign-in/);
    await p.getByRole("heading", { level: 1, name: "Enter the password" }).waitFor();
    const fields = p.locator("input:not([type=hidden])");
    assert.equal(await fields.count(), 1, "exactly one visible field");
    assert.equal(await fields.first().getAttribute("type"), "password");
    assert.equal(await fields.first().getAttribute("autocomplete"), "current-password");
    assert.equal(await p.locator("[autocomplete=username], input[name=username], input[type=email]").count(), 0);
    assert.equal(await p.evaluate(() => document.activeElement?.id), "password", "the field has focus on arrival");
    assert.ok(await p.getByRole("navigation", { name: "Main" }).isVisible(), "site header is there");
    await ctx.close();
  });

  await check("private: empty and wrong passwords are explained in words, and the field is ready again", async () => {
    const { ctx, p } = await fresh();
    await p.goto(`${BASE}/private/sign-in`);
    await p.getByRole("button", { name: /Unlock/ }).click();
    await p.getByText("Enter the password.").waitFor();
    await signIn(p, "not the password");
    await p.getByText("That password didn’t work. Try again.").waitFor();
    await p.getByText(/Problem: That password didn’t work/).waitFor(); // ✕ icon + word, state named for screen readers
    const field = p.getByLabel("Password", { exact: true });
    assert.equal(await field.inputValue(), "", "the wrong password is cleared");
    assert.equal(await field.getAttribute("aria-invalid"), "true");
    assert.equal(await p.evaluate(() => document.activeElement?.id), "password", "focus is back in the field");
    assert.match(p.url(), /\/private\/sign-in/);
    assert.equal((await ctx.cookies()).filter((c) => c.name === "fw_private").length, 0, "no session on failure");
    await field.pressSequentially("n");
    assert.equal(await p.getByText("That password didn’t work. Try again.").count(), 0, "typing again clears the message");
    assert.equal(await field.getAttribute("aria-invalid"), null);
    await ctx.close();
  });

  await check("private: Show / Hide reveals the password and says which state it’s in", async () => {
    const { ctx, p } = await fresh();
    await p.goto(`${BASE}/private/sign-in`);
    const field = p.getByLabel("Password", { exact: true });
    await field.fill("abc");
    const toggle = p.getByRole("button", { name: /Show password/ });
    assert.equal(await toggle.getAttribute("aria-pressed"), "false");
    await toggle.click();
    assert.equal(await field.getAttribute("type"), "text");
    assert.equal(await p.getByRole("button", { name: /Hide password/ }).getAttribute("aria-pressed"), "true");
    await p.getByRole("button", { name: /Hide password/ }).click();
    assert.equal(await field.getAttribute("type"), "password");
    await ctx.close();
  });

  await check("private: the right password (Enter key) opens Private; the session cookie is HttpOnly, Secure, Lax, /private only", async () => {
    const { ctx, p } = await fresh();
    const problems: string[] = [];
    p.on("console", (m) => { if (m.type() === "error" || m.type() === "warning") problems.push(`${m.type()}: ${m.text()}`); });
    p.on("pageerror", (e) => problems.push(`pageerror: ${e.message}`));
    await p.goto(`${BASE}/private`);
    await signIn(p);
    await p.waitForURL(`${BASE}/private`);
    await p.getByRole("heading", { level: 1, name: "Private" }).waitFor();
    const c = (await ctx.cookies()).find((x) => x.name === "fw_private");
    assert.ok(c, "session cookie set");
    assert.equal(c.httpOnly, true);
    assert.equal(c.secure, true);
    assert.equal(c.sameSite, "Lax");
    assert.equal(c.path, "/private");
    const days = (c.expires * 1000 - Date.now()) / 86_400_000;
    assert.ok(days > 29.9 && days <= 30, `expires in ${days.toFixed(2)} days`);
    await p.getByRole("link", { name: /CampHawk lab/ }).click();
    await p.waitForURL(`${BASE}/private/camphawk/golden-hour`);
    await p.getByRole("heading", { level: 1, name: "The campsite you wanted is already booked. We wait for it." }).waitFor();
    await p.getByRole("link", { name: /Private/ }).first().click();
    await p.waitForURL(`${BASE}/private`);
    assert.deepEqual(problems, [], "console stayed clean through sign-in, Private and the lab");
    await ctx.close();
  });

  await check("private: a deep link brings you back to where you were headed after signing in", async () => {
    const { ctx, p } = await fresh();
    await p.goto(`${BASE}/private/camphawk`);
    await p.waitForURL(/next=%2Fprivate%2Fcamphawk/);
    await signIn(p);
    await p.waitForURL(`${BASE}/private/camphawk`);
    await p.getByRole("heading", { level: 1, name: "The campsite you wanted is already booked. We wait for it." }).waitFor();
    await ctx.close();
  });

  await check("private: the old /lab/camphawk link still arrives (through sign-in)", async () => {
    const { ctx, p } = await fresh();
    await p.goto(`${BASE}/lab/camphawk`);
    await p.waitForURL(/\/private\/sign-in\?next=%2Fprivate%2Fcamphawk/);
    await signIn(p);
    await p.waitForURL(`${BASE}/private/camphawk`);
    await ctx.close();
  });

  await check("private: ?next can’t send you anywhere outside the private area", async () => {
    for (const next of ["//evil.example/private", "https://evil.example", "/workshop", "/private/sign-in"]) {
      const { ctx, p } = await fresh();
      await p.goto(`${BASE}/private/sign-in?next=${encodeURIComponent(next)}`);
      await signIn(p);
      await p.waitForURL(`${BASE}/private`);
      await ctx.close();
    }
  });

  await check("private: files need the session too, and a forged cookie gets you nowhere", async () => {
    const img = `${BASE}/private/camphawk/hero-bg.webp`;
    assert.equal((await fetch(img, { redirect: "manual" })).status, 401);
    const forged = await fetch(`${BASE}/private`, { redirect: "manual", headers: { Cookie: "fw_private=v1.99999999999999.forged" } });
    assert.equal(forged.status, 307);
    assert.match(forged.headers.get("location") ?? "", /\/private\/sign-in/);
    const { ctx, p } = await fresh();
    await p.goto(`${BASE}/private`);
    await signIn(p);
    await p.waitForURL(`${BASE}/private`);
    const withSession = await ctx.request.get(img);
    assert.equal(withSession.status(), 200);
    assert.match(withSession.headers()["x-robots-tag"] ?? "", /noindex/);
    await ctx.close();
  });

  await check("private: Sign out forgets this device", async () => {
    const { ctx, p } = await fresh();
    await p.goto(`${BASE}/private`);
    await signIn(p);
    await p.waitForURL(`${BASE}/private`);
    await p.getByRole("button", { name: "Sign out" }).click();
    await p.waitForURL(`${BASE}/`);
    assert.equal((await ctx.cookies()).filter((c) => c.name === "fw_private").length, 0);
    await p.goto(`${BASE}/private`);
    await p.waitForURL(/\/private\/sign-in/);
    await ctx.close();
  });

  await check("private: signing in works with JavaScript turned off", async () => {
    const { ctx, p } = await fresh({ javaScriptEnabled: false });
    await p.goto(`${BASE}/private/camphawk`);
    await p.getByLabel("Password", { exact: true }).fill("not the password");
    await p.getByRole("button", { name: /Unlock/ }).click();
    await p.getByText("That password didn’t work. Try again.").waitFor();
    await p.getByLabel("Password", { exact: true }).fill(LAB_PASSWORD);
    await p.getByRole("button", { name: /Unlock/ }).click();
    await p.waitForURL(`${BASE}/private/camphawk`);
    await ctx.close();
  });

  await check("lab looks: every look renders its art, with a clean console", async () => {
    const { ctx, p } = await fresh({ viewport: { width: 1440, height: 900 } });
    const errors: string[] = [];
    p.on("pageerror", (e) => errors.push(String(e)));
    p.on("console", (m) => { if (m.type() === "error") errors.push(m.text()); });
    await p.goto(`${BASE}/private/camphawk`);
    await signIn(p);
    await p.waitForURL(`${BASE}/private/camphawk`);
    for (const look of LOOKS) {
      await p.goto(`${BASE}/private/camphawk?look=${look.id}`, { waitUntil: "networkidle" });
      assert.equal(await p.locator(".look").getAttribute("data-look"), look.id);
      await p.getByRole("heading", { level: 1, name: /already booked/ }).waitFor();
      if (look.art) {
        const art = p.locator(look.id === "topo" ? ".look-map img" : ".look-scene img");
        await art.waitFor({ state: "attached" });
        assert.ok(await art.evaluate((img: HTMLImageElement) => img.complete && img.naturalWidth > 0), `${look.id}: art loaded`);
        assert.match(await art.evaluate((img: HTMLImageElement) => img.currentSrc), /-desktop\.webp$|painted-valley\.webp$/, `${look.id}: desktop crop on desktop`);
      }
    }
    assert.deepEqual(errors, []);
    await ctx.close();
  });

  await check("lab round 2: both directions render their hero art, search and every pricing view, with a clean console", async () => {
    const { ctx, p } = await fresh({ viewport: { width: 1440, height: 900 } });
    const errors: string[] = [];
    p.on("pageerror", (e) => errors.push(String(e)));
    p.on("console", (m) => { if (m.type() === "error") errors.push(m.text()); });
    await p.goto(`${BASE}/private/camphawk/golden-hour`);
    await signIn(p);
    await p.waitForURL(`${BASE}/private/camphawk/golden-hour`);
    for (const [path, hero] of [["golden-hour", "img.gh-photo"], ["trail-poster", ".tp-print img"]] as const) {
      await p.goto(`${BASE}/private/camphawk/${path}`, { waitUntil: "networkidle" });
      await p.getByRole("heading", { level: 1, name: /already booked/ }).waitFor();
      const art = p.locator(hero).first();
      assert.ok(await art.evaluate((img: HTMLImageElement) => img.complete && img.naturalWidth > 0), `${path}: hero art loaded`);
      assert.match(await art.evaluate((img: HTMLImageElement) => img.currentSrc), /\/round2\/[ab][12]-/, `${path}: round-2 art`);
      await p.getByRole("search").getByRole("button", { name: "Search campgrounds" }).waitFor();
      // The three pricing branches still switch, in the new layout.
      await p.getByRole("heading", { level: 2, name: /Watching starts at/ }).waitFor();
      await p.getByRole("radio", { name: "Subscriber" }).click();
      await p.getByRole("heading", { level: 2, name: /all set/ }).waitFor();
      await p.getByRole("radio", { name: "In the app" }).click();
      await p.getByRole("heading", { level: 2, name: /needs a subscription/ }).waitFor();
    }
    // Golden hour rewrites CampHawk's "any N nights" for campers; a silent no-op replace would
    // leave the system wording on the page.
    await p.goto(`${BASE}/private/camphawk/golden-hour`, { waitUntil: "networkidle" });
    await p.getByRole("radio", { name: "Signed out" }).click();
    const text = await p.locator("main").innerText();
    assert.doesNotMatch(text, /any N nights/, "golden hour: no system wording");
    assert.match(text, /how many nights you need inside a window/, "golden hour: step 2 reworded");
    assert.match(text, /how many nights you need, anywhere in a window/, "golden hour: pricing reworded");
    // The header carries the golden-sky badge, and it loads through the private sign-in.
    const badge = p.locator("header img").first();
    assert.ok(await badge.evaluate((img: HTMLImageElement) => img.complete && img.naturalWidth > 0), "golden hour: badge loaded");
    assert.match(await badge.evaluate((img: HTMLImageElement) => img.currentSrc), /\/round2\/badge-golden-\d+\.webp$/, "golden hour: golden badge");
    assert.deepEqual(errors, []);
    await ctx.close();
  });

  await check("lab site map: the picked night's open sites are pins, Find rings any site by number, and zoom pans", async () => {
    const { ctx, p } = await fresh({ viewport: { width: 390, height: 844 } });
    const errors: string[] = [];
    p.on("pageerror", (e) => errors.push(String(e)));
    p.on("console", (m) => { if (m.type() === "error") errors.push(m.text()); });
    await p.goto(`${BASE}/private/camphawk/golden-hour/campground`);
    await signIn(p);
    await p.waitForURL(`${BASE}/private/camphawk/golden-hour/campground`);
    const map = p.getByRole("region", { name: "Site map" });
    // The first open night (Jul 9) is picked and has one open site: its pin is a button, pressed,
    // and its details offer Book.
    const pin = map.getByRole("button", { name: "Site 117, open on Thursday, July 9" });
    assert.equal(await pin.getAttribute("aria-pressed"), "true");
    await map.getByRole("link", { name: "Book Site 117 (opens the booking site)" }).waitFor();
    // Another night: its two sites become the pins; picking one shows its facts.
    await p.getByRole("button", { name: /July 27, 2 sites open/ }).click();
    assert.equal(await map.getByRole("button", { name: /open on Monday, July 27/ }).count(), 2);
    await map.getByRole("button", { name: "Site 101, open on Monday, July 27" }).click();
    await map.getByRole("heading", { level: 3, name: "Site 101" }).waitFor();
    await map.getByText("Vehicles up to 35 ft").waitFor();
    // Find: a site that isn't open is ringed and said so; one that doesn't exist is said so.
    await map.getByLabel("Find a site", { exact: true }).fill("157");
    await map.getByRole("button", { name: "Find" }).click();
    await map.getByText("Site 157 is ringed on the map. It isn’t open on Monday, July 27.").waitFor();
    await map.getByLabel("Find a site", { exact: true }).fill("999");
    await map.getByRole("button", { name: "Find" }).click();
    await map.getByText("There’s no site “999” at Upper Pines.").waitFor();
    // Zoom draws the map wider than its frame, which scrolls instead of growing.
    const zoom = map.getByRole("button", { name: /^Zoom in/ });
    await zoom.click();
    assert.equal(await map.getByRole("button", { name: "Whole map" }).getAttribute("aria-pressed"), "true");
    const { frame, inner, page } = await p.evaluate(() => {
      const svg = document.querySelector('section[aria-labelledby="site-map-h"] svg[role="img"]')!;
      const inner = svg.parentElement!, frame = inner.parentElement!;
      return { frame: frame.clientWidth, inner: inner.getBoundingClientRect().width, page: document.documentElement.scrollWidth };
    });
    assert.ok(inner >= 1600 && frame < 400, `zoomed drawing ${inner}px in a ${frame}px frame`);
    assert.ok(page <= 390, `the page itself must not scroll sideways (${page}px)`);
    // A campground with no drawn map hands off without claiming the provider has one.
    await p.getByRole("combobox", { name: "Site map" }).selectOption("none");
    await p.getByText("We haven’t drawn a map of Upper Pines yet. You can see its sites on Recreation.gov.").waitFor();
    assert.deepEqual(errors, []);
    await ctx.close();
  });

  await check("lab site-map review: the queue filters, a map opens with its checks and the aerial check, and a decision sticks", async () => {
    const { ctx, p } = await fresh({ viewport: { width: 390, height: 844 } });
    const errors: string[] = [];
    p.on("pageerror", (e) => errors.push(String(e)));
    p.on("console", (m) => { if (m.type() === "error") errors.push(m.text()); });
    // The aerial photo is live (USGS, or IIPP in Alaska and Hawaii); here it's a stand-in so the check needs no network.
    await p.route(/imagery\.(nationalmap|geoplatform)\.gov/, (r) => r.fulfill({ status: 200, contentType: "image/png", body: Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==", "base64") }));
    // The sample (wave 0): the newest wave is the page's default, so ask for it.
    const url = `${BASE}/private/camphawk/golden-hour/admin/site-maps?wave=0`;
    await p.goto(url);
    await signIn(p);
    await p.waitForURL(url);
    await p.getByRole("heading", { level: 1, name: "Site maps" }).waitFor();
    await p.getByText("Ready on their own", { exact: true }).waitFor();
    // A filter shows exactly the maps it counts, and is kept in the URL.
    const filter = p.getByRole("button", { name: /^Needs a look \d+$/ });
    const count = Number((await filter.innerText()).match(/\d+/)![0]);
    await filter.click();
    assert.equal(await filter.getAttribute("aria-pressed"), "true");
    await p.waitForURL(/show=review/);
    const cards = p.locator("main ul li h3 a");
    assert.equal(await cards.count(), count);
    // Each card leads with its first look over the photo (shape and word), then the check.
    assert.equal(await p.locator("main ul li").filter({ hasText: /^(Good|Usable, roads incomplete|Not usable as drawn|Can’t tell from the photo)/ }).count(), count);
    assert.equal(await p.locator("main ul li").filter({ hasText: "Checks:" }).count(), count);
    // Open one: its checks, the aerial check (photo loaded, sites on top), and a decision.
    const name = (await cards.first().innerText()).trim();
    await cards.first().click();
    await p.getByRole("heading", { level: 1, name }).waitFor();
    assert.equal(await p.getByRole("region", { name: "The automatic checks" }).locator("table tbody tr").count(), 8);
    await p.getByRole("img", { name: new RegExp(`^Aerial photo of ${name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}`) }).waitFor();
    await p.getByRole("button", { name: "Sites and roads on top" }).waitFor();
    // At 390 the decision follows the photo (the copy beside the header is hidden there). The
    // owner's decisions are recorded with the maps (maps/decisions/), so this one is decided already.
    const decision = p.getByRole("region", { name: "Your decision" });
    assert.equal(await decision.count(), 1);
    await decision.getByText(/^Recorded with the maps, /).waitFor();
    // Undo reopens even a recorded decision, in this browser; deciding again records the click.
    await decision.getByRole("button", { name: "Undo" }).click();
    await decision.getByRole("button", { name: "Keep it hidden" }).click();
    await decision.getByText("You kept it hidden").waitFor();
    assert.equal(await decision.getByText(/^Recorded with the maps/).count(), 0);
    // The phone page never scrolls sideways (the checks table scrolls inside its panel).
    assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= 390), "page scrolls sideways at 390px");
    // Back in the queue, the card says so; Undo, then the recorded call again, restores it.
    await p.getByRole("link", { name: "All maps" }).click();
    await p.locator("main ul li").filter({ hasText: name }).getByText("You kept it hidden").waitFor();
    await p.locator("main ul li h3 a", { hasText: name }).click();
    await p.getByRole("region", { name: "Your decision" }).getByRole("button", { name: "Undo" }).click();
    await p.getByRole("region", { name: "Your decision" }).getByRole("button", { name: "Approve map" }).click();
    await p.getByRole("region", { name: "Your decision" }).getByText(/^Recorded with the maps, /).waitFor();
    assert.deepEqual(errors, []);
    await ctx.close();
  });

  await check("lab site-map layouts: a split listing switches area by number, list and Find a site; a single unit shows where it is", async () => {
    const { ctx, p } = await fresh({ viewport: { width: 1280, height: 900 } });
    const errors: string[] = [];
    p.on("pageerror", (e) => errors.push(String(e)));
    await p.route(/nationalmap\.gov/, (r) => r.fulfill({ status: 200, contentType: "image/png", body: Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==", "base64") }));
    const url = `${BASE}/private/camphawk/golden-hour/admin/site-maps/layouts?split=pick&s=233626&unit=card&u=234334`;
    await p.goto(url);
    await signIn(p);
    await p.waitForURL(url);
    await p.getByRole("heading", { level: 2, name: /^Area 1: / }).waitFor();
    // The list and the overview's numbers pick the same area, said by aria-pressed, not colour.
    const list = p.getByRole("group", { name: "Areas" });
    await list.getByRole("button").nth(2).click();
    await p.getByRole("heading", { level: 2, name: /^Area 3: / }).waitFor();
    assert.equal(await list.getByRole("button").nth(2).getAttribute("aria-pressed"), "true");
    await p.getByRole("button", { name: /^Area 2: / }).click();
    await p.getByRole("heading", { level: 2, name: /^Area 2: / }).waitFor();
    await p.getByRole("navigation", { name: "Areas" }).getByRole("button", { name: "Area 3" }).click();
    await p.getByRole("heading", { level: 2, name: /^Area 3: / }).waitFor();
    // Find a site that's in another area: the page switches to it and rings it there.
    const area1 = (await p.getByRole("heading", { level: 2, name: /^Area 3: / }).innerText());
    assert.ok(area1);
    await p.getByRole("textbox", { name: "Find a site" }).fill("001");
    await p.getByRole("button", { name: "Find", exact: true }).click();
    await p.getByRole("heading", { level: 2, name: /^Area 1: / }).waitFor();
    await p.getByText("Site 001 is ringed on the map.").waitFor();
    // The single unit: what it is, the nearest trail and road, and where.
    const unit = p.getByRole("region", { name: "Where it is", exact: true });
    await unit.getByText("What it is").waitFor();
    await unit.getByText("Nearest road on the map").waitFor();
    await unit.getByRole("link", { name: /Open in a maps app/ }).waitFor();
    assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= 1280));
    assert.deepEqual(errors, []);
    await ctx.close();
  });

  await check("lab site-map layouts: a first-come campground says how to get a site, keys its map, and a closed one gives no steps", async () => {
    const { ctx, p } = await fresh({ viewport: { width: 390, height: 844 } });
    const errors: string[] = [];
    p.on("pageerror", (e) => errors.push(String(e)));
    await p.route(/nationalmap\.gov/, (r) => r.fulfill({ status: 200, contentType: "image/png", body: Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==", "base64") }));
    const base = `${BASE}/private/camphawk/golden-hour/admin/site-maps/layouts`;
    await p.goto(`${base}?fc=glance&f=10165280`);
    await signIn(p);
    await p.waitForURL(`${base}?fc=glance&f=10165280`);
    // Elbert Creek: mapped, so the key says what the hatching is, in words; three steps; facts.
    const fc = p.getByRole("region", { name: "Where it is, and how to get a site" });
    await fc.getByText("First come, first served").waitFor();
    await fc.getByRole("list", { name: "Map key" }).getByText("The campground’s area").waitFor();
    assert.equal(await fc.getByText("How to get a site", { exact: true }).count(), 1);
    await fc.getByText("17 sites, by Recreation.gov’s description.").waitFor();
    // A closed listing: the notice in words, and no steps to take a site there.
    await p.getByRole("group", { name: "Example" }).last().getByRole("button", { name: "Closed" }).click();
    const closed = p.getByRole("region", { name: "Where it is, and how to get a site" });
    await closed.getByRole("note").getByText("Closed.").waitFor();
    assert.equal(await closed.getByText("How to get a site", { exact: true }).count(), 0);
    // Direction B on a phone: the steps as a list, the map under them; nothing runs off the page.
    await p.getByRole("button", { name: "B · Steps first, then a wide map" }).click();
    await p.getByRole("button", { name: "17 sites, mapped area, restrooms" }).click();
    await p.getByRole("region", { name: "No reservations here" }).getByText("Take an open site.").waitFor();
    assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= 390));
    assert.deepEqual(errors, []);
    await ctx.close();
  });

  await check("lab site-map review: a split listing shows campers its areas and each area's checks; one kept as one map stays one", async () => {
    const { ctx, p } = await fresh({ viewport: { width: 1280, height: 900 } });
    const errors: string[] = [];
    p.on("pageerror", (e) => errors.push(String(e)));
    const url = `${BASE}/private/camphawk/golden-hour/admin/site-maps?wave=1&id=233626`;
    await p.goto(url);
    await signIn(p);
    await p.waitForURL(url);
    // Seven Points: recorded as areas by the build, shown one area at a time, and checked per area.
    await p.getByRole("heading", { level: 2, name: /^Area 1: / }).waitFor();
    const areas = await p.getByRole("group", { name: "Areas" }).getByRole("button").count();
    assert.ok(areas >= 2, `${areas} areas`);
    const checks = p.getByRole("region", { name: new RegExp(`^Each area’s checks \\(${areas} areas\\)$`) });
    assert.equal(await checks.getByRole("listitem").count(), areas);
    // Strawberry Bay spreads over 1.5 km, but the owner approved it as one map: no areas.
    const one = `${BASE}/private/camphawk/golden-hour/admin/site-maps?wave=1&id=231932`;
    await p.goto(one);
    await p.getByRole("heading", { level: 2, name: "Site map" }).waitFor();
    assert.equal(await p.getByRole("group", { name: "Areas" }).count(), 0);
    assert.equal(await p.getByRole("region", { name: /^Each area’s checks/ }).count(), 0);
    assert.deepEqual(errors, []);
    await ctx.close();
  });

  await check("lab site-map waves: the newest wave by default, filters in the URL, Show more, and decisions downloaded as a file the tests accept", async () => {
    // The newest wave is the default; read which it is rather than assume one.
    const newest = Math.max(...JSON.parse(readFileSync(join(import.meta.dirname, "../src/lab/camphawk/round2/maps/waves.json"), "utf8")).waves.map((w: { wave: number }) => w.wave));
    const nn = String(newest).padStart(2, "0");
    const manifest = JSON.parse(readFileSync(join(import.meta.dirname, `../public/private/camphawk/maps/waves/wave-${nn}.json`), "utf8"));
    const built = manifest.entries.filter((e: { error?: string }) => !e.error);
    const { ctx, p } = await fresh({ viewport: { width: 1440, height: 900 }, acceptDownloads: true });
    const errors: string[] = [];
    p.on("pageerror", (e) => errors.push(String(e)));
    p.on("console", (m) => { if (m.type() === "error") errors.push(m.text()); });
    await p.route(/imagery\.(nationalmap|geoplatform)\.gov/, (r) => r.fulfill({ status: 200, contentType: "image/png", body: Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==", "base64") }));
    const url = `${BASE}/private/camphawk/golden-hour/admin/site-maps`;
    await p.goto(url);
    await signIn(p);
    await p.waitForURL(url);
    // No ?wave= opens the newest; its manifest is fetched, so wait for it.
    await p.getByRole("heading", { level: 2, name: `The ${built.length} maps` }).waitFor();
    assert.equal(await p.getByRole("combobox", { name: "Wave" }).inputValue(), String(newest));
    // 48 cards, then Show more reveals the rest.
    const cards = p.locator("main ul li h3 a");
    assert.equal(await cards.count(), Math.min(48, built.length));
    if (built.length > 48) {
      await p.getByRole("button", { name: /^Show \d+ more/ }).click();
      assert.equal(await cards.count(), Math.min(96, built.length));
    }
    // Filter by agency: the URL keeps it, the count says how many, every card is that agency.
    const agency = "Forest Service";
    const want = built.filter((e: { agency: string }) => e.agency === agency).length;
    await p.getByLabel("Agency").selectOption(agency);
    await p.waitForURL(/agency=Forest\+Service/);
    // When every map in the wave is that agency's (wave 42: two Forest Service maps), the status says "All N".
    const matchText = want === built.length ? `All ${built.length} maps.` : `${want} of ${built.length} maps match.`;
    await p.getByText(matchText).waitFor();
    assert.equal(await p.locator("main ul li").filter({ hasText: "Forest Service" }).count(), Math.min(want, 48));
    // A reload keeps the wave and the filter.
    await p.reload();
    await p.getByText(matchText).waitFor();
    assert.equal(await p.getByLabel("Agency").inputValue(), agency);
    await p.getByRole("button", { name: "Clear the filter" }).click();
    await p.getByText(`All ${built.length} maps.`).waitFor();
    // A card opens its map.
    const first = (await cards.first().innerText()).trim();
    await cards.first().click();
    await p.getByRole("heading", { level: 1, name: first }).waitFor();
    assert.match(p.url(), new RegExp(`wave=${newest}&id=`));
    // Decide a map with no recorded decision, then download the wave's decisions: the file keeps
    // every recorded one, adds this, and is what decisions.test.mts accepts.
    const recordedFile = join(import.meta.dirname, `../src/lab/camphawk/round2/maps/decisions/wave-${nn}.json`);
    const recorded: { id: string; decision: string }[] = existsSync(recordedFile) ? JSON.parse(readFileSync(recordedFile, "utf8")).decisions : [];
    // A map not already hidden (undecided, or approved): keeping it hidden is then a change.
    const id = built.map((e: { id: string }) => e.id).find((x: string) => recorded.find((d) => d.id === x)?.decision !== "hidden")!;
    assert.ok(id, `every map in wave ${newest} is already hidden`);
    const wasRecorded = recorded.some((d) => d.id === id);
    await p.goto(`${BASE}/private/camphawk/golden-hour/admin/site-maps?wave=${newest}&id=${id}`);
    const box = p.getByRole("complementary", { name: "Review" }).getByRole("region", { name: "Your decision" });
    // A decision recorded with the maps is reopened with Undo first.
    if (wasRecorded) await box.getByRole("button", { name: "Undo" }).click();
    await box.getByRole("button", { name: "Keep it hidden" }).click();
    await box.getByText("You kept it hidden").waitFor();
    await p.getByRole("link", { name: "All maps" }).click();
    await p.getByRole("heading", { level: 2, name: "Your decisions on this wave" }).waitFor();
    const [dl] = await Promise.all([p.waitForEvent("download"), p.getByRole("button", { name: "Download decisions" }).click()]);
    assert.equal(dl.suggestedFilename(), `wave-${nn}.json`);
    const file = JSON.parse(readFileSync((await dl.path())!, "utf8"));
    assert.ok(built.some((e: { id: string }) => e.id === id), `${id} is in wave ${newest}`);
    assert.equal(file.wave, newest);
    const got = new Map(file.decisions.map((d: { id: string; decision: string }) => [d.id, d.decision]));
    assert.equal(got.get(id), "hidden");
    assert.equal(got.size, recorded.length + (wasRecorded ? 0 : 1));
    for (const d of recorded) if (d.id !== id) assert.equal(got.get(d.id), d.decision, d.id);
    assert.deepEqual(decisionProblems(file, new Set(manifest.entries.map((e: { id: string }) => e.id))), []);
    assert.deepEqual(errors, []);
    await ctx.close();
  });

  await check("lab site-map tracing: roads and a restroom traced by mouse and keyboard, kept, previewed and downloaded as a file the build accepts", async () => {
    const { ctx, p } = await fresh({ viewport: { width: 1440, height: 900 }, acceptDownloads: true });
    const errors: string[] = [];
    p.on("pageerror", (e) => errors.push(String(e)));
    p.on("console", (m) => { if (m.type() === "error") errors.push(m.text()); });
    await p.route(/imagery\.(nationalmap|geoplatform)\.gov/, (r) => r.fulfill({ status: 200, contentType: "image/png", body: Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==", "base64") }));
    // Dog Creek: no trace built in, so the tool starts empty.
    const url = `${BASE}/private/camphawk/golden-hour/admin/site-maps?id=233488&tool=trace`;
    await p.goto(url);
    await signIn(p);
    await p.waitForURL(url);
    const area = p.getByRole("application", { name: /^Tracing area/ });
    await area.waitFor();
    await p.getByText("Nothing traced yet").waitFor();
    const status = p.locator("p[aria-live=polite]");
    // Three clicks and Finish: one road.
    // Snapping off, so every point lands exactly where it was put (checked in the file below).
    await p.getByRole("checkbox", { name: "Snap to roads" }).uncheck();
    // Clicks relative to the photo (Playwright scrolls each into view: the photo is taller than the window).
    const box = (await area.boundingBox())!;
    const at = (fx: number, fy: number) => area.click({ position: { x: box.width * fx, y: box.height * fy } });
    for (const [fx, fy] of [[0.3, 0.3], [0.5, 0.5], [0.7, 0.4]]) await at(fx, fy);
    await status.filter({ hasText: "Road 1: 3 points" }).waitFor();
    await p.getByRole("button", { name: "Finish road" }).click();
    await status.filter({ hasText: /^Road 1 finished: 3 points, \d+ m\.$/ }).waitFor();
    assert.equal(await p.getByRole("button", { name: "Finish road" }).count(), 0, "nothing left to finish");
    // A restroom.
    await p.getByRole("group", { name: "Draw" }).getByRole("button", { name: "Restroom" }).click();
    await at(0.45, 0.7);
    await status.filter({ hasText: "Restroom placed." }).waitFor();
    // The keyboard way: a second road from the cross, Escape to finish.
    await p.getByRole("group", { name: "Draw" }).getByRole("button", { name: "Road" }).click();
    await area.focus();
    for (let i = 0; i < 5; i++) await p.keyboard.press("ArrowLeft");
    await p.keyboard.press("Enter");
    await status.filter({ hasText: /^Road 2 started/ }).waitFor();
    await p.keyboard.press("Shift+ArrowDown");
    await p.keyboard.press("Shift+ArrowDown");
    await p.keyboard.press("Enter");
    await p.keyboard.press("Escape");
    await status.filter({ hasText: "Road 2 finished: 2 points, 20 m." }).waitFor();
    const list = p.getByRole("region", { name: "Your traces" });
    await list.getByText("Saved in this browser; not on the map yet").waitFor();
    // Each road is numbered once on the photo, matching the list (and nowhere else).
    assert.deepEqual(await area.locator("span", { hasText: /^\d+$/ }).allInnerTexts(), ["1", "2"]);
    assert.equal(await list.locator("span", { hasText: /^\d+$/ }).count(), 0, "no road numbers inside the list");
    // Kept after a reload (this browser only), and shown on the camper's map.
    await p.reload();
    await area.waitFor();
    assert.equal(await list.getByRole("button", { name: /^Delete road / }).count(), 2);
    assert.equal(await list.getByRole("button", { name: "Delete restroom 1" }).count(), 1);
    await p.getByText("With your traces in place. They aren’t built yet, so the checks above don’t include them.").waitFor();
    // The decision can't be mistaken for approving the traces.
    await p.getByRole("region", { name: "Your decision" }).getByRole("button", { name: "Approve without my traces" }).waitFor();
    // The camper's map counts the traced restroom with the sources' ones.
    const built = await (await p.request.get(`${BASE}/private/camphawk/maps/ridb-233488.json`)).json();
    const before = built.pois.filter((x: { type: string }) => x.type === "Restroom").length;
    await p.getByRole("img", { name: new RegExp(`^Map of .*, ${before + 1} restrooms\\.`) }).waitFor();
    // Name road 1 and make it a through road (behind Edit); then download the file and check it as the build would.
    await list.getByRole("button", { name: "Edit road 1" }).click();
    assert.equal(await list.getByRole("button", { name: "Edit road 1" }).getAttribute("aria-expanded"), "true");
    await list.getByRole("textbox", { name: "Name" }).fill("Dog Creek Road");
    await list.getByRole("checkbox", { name: "Through road" }).check();
    const [download] = await Promise.all([p.waitForEvent("download"), list.getByRole("button", { name: "Download trace file" }).click()]);
    assert.equal(download.suggestedFilename(), "ridb-233488.json");
    const file = JSON.parse(readFileSync(await download.path(), "utf8"));
    assert.equal(file.roads.length, 2);
    assert.deepEqual(file.roads[0].name, "Dog Creek Road");
    assert.equal(file.roads[0].through, true);
    assert.equal(file.roads[0].coords.length, 3);
    assert.deepEqual(file.points.map((x: { type: string }) => x.type), ["Restroom"]);
    assert.deepEqual(traceProblems(file, "ridb-233488", built.bbox), [], "the build accepts the downloaded file");
    // Each point is where it was clicked: a fraction across and down the photo is that fraction of the bbox.
    const [w, so, e, no] = built.bbox as number[];
    const near = ([lon, lat]: number[], fx: number, fy: number) =>
      assert.ok(Math.abs((lon - w) / (e - w) - fx) < 0.01 && Math.abs((no - lat) / (no - so) - fy) < 0.01, `[${lon}, ${lat}] is not at ${fx}, ${fy}`);
    near(file.roads[0].coords[0], 0.3, 0.3);
    near(file.roads[0].coords[1], 0.5, 0.5);
    near(file.roads[0].coords[2], 0.7, 0.4);
    near(file.points[0].at, 0.45, 0.7);
    // The queue says which maps have traces waiting in this browser (Dog Creek is in the sample).
    await p.goto(`${BASE}/private/camphawk/golden-hour/admin/site-maps?wave=0`);
    await p.locator("main ul li").filter({ hasText: "Dog Creek" }).getByText("Your traces, not built yet").waitFor();
    assert.equal(await p.getByText("Your traces, not built yet").count(), 1);
    await p.goto(url);
    await area.waitFor();
    // A finished road can be picked up again (under Edit): the next point goes on its end.
    await list.getByRole("button", { name: "Edit road 1" }).click();
    await list.getByRole("button", { name: "Continue road 1" }).click();
    await status.filter({ hasText: "Continuing road 1: new points go on its end." }).waitFor();
    await at(0.75, 0.45);
    await status.filter({ hasText: "Road 1: 4 points." }).waitFor();
    await p.getByRole("button", { name: "Undo last point" }).click();
    await status.filter({ hasText: "Road 1: 3 points." }).waitFor();
    await p.getByRole("button", { name: "Finish road" }).click();
    // Replacing the source's roads asks first, and Keep leaves them.
    const replace = p.getByRole("checkbox", { name: "Replace the source’s roads" });
    await replace.check();
    await p.getByRole("button", { name: "Keep the source’s roads" }).click();
    assert.ok(!(await replace.isChecked()), "replace stays off when you keep the source's roads");
    // Delete one road; then delete everything, two steps.
    await list.getByRole("button", { name: "Delete road 2" }).click();
    assert.equal(await list.getByRole("button", { name: /^Delete road / }).count(), 1);
    // A delete can be taken back, until the next change.
    await p.getByRole("button", { name: "Undo delete" }).click();
    await status.filter({ hasText: "Road 2 is back." }).waitFor();
    assert.equal(await list.getByRole("button", { name: /^Delete road / }).count(), 2);
    await list.getByRole("button", { name: "Delete road 2" }).click();
    assert.equal(await list.getByRole("button", { name: /^Delete road / }).count(), 1);
    await list.getByRole("button", { name: "Delete my traces" }).click();
    await list.getByRole("button", { name: "Yes, delete my traces" }).click();
    await list.getByText("Nothing traced yet").waitFor();
    // On a phone, zoomed in, the photo scrolls inside its frame and the page doesn't.
    await p.setViewportSize({ width: 390, height: 844 });
    await p.getByRole("group", { name: "Zoom" }).getByRole("button", { name: "4×" }).click();
    const { inner, page } = await p.evaluate(() => ({ inner: document.querySelector("[role=application]")!.getBoundingClientRect().width, page: document.documentElement.scrollWidth }));
    assert.ok(inner > 1000, `zoomed photo ${inner}px wide`);
    assert.ok(page <= 390, `the page itself must not scroll sideways (${page}px)`);
    assert.deepEqual(errors, []);
    await ctx.close();
  });

  await check("lab site-map tracing: a map built with a trace starts from it, and says which roads were traced", async () => {
    const { ctx, p } = await fresh({ viewport: { width: 1440, height: 900 } });
    await p.route(/imagery\.(nationalmap|geoplatform)\.gov/, (r) => r.fulfill({ status: 200, contentType: "image/png", body: Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==", "base64") }));
    // Lost Creek: its trace replaces OpenStreetMap's roads.
    const url = `${BASE}/private/camphawk/golden-hour/admin/site-maps?id=10243253&tool=trace`;
    await p.goto(url);
    await signIn(p);
    await p.waitForURL(url);
    const list = p.getByRole("region", { name: "Your traces" });
    await list.getByText("As built into this map").waitFor();
    assert.equal(await list.getByRole("button", { name: /^Delete road / }).count(), 11);
    assert.ok(await p.getByRole("checkbox", { name: "Replace the source’s roads" }).isChecked());
    // The checks say what was traced; the sources say why the road source was picked.
    await p.getByRole("cell", { name: "11 roads" }).waitFor();
    // Approved by the owner (recorded); reopened, the prompt names the traced roads.
    const box = p.getByRole("region", { name: "Your decision" });
    await box.getByText(/^Recorded with the maps, /).waitFor();
    await box.getByRole("button", { name: "Undo" }).click();
    await box.getByText(/traced from this photo/).waitFor();
    await ctx.close();
  });

  await check("lab site-map tracing: a site is picked up and put where the photo shows it, and the file carries the move", async () => {
    const { ctx, p } = await fresh({ viewport: { width: 1440, height: 900 }, acceptDownloads: true });
    const errors: string[] = [];
    p.on("pageerror", (e) => errors.push(String(e)));
    p.on("console", (m) => { if (m.type() === "error") errors.push(m.text()); });
    await p.route(/imagery\.(nationalmap|geoplatform)\.gov/, (r) => r.fulfill({ status: 200, contentType: "image/png", body: Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==", "base64") }));
    // Petersburg Lake Cabin: one unit, its pin at the middle of the frame, nothing traced (held:
    // no roof shows on its point). John Muir Cabin was the example until its pin was moved.
    const built = JSON.parse(readFileSync("public/private/camphawk/maps/ridb-232996.json", "utf8"));
    const unit = built.sites[0].name as string;
    const url = `${BASE}/private/camphawk/golden-hour/admin/site-maps?id=232996&tool=trace`;
    await p.goto(url);
    await signIn(p);
    await p.waitForURL(url);
    const area = p.getByRole("application", { name: /^Tracing area/ });
    await area.waitFor();
    const status = p.locator("p[aria-live=polite]");
    await p.getByRole("group", { name: "Draw" }).getByRole("button", { name: "Move a site" }).click();
    const box = (await area.boundingBox())!;
    const at = (fx: number, fy: number) => area.click({ position: { x: box.width * fx, y: box.height * fy } });
    // A tap on nothing picks nothing up.
    await at(0.2, 0.2);
    await status.filter({ hasText: "No site there." }).waitFor();
    // A tap on the pin picks it up; the next puts it down.
    await at(0.5, 0.5);
    await status.filter({ hasText: `Site ${unit} picked up.` }).waitFor();
    await at(0.45, 0.55);
    await status.filter({ hasText: new RegExp(`^Site ${unit} moved \\d+ m\\.$`) }).waitFor();
    const list = p.getByRole("region", { name: "Your traces" });
    await list.getByText(/^moved \d+ m$/).waitFor();
    const [download] = await Promise.all([p.waitForEvent("download"), list.getByRole("button", { name: "Download trace file" }).click()]);
    const file = JSON.parse(readFileSync((await download.path())!, "utf8"));
    assert.equal(file.sites.length, 1);
    assert.equal(file.sites[0].name, unit);
    assert.deepEqual(traceProblems(file, "ridb-232996", built.bbox), [], "the build accepts the downloaded move");
    // Putting it back empties the list.
    await list.getByRole("button", { name: `Put site ${unit} back` }).click();
    await status.filter({ hasText: /is back where the listing puts it\.$/ }).waitFor();
    assert.deepEqual(errors, []);
    await ctx.close();
  });

  await check("lab site-map tracing: a map built with a moved site starts from the move, and the check names it", async () => {
    const { ctx, p } = await fresh({ viewport: { width: 1440, height: 900 } });
    await p.route(/imagery\.(nationalmap|geoplatform)\.gov/, (r) => r.fulfill({ status: 200, contentType: "image/png", body: Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==", "base64") }));
    // Windfall Lake Cabin: its pin was moved to the cabin on the shore.
    const url = `${BASE}/private/camphawk/golden-hour/admin/site-maps?id=232948&tool=trace`;
    await p.goto(url);
    await signIn(p);
    await p.waitForURL(url);
    const list = p.getByRole("region", { name: "Your traces" });
    await list.getByText("As built into this map").waitFor();
    await list.getByText(/^moved \d+ m$/).waitFor();
    await p.getByRole("cell", { name: "1 site position" }).waitFor();
    await ctx.close();
  });

  await check("lab campground: days, months, unknown months, first come and the watch gate behave like CampHawk’s", async () => {
    const { ctx, p } = await fresh({ viewport: { width: 1440, height: 900 } });
    const errors: string[] = [];
    p.on("pageerror", (e) => errors.push(String(e)));
    p.on("console", (m) => { if (m.type() === "error") errors.push(m.text()); });
    await p.goto(`${BASE}/private/camphawk/golden-hour/campground`);
    await signIn(p);
    await p.waitForURL(`${BASE}/private/camphawk/golden-hour/campground`);
    await p.getByRole("heading", { level: 1, name: "Upper Pines" }).waitFor();
    const panel = p.getByRole("complementary", { name: "Selected day" });
    // An open day lists its sites; a booked day can't be picked.
    const july27 = p.getByRole("button", { name: /July 27, 2 sites open/ });
    // The open mark is a tick, as on Explore's pins (a solid dot means booked): shape, not hue.
    assert.ok(await july27.locator("svg.lucide-check").count() === 1, "an open day carries the tick");
    assert.equal(await p.getByRole("button", { name: /July 12, fully booked/ }).locator("svg").count(), 0, "a booked day carries no mark");
    await july27.click();
    await panel.getByText("2 sites open").waitFor();
    assert.ok(await p.getByRole("button", { name: /July 12, fully booked/ }).isDisabled(), "booked day is not actionable");
    // The answer comes first, in words, under the name.
    await p.getByText(/^First open night: /).waitFor();
    // A month we couldn't read: no day is called booked, and the page says why.
    const next = p.getByRole("button", { name: "Next month" });
    await next.click();
    await next.click();
    await p.getByRole("heading", { level: 2, name: "September 2026" }).waitFor();
    await p.getByText("Couldn’t check this month").waitFor();
    assert.equal(await p.getByRole("button", { name: /September \d+, fully booked/ }).count(), 0, "unknown month is never booked");
    // Not open for booking is its own state, not "booked".
    await next.click();
    await p.getByText("Not open for booking this month").waitFor();
    assert.equal(await p.getByRole("button", { name: /October \d+, fully booked/ }).count(), 0, "closed month is never booked");
    assert.ok((await p.getByRole("button", { name: /October \d+, not open for booking/ }).count()) > 20, "closed days say so");
    // A failed read is said in words, as an alert, and is never booked either.
    await next.click();
    await p.getByRole("alert").filter({ hasText: "usually the reservation provider" }).waitFor();
    assert.equal(await p.getByRole("button", { name: /November \d+, fully booked/ }).count(), 0, "failed month is never booked");
    assert.ok(await next.isDisabled(), "no months past the example data");
    // The watch buttons (band and day panel) follow CampHawk's WatchCta labels.
    const watch = (name: string) => p.getByRole("link", { name, exact: true });
    assert.equal(await watch("Sign up to watch").count(), 2);
    await p.getByRole("radio", { name: "Signed in", exact: true }).click();
    assert.equal(await watch("Start free trial to watch").count(), 2);
    await p.getByRole("radio", { name: "Subscriber" }).click();
    assert.equal(await watch("Watch this campground").count(), 2);
    await p.getByRole("radio", { name: "In the app" }).click();
    assert.equal(await watch("Subscribe to watch").count(), 2);
    // CampgroundDetail's page states, and its arrival rule.
    await p.getByLabel("Page state").selectOption("missing");
    await p.getByRole("heading", { level: 1, name: "Campground not found" }).waitFor();
    await p.getByLabel("Page state").selectOption("failed");
    await p.getByRole("heading", { level: 1, name: "We couldn’t load this campground" }).waitFor();
    await p.getByRole("button", { name: "Try again" }).click();
    await p.getByRole("heading", { level: 1, name: "Upper Pines" }).waitFor();
    assert.equal(await p.getByRole("navigation", { name: "Breadcrumb" }).filter({ hasText: "Camping by state" }).count(), 0, "search arrivals get a back link");
    await p.getByLabel("Arrived from").selectOption("google");
    await p.getByRole("navigation", { name: "Breadcrumb" }).filter({ hasText: "Camping by state" }).waitFor();
    assert.equal(await p.getByRole("link", { name: "Back to search" }).count(), 0, "a cold arrival has no back link");
    // First come: the policy, not an empty calendar, and nothing to watch.
    await p.getByRole("radio", { name: "First come" }).click();
    await p.getByRole("heading", { level: 2, name: "First come, first served" }).waitFor();
    assert.equal(await p.getByRole("link", { name: /to watch|Watch this campground/ }).count(), 0, "first come offers no watch");
    assert.equal(await p.getByRole("button", { name: "Next month" }).count(), 0, "first come has no calendar");
    assert.deepEqual(errors, []);
    await ctx.close();
  });

  // The Golden hour app screens run in a US timezone on purpose: that is where CampHawk's date
  // traps show (a date string parsed as UTC lands on the day before). Reduced motion, so a click
  // never lands in a panel that is still opening (one unexplained miss on the mute list,
  // 2026-10-06, under build load; not reproduced at 6x CPU throttling).
  const GH = `${BASE}/private/camphawk/golden-hour`;
  const watchErrors = (p: import("playwright-core").Page) => {
    const errors: string[] = [];
    p.on("pageerror", (e) => errors.push(String(e)));
    p.on("console", (m) => { if (m.type() === "error") errors.push(m.text()); });
    return errors;
  };

  await check("lab explore: a search shows all four result states, the map hoists a pick, and Back to search restores it", async () => {
    const { ctx, p } = await fresh({ viewport: { width: 1440, height: 900 }, timezoneId: "America/Los_Angeles", reducedMotion: "reduce" });
    const errors = watchErrors(p);
    await p.goto(`${GH}/explore`);
    await signIn(p);
    await p.waitForURL(`${GH}/explore`);
    // Guests get context, not a paywall, and the first-run box until they search.
    await p.getByText("You’re searching as a guest").waitFor();
    await p.getByRole("heading", { level: 2, name: "Campgrounds near you" }).waitFor();
    // The first-run map's one button is a real search near you, not a picture of one.
    await p.getByRole("button", { name: "Search near you" }).click();
    await p.getByRole("group", { name: "Map of results" }).waitFor();
    await p.goto(`${GH}/explore`);
    await p.getByLabel("Where").fill("yos");
    // The suggestions are a combobox: arrows reach them from the field, Enter picks.
    await p.getByRole("option", { name: "Yosemite Valley, CA place" }).waitFor();
    await p.getByLabel("Where").press("ArrowDown");
    assert.match((await p.getByLabel("Where").getAttribute("aria-activedescendant")) ?? "", /gh-where-opt-0/);
    await p.getByLabel("Where").press("Enter");
    assert.equal(await p.getByLabel("Where").inputValue(), "Yosemite Valley, CA");
    await p.getByRole("button", { name: /Trip dates/ }).click();
    await p.getByRole("gridcell", { name: "Saturday, July 18, 2026" }).click();
    await p.getByRole("gridcell", { name: "Tuesday, July 21, 2026" }).click();
    await p.getByRole("button", { name: "Done" }).click();
    await p.getByRole("search").getByRole("button", { name: "Search" }).click();
    await p.getByRole("heading", { level: 2, name: "1 campground with openings" }).waitFor();
    // Open, booked, couldn't check and first come are four different words, never one.
    const results = p.getByRole("region", { name: "Results" });
    // (Tags carry a hidden "Status:" prefix for screen readers, so match within the text.)
    for (const word of ["Sites open", "Booked — watch it", "Couldn’t check", "First come, first served"]) await results.getByText(word).first().waitFor();
    // Each card carries its own answer, and each pin says the same in its name (the map key
    // also says "Couldn’t check", so read the cards and pins, not the page).
    const cardSays = async (name: string, word: string) => assert.match(await results.locator("div[data-state]", { has: p.getByRole("heading", { name, exact: true }) }).innerText(), new RegExp(word, "i"), name);
    await cardSays("Upper Pines", "Sites open");
    await cardSays("North Pines", "Booked — watch it");
    await cardSays("Lower Pines", "Couldn’t check");
    await cardSays("Camp 4", "First come, first served");
    for (const pin of ["Upper Pines, sites open", "North Pines, booked", "Lower Pines, couldn’t check", "Camp 4, first come, first served"]) await p.getByRole("button", { name: pin, exact: true }).waitFor();
    assert.equal(await results.getByRole("link", { name: "Sign up to watch" }).count(), 2, "booked and couldn’t-check offer a watch; open and first come don’t");
    // Picking a pin moves its card to the front.
    await p.getByRole("button", { name: "North Pines, booked" }).click();
    assert.equal(await results.getByRole("heading", { level: 3 }).first().innerText(), "North Pines");
    assert.match(p.url(), /place=Yosemite.*start=2026-07-18&end=2026-07-21/);
    // A result opens its own page, and "Back to search" brings the search back.
    await results.getByRole("link", { name: "Lower Pines", exact: true }).click();
    await p.getByRole("heading", { level: 1, name: "Lower Pines" }).waitFor();
    await p.getByText("We couldn’t check July just now.").waitFor();
    await p.getByRole("link", { name: "Back to search" }).click();
    await p.getByRole("heading", { level: 2, name: "1 campground with openings" }).waitFor();
    // Who's looking changes the watch control, never the results.
    for (const [who, label] of [["Signed in", "Start free trial to watch"], ["Lapsed", "Resubscribe to watch"], ["Subscriber", "Start a watch"], ["In the app", "Subscribe to watch"]] as const) {
      await p.getByRole("radio", { name: who, exact: true }).click();
      assert.equal(await results.getByRole("link", { name: label, exact: true }).count(), 2, who);
    }
    await p.getByRole("radio", { name: "Subscriber", exact: true }).click();
    assert.equal(await p.getByText("You’re searching", { exact: false }).count(), 0, "a subscriber is never sold to");
    // A failed search says so in words, with no internals.
    await p.getByLabel("Search answers").selectOption("fails");
    await p.getByRole("search").getByRole("button", { name: "Search" }).click();
    const alert = p.getByRole("alert").filter({ hasText: "Search didn’t go through" });
    await alert.waitFor();
    assert.doesNotMatch(await alert.innerText(), /\d{3}/, "no status codes");
    assert.deepEqual(errors, []);
    await ctx.close();
  });

  await check("lab new watch: only a subscriber can start one; a park is one watch; this weekend is Friday to Sunday", async () => {
    const { ctx, p } = await fresh({ viewport: { width: 1440, height: 900 }, timezoneId: "America/Los_Angeles", reducedMotion: "reduce" });
    const errors = watchErrors(p);
    await p.goto(`${GH}/new`);
    await signIn(p);
    await p.waitForURL(`${GH}/new`);
    assert.equal(await p.getByRole("button", { name: "Start watching" }).count(), 0, "a guest isn’t offered a button that can’t work");
    await p.getByRole("link", { name: "Start free trial" }).waitFor();
    await p.getByRole("radio", { name: "Subscriber", exact: true }).click();
    await p.getByRole("button", { name: "Start watching" }).click();
    await p.getByRole("alert").filter({ hasText: "Pick a campground to watch." }).waitFor();
    // A first-come campground can't be picked, and says why.
    await p.getByLabel("Which campground").fill("camp 4");
    await p.getByText("no reservations, so there is nothing to watch").waitFor();
    assert.equal(await p.locator("#nw-cg-list button").count(), 0);
    // A park starts with all its bookable parts ticked; its walk-up part never appears.
    await p.getByLabel("Which campground").fill("carp");
    await p.getByRole("button", { name: /Carpinteria State Beach/ }).click();
    await p.getByText("3 of 3 selected").waitFor();
    assert.equal(await p.getByText("San Miguel (walk-up)").count(), 0);
    await p.getByRole("radio", { name: "This weekend" }).click();
    await p.getByRole("complementary").getByText("Fri Jul 10 – Sun Jul 12").waitFor();
    // ReserveCalifornia gets the 8am hold, not the Recreation.gov auto-cart toggle.
    await p.getByText("We can hold a site at the 8 AM release").waitFor();
    assert.equal(await p.getByRole("button", { name: /Add it to my cart automatically/ }).count(), 0);
    await p.getByRole("button", { name: "Start watching" }).click();
    await p.waitForURL(/\/watches\?/);
    assert.match(p.url(), /as=subscriber/);
    await p.getByRole("heading", { level: 3, name: "Carpinteria State Beach" }).waitFor();
    await p.getByText("4 watches running").waitFor();
    // The Auto-Cart promise is only for its plan; the base plan is told what still happens.
    await p.goto(`${GH}/new?as=subscriber&plan=alerts&campground=upper-pines&start=2026-07-18&end=2026-07-21`);
    await p.getByText("Auto-cart is on the Auto-Cart plan").waitFor();
    await p.getByText("Alerts race you to the site.", { exact: false }).waitFor();
    await p.goto(`${GH}/new?as=subscriber&campground=upper-pines&start=2026-07-18&end=2026-07-21`);
    await p.getByRole("button", { name: /Add it to my cart automatically/ }).waitFor();
    await p.getByRole("button", { name: "Mute individual campsites" }).click();
    const mute042 = p.getByRole("button", { name: "Mute site Site 042" });
    await mute042.click();
    assert.equal(await mute042.getAttribute("aria-pressed"), "true", "the site’s own toggle is pressed");
    await p.getByText("1 of 7 muted").waitFor();
    assert.deepEqual(errors, []);
    await ctx.close();
  });

  await check("lab watches: the wall, the card states, holds, provider and auto-cart trouble, and the quiet-outlook note", async () => {
    const { ctx, p } = await fresh({ viewport: { width: 1440, height: 900 }, timezoneId: "America/Los_Angeles", reducedMotion: "reduce" });
    const errors = watchErrors(p);
    await p.goto(`${GH}/watches`);
    await signIn(p);
    await p.waitForURL(`${GH}/watches`);
    await p.getByRole("heading", { level: 2, name: "Watches need an account" }).waitFor();
    await p.getByRole("radio", { name: "Lapsed", exact: true }).click();
    await p.getByRole("link", { name: "Resubscribe to watch" }).waitFor();
    await p.getByRole("radio", { name: "Subscriber", exact: true }).click();
    await p.getByText("3 watches running, 1 paused").waitFor();
    for (const tag of ["1 site open", "Site 042 in your cart", "8 AM hold: Site 046", "Paused"]) await p.getByText(tag).first().waitFor();
    // Every status carries a shape of its own, not just a colour (the owner is colour-blind);
    // only the provider label goes without one.
    const statuses = p.locator("main span.rounded-ch-tag").filter({ hasText: /\S/ });
    const total = await statuses.count();
    assert.ok(total >= 8, `expected status tags, found ${total}`);
    for (let i = 0; i < total; i++) {
      const tag = statuses.nth(i);
      const label = (await tag.innerText()).trim();
      if (/^Booking provider:/.test(label)) continue;
      assert.equal(await tag.locator("svg").count(), 1, `"${label}" has no status mark`);
    }
    await p.getByRole("link", { name: "Check out on Recreation.gov" }).waitFor();
    // Reconnecting fixes itself: the card says so, but isn't the red "you must act" card.
    await p.getByLabel("Auto-cart connection").selectOption("reconnecting");
    const northPines = p.locator("div[data-state]", { has: p.getByRole("heading", { name: "North Pines", exact: true }) });
    await northPines.getByText("Auto-cart reconnecting").waitFor();
    assert.equal(await northPines.getAttribute("data-state"), "default", "reconnecting is not a warning");
    // Calling off the queued hold takes its tag with it.
    await p.getByRole("button", { name: "Holds you asked for" }).click();
    await p.getByRole("button", { name: "Cancel hold: Site 046" }).click();
    assert.equal(await p.getByText("8 AM hold: Site 046").count(), 0);
    // A provider not answering is a banner and a card state, not a broken watch.
    await p.getByLabel("ReserveCalifornia").selectOption("down");
    await p.getByText("ReserveCalifornia isn’t responding", { exact: true }).waitFor();
    await p.getByText("Checks paused").first().waitFor();
    // Auto-cart signed out: the hit card stops claiming a cart, and the running one says why.
    await p.getByLabel("Auto-cart connection").selectOption("disconnected");
    await p.getByText("Not carted — reconnect auto-cart").waitFor();
    assert.equal(await p.getByText(/in your cart$/i).count(), 0, "no cart claim without the connection");
    assert.equal(await p.getByRole("link", { name: "Check out on Recreation.gov" }).count(), 0, "no checkout without a cart");
    assert.equal(await northPines.getAttribute("data-state"), "warn", "signed out needs you, so it’s the warning card");
    await p.getByRole("link", { name: "Reconnect Recreation.gov" }).waitFor();
    // A new watch on a stay that's booked weeks out is told to expect quiet.
    await p.goto(`${GH}/watches?as=subscriber&new=north-pines&start=2026-07-25&end=2026-07-27`);
    await p.getByText("You’re watching a stay that’s fully booked").waitFor();
    await p.getByText("about 3 weeks away", { exact: false }).waitFor();
    await p.getByRole("button", { name: "Dismiss" }).click();
    assert.equal(await p.getByText("You’re watching a stay that’s fully booked").count(), 0);
    // The header tabs keep who we're pretending to be.
    await p.getByRole("navigation", { name: "Main" }).first().getByRole("link", { name: "Explore" }).click();
    await p.waitForURL(/\/explore\?as=subscriber/);
    assert.equal(await p.getByRole("navigation", { name: "Main" }).first().getByRole("link", { name: "Explore" }).getAttribute("aria-current"), "page");
    // Signed out, the tabs lead to search and Pricing, not to a Watches page with nothing behind it.
    await p.goto(`${GH}/explore`);
    const outTabs = await p.getByRole("navigation", { name: "Main" }).first().getByRole("link").allInnerTexts();
    assert.deepEqual(outTabs.map((t) => t.trim()), ["Explore", "New watch", "Pricing"]);
    await p.getByRole("navigation", { name: "Footer" }).getByRole("link", { name: "Pricing" }).waitFor();
    assert.deepEqual(errors, []);
    await ctx.close();
  });

  await check("lab after an alert: Manage, the one-tap page and Claim keep CampHawk’s promises", async () => {
    const { ctx, p } = await fresh({ viewport: { width: 1440, height: 900 }, timezoneId: "America/Los_Angeles", reducedMotion: "reduce" });
    const errors = watchErrors(p);
    await p.goto(`${GH}/manage?as=subscriber`);
    await signIn(p);
    await p.waitForURL(`${GH}/manage?as=subscriber`);
    // An open site says when we saw it, and Book is the blue hand-off, not green.
    await p.getByText("Seen open just now").waitFor();
    assert.match((await p.getByRole("link", { name: /^Book/ }).getAttribute("class")) ?? "", /bg-ch-blue/);
    // A muted site is a word and a neutral button, never red.
    await p.getByRole("button", { name: "Mute individual campsites" }).click();
    const muted = p.getByRole("button", { name: "Mute site Site 009" });
    assert.equal(await muted.getAttribute("aria-pressed"), "true");
    assert.equal((await muted.innerText()).trim(), "Muted");
    assert.doesNotMatch((await muted.getAttribute("class")) ?? "", /ch-alert/);
    // Remove asks first.
    await p.getByRole("button", { name: "Remove watch" }).click();
    await p.getByText("Remove this watch permanently?").waitFor();
    await p.getByRole("button", { name: "Remove", exact: true }).click();
    await p.getByRole("heading", { name: "Watch removed" }).waitFor();
    // An 8am offer shows the site before anything happens, then confirms on a yes.
    await p.goto(`${GH}/manage?as=subscriber&watch=leo`);
    await p.getByRole("heading", { name: "Holds you asked for" }).waitFor();
    await p.getByRole("link", { name: "Hold it for me: Site 017" }).click();
    await p.waitForURL(/\/w\?action=hold-offer/);
    await p.getByRole("heading", { name: "Hold this site for you?" }).waitFor();
    await p.getByText("Tue, Jul 7 at 8 AM PT").first().waitFor();
    await p.getByRole("button", { name: "Yes — hold it for me" }).click();
    await p.getByRole("heading", { name: "Got it — we’ll try for this site" }).waitFor();
    // A one-tap stop offers its undo as a neutral button.
    await p.goto(`${GH}/w?action=stop`);
    await p.getByText("Stopped watching Upper Pines.").waitFor();
    const undo = p.getByRole("button", { name: "Reopen this watch" });
    assert.doesNotMatch((await undo.getAttribute("class")) ?? "", /bg-ch-green/);
    await undo.click();
    await p.getByText("Watching Upper Pines again.").waitFor();
    // Claim: nothing is released until you say so, and the release names its button in words.
    await p.goto(`${GH}/claim?as=app`);
    await p.getByText("we let go so you can take it", { exact: false }).waitFor();
    assert.equal(await p.getByRole("button", { name: "It’s mine — hand it over" }).count(), 0, "no release before sign-in");
    await p.getByText("Enter your email and password, and check the box, to continue.").waitFor();
    await p.getByLabel("ReserveCalifornia email").fill("camper@example.com");
    await p.getByLabel("ReserveCalifornia password", { exact: true }).fill("not-a-real-password");
    await p.getByRole("checkbox").check();
    await p.getByRole("button", { name: "Sign in to ReserveCalifornia" }).click();
    await p.getByRole("button", { name: "It’s mine — hand it over" }).click();
    await p.getByText("Site 046 is yours to book").waitFor({ timeout: 8000 });
    await p.getByRole("link", { name: "Check out on ReserveCalifornia" }).waitFor();
    assert.deepEqual(errors, []);
    await ctx.close();
  });

  await check("lab settings, connect and welcome: each visitor gets their own truth, and nobody in the app sees a price", async () => {
    const { ctx, p } = await fresh({ viewport: { width: 1440, height: 900 }, timezoneId: "America/Los_Angeles", reducedMotion: "reduce" });
    const errors = watchErrors(p);
    await p.goto(`${GH}/settings`);
    await signIn(p);
    await p.waitForURL(`${GH}/settings`);
    await p.getByRole("heading", { name: "Sign up or sign in to choose how we reach you" }).waitFor();
    // An Alerts-plan subscriber is never told auto-cart is on; the upgrade names its price.
    await p.goto(`${GH}/settings?as=subscriber&plan=alerts`);
    await p.locator("p", { hasText: "Your subscription" }).getByText("Active").first().waitFor();
    assert.equal(await p.getByText("auto-cart are all switched on", { exact: false }).count(), 0);
    await p.getByText("$10 a month, or $50 a year", { exact: false }).waitFor();
    await p.getByRole("button", { name: "Upgrade to Auto-Cart" }).click();
    await p.getByRole("button", { name: "Confirm upgrade" }).waitFor();
    // A lookup that failed never says "No subscription yet".
    await p.goto(`${GH}/settings?as=subscriber&billing=unknown`);
    await p.getByRole("link", { name: "Get help with your subscription" }).waitFor();
    assert.equal(await p.getByText("No subscription yet").count(), 0);
    // Disconnected always offers the way back, as the blue hand-off.
    await p.goto(`${GH}/settings?as=subscriber&autocart=disconnected`);
    await p.getByText("Auto-cart is disconnected").waitFor();
    assert.match((await p.getByRole("link", { name: "Reconnect Recreation.gov" }).getAttribute("class")) ?? "", /bg-ch-blue/);
    // Sign out only promises texts when a number is saved; delete says "canceled" and confirms.
    await p.goto(`${GH}/settings?as=member&sms=new`);
    await p.getByText("alerts still reach you by email.").waitFor();
    await p.getByText("canceled immediately", { exact: false }).waitFor();
    await p.getByRole("button", { name: "Delete account" }).click();
    await p.getByRole("button", { name: "Yes, delete my account" }).waitFor();
    // Focus lands on the safe choice, so two presses of Enter never delete.
    assert.equal(await p.evaluate(() => document.activeElement?.textContent), "Keep my account");
    // In the app: no account, no prices.
    await p.goto(`${GH}/settings?as=app`);
    await p.getByText("No account — and you don’t need one.").waitFor();
    assert.doesNotMatch(await p.locator("main").innerText(), /\$\d/, "no price in the app");
    // Connect: the waiting notes show under the form, and Done goes to Settings.
    await p.goto(`${GH}/connect?as=subscriber`);
    await p.getByRole("heading", { level: 1, name: "Connect Recreation.gov" }).waitFor();
    await p.getByLabel("Recreation.gov email").fill("camper@example.com");
    await p.getByLabel("Recreation.gov password", { exact: true }).fill("not-a-real-password");
    await p.getByRole("button", { name: "Sign in" }).click();
    await p.getByText("Signing you in on the helper — this can take up to a minute.").waitFor();
    await p.getByText("Still working — signing in to Recreation.gov can take up to a minute.").waitFor();
    await p.getByRole("link", { name: "Done" }).click();
    await p.waitForURL(/\/settings\?as=subscriber/);
    // Welcome: the Auto-Cart step only for a plan that includes it.
    await p.goto(`${GH}/welcome?as=subscriber&plan=alerts&from=checkout`);
    await p.getByRole("heading", { name: "Your free trial has started. Let’s set up your alerts." }).waitFor();
    assert.equal(await p.getByRole("heading", { name: "Set up auto-cart" }).count(), 0);
    await p.goto(`${GH}/welcome?as=subscriber&from=checkout`);
    await p.getByRole("heading", { name: "Set up auto-cart" }).waitFor();
    // Email is always on, as Settings says; Welcome doesn't offer to turn it off.
    await p.locator("#w-email").getByText("Always on").waitFor();
    await p.getByText("Every opening we find goes to", { exact: false }).first().waitFor();
    assert.equal(await p.getByRole("checkbox", { name: /Email me/ }).count(), 0);
    // Pressing "Turn on text alerts" too early says what's missing and goes there.
    await p.getByRole("button", { name: "Turn on text alerts" }).click();
    await p.getByRole("alert").filter({ hasText: "Enter your number and check the box" }).waitFor();
    assert.equal(await p.evaluate(() => document.activeElement?.id), "sms-phone");
    assert.deepEqual(errors, []);
    await ctx.close();
  });

  await check("lab pricing and sign-up: subscribers aren’t sold to, the app shows no web price, and a picked plan survives sign-up", async () => {
    const { ctx, p } = await fresh({ viewport: { width: 1440, height: 900 }, timezoneId: "America/Los_Angeles", reducedMotion: "reduce" });
    const errors = watchErrors(p);
    await p.goto(`${GH}/pricing?as=subscriber&plan=autocart`);
    await signIn(p);
    await p.waitForURL(/\/pricing\?as=subscriber/);
    await p.getByRole("heading", { name: "You’re all set — here’s what you can do" }).waitFor();
    assert.doesNotMatch(await p.locator("main").innerText(), /\$\d/, "no price for an Auto-Cart subscriber");
    // A past subscriber gets no second trial; a failed lookup says so; checkout failing says nothing was charged.
    await p.goto(`${GH}/pricing?as=lapsed`);
    await p.getByRole("button", { name: "$10 / month" }).waitFor(); // the lapsed view has landed
    assert.equal(await p.getByText("Free for 7 days", { exact: false }).count(), 0);
    await p.goto(`${GH}/pricing?as=member&lookup=failed&checkout=fails`);
    await p.getByText("We couldn’t check your current plan just now.").waitFor();
    await p.getByRole("button", { name: /^Start 7‑day free trial: Auto-Cart/ }).click();
    await p.getByRole("alert").filter({ hasText: "Nothing was charged" }).waitFor();
    // The app: the store's paywall, with Restore purchases and the renewal terms.
    await p.goto(`${GH}/pricing?as=app`);
    await p.getByRole("button", { name: "Restore purchases" }).waitFor();
    await p.getByText("renews automatically unless it is canceled", { exact: false }).waitFor();
    // Signed out: the trial carries the plan through sign-up and Welcome, back to Pricing.
    await p.goto(`${GH}/pricing`);
    // Green means an open site or an action that gets you one; a trial is neither.
    for (const trial of await p.getByRole("link", { name: "Start 7‑day free trial" }).all()) assert.doesNotMatch((await trial.getAttribute("class")) ?? "", /bg-ch-green\b/);
    await p.getByRole("link", { name: "Start 7‑day free trial" }).last().click();
    await p.waitForURL(/\/sign-up\?plan=autocart/);
    await p.getByText("Your 7‑day free trial of Auto-Cart starts after this.", { exact: false }).waitFor();
    await p.getByLabel("Email address").fill("camper@example.com");
    await p.getByLabel("Password").fill("long-enough-password");
    await p.getByRole("button", { name: "Continue", exact: true }).click();
    await p.waitForURL(/\/welcome\?next=/);
    await p.getByRole("button", { name: "Skip for now" }).click();
    await p.waitForURL(/\/pricing\?plan=autocart&as=member/);
    // In the app, sign-up offers no Google button.
    await p.goto(`${GH}/sign-up?as=app`);
    await p.getByRole("heading", { name: "Create your CampHawk account" }).waitFor();
    assert.equal(await p.getByText("Continue with Google").count(), 0);
    assert.deepEqual(errors, []);
    await ctx.close();
  });

  await check("lab search pages: thin pages don’t exist, states and provinces stay apart, and no page claims a ranking or a competitor fact", async () => {
    const { ctx, p } = await fresh({ viewport: { width: 1440, height: 900 }, timezoneId: "America/Los_Angeles", reducedMotion: "reduce" });
    const errors = watchErrors(p);
    await p.goto(`${GH}/camping`);
    await signIn(p);
    await p.waitForURL(`${GH}/camping`);
    await p.getByText("These are the 47 states with enough campgrounds for a page of their own", { exact: false }).waitFor();
    // Canada's coverage reads the same here as on the home page (it said 9 provinces here, 12 there).
    await p.getByText("390 bookable campgrounds in 12 of Canada’s 13 provinces and territories", { exact: false }).waitFor();
    // Under five campgrounds there's no page: a real 404, not a thin one.
    for (const missing of ["/camping/hawaii", "/camping/yurts/texas", "/camping/cabins/quebec"]) {
      const res = await p.goto(`${GH}${missing}`);
      assert.equal(res?.status(), 404, missing);
    }
    // The browser logs each deliberate 404 as a failed resource; only those may be in the log.
    assert.ok(errors.every((e) => /404/.test(e)), errors.join(" | "));
    errors.length = 0;
    // A state page links down to its site types, and the breadcrumb leads back up.
    await p.goto(`${GH}/camping/california`);
    await p.getByRole("heading", { level: 1, name: "Campgrounds in California" }).waitFor();
    await p.getByText("Booking goes through Recreation.gov and ReserveCalifornia.", { exact: false }).waitFor();
    await p.getByRole("link", { name: "California Yurt Camping" }).click();
    await p.waitForURL(/\/camping\/yurts\/california/);
    await p.getByRole("navigation", { name: "Breadcrumb" }).getByRole("link", { name: "Yurt Camping" }).click();
    await p.waitForURL(/\/camping\/yurts$/);
    await p.getByText("across 4 states, on Recreation.gov and the state park reservation systems we read", { exact: false }).waitFor();
    // Hardest to book: CampHawk's pick, not a ranking — no "#1", no percentages.
    await p.goto(`${GH}/camping/hardest-to-book`);
    await p.getByText("This is our own pick of famously oversubscribed campgrounds in national parks and seashores, not a measured ranking.").waitFor();
    assert.doesNotMatch(await p.locator("main").innerText(), /#\d|\d%/);
    assert.equal(await p.getByRole("heading", { level: 2 }).first().innerText(), "Yosemite National Park");
    // Comparison: no table, no competitor price; in the app, no price at all.
    await p.goto(`${GH}/vs/campnab`);
    await p.getByRole("heading", { name: "Start here: you might not need to pay anyone" }).waitFor();
    assert.equal(await p.locator("table").count(), 0);
    await p.goto(`${GH}/vs/campnab?as=app`);
    await p.getByRole("heading", { name: "What CampHawk does" }).waitFor();
    assert.doesNotMatch(await p.locator("main").innerText(), /\$\d/, "no price in the app");
    assert.deepEqual(errors, []);
    await ctx.close();
  });

  await check("lab looks: the Look menu switches the page and keeps the choice in the URL", async () => {
    const { ctx, p } = await fresh();
    await p.goto(`${BASE}/private/camphawk`);
    await signIn(p);
    await p.waitForURL(`${BASE}/private/camphawk`);
    await p.getByLabel("Look", { exact: true }).selectOption("dusk");
    assert.equal(await p.locator(".look").getAttribute("data-look"), "dusk");
    assert.match(p.url(), /\?look=dusk$/);
    await p.reload();
    assert.equal(await p.getByLabel("Look", { exact: true }).inputValue(), "dusk");
    await p.getByLabel("Look", { exact: true }).selectOption("current");
    assert.equal(p.url(), `${BASE}/private/camphawk`);
    await p.goto(`${BASE}/private/camphawk?look=nonsense`);
    assert.equal(await p.locator(".look").getAttribute("data-look"), "current", "an unknown look falls back to the current design");
    await ctx.close();
  });

  await check("lab looks: the overview lists every look and each opens it", async () => {
    const { ctx, p } = await fresh();
    await p.goto(`${BASE}/private/camphawk/looks`);
    await signIn(p);
    await p.waitForURL(`${BASE}/private/camphawk/looks`);
    const cards = p.locator("main li");
    assert.equal(await cards.count(), LOOKS.length);
    for (const img of await p.locator("main li img").all()) {
      await img.scrollIntoViewIfNeeded();
      await p.waitForFunction((el) => (el as HTMLImageElement).complete && (el as HTMLImageElement).naturalWidth > 0, await img.elementHandle());
    }
    await cards.filter({ hasText: "Field guide" }).getByRole("link").click();
    await p.waitForURL(`${BASE}/private/camphawk?look=engraving`);
    assert.equal(await p.locator(".look").getAttribute("data-look"), "engraving");
    await ctx.close();
  });

  await check("study: a flashcard flips from the keyboard and “Got it” counts it learned", async () => {
    await page.goto(`${BASE}/workshop/etcp-rigger-study/flashcards`);
    await page.evaluate(() => localStorage.clear());
    await page.reload();
    await page.getByRole("button", { name: "Show answer" }).focus();
    await page.keyboard.press("Space");
    await page.getByText("WLL = Breaking strength ÷ DF").waitFor();
    await page.getByRole("button", { name: /Got it/ }).click();
    await page.getByText("1 of 73 learned").waitFor();
    await page.getByRole("button", { name: /Arena/ }).click();
    await page.getByText("0 of 15 learned").waitFor();
  });

  await check("study: “Again” on the last card shows a different card, never the same one straight back", async () => {
    await page.goto(`${BASE}/workshop/etcp-rigger-study/flashcards`);
    await page.evaluate(() => localStorage.clear());
    await page.reload();
    const card = page.getByRole("region", { name: "Flashcard" });
    await page.getByRole("button", { name: "Show answer" }).waitFor();
    await page.locator("body").click({ position: { x: 5, y: 5 } });
    for (let i = 0; i < 72; i++) await page.keyboard.press("ArrowRight");
    await card.getByText(/^(Card )?73\D+73$/).waitFor();
    const before = await card.locator("p.text-h2").innerText();
    await page.getByRole("button", { name: "Show answer" }).click();
    await page.getByRole("button", { name: "Again" }).click();
    const after = await card.locator("p.text-h2").innerText();
    assert.notEqual(after, before, "Again brought the same card straight back");
  });

  await check("private: an app's tab lights from the URL, including pages under it", async () => {
    const { ctx, p } = await fresh();
    await p.goto(`${BASE}/private/money/income`);
    await signIn(p);
    await p.waitForURL(`${BASE}/private/money/income`);
    const tabs = p.getByRole("navigation", { name: "Money" });
    assert.equal(await tabs.getByRole("link", { name: /Income/ }).getAttribute("aria-current"), "page");
    assert.equal(await tabs.getByRole("link", { name: /Overview/ }).getAttribute("aria-current"), null);
    await ctx.close();
  });

  await check("private: Sign out (a SubmitButton) still submits its server action and leaves the Private tab", async () => {
    const { ctx, p } = await fresh();
    await p.goto(`${BASE}/private`);
    await signIn(p);
    await p.waitForURL(`${BASE}/private`);
    const out = p.getByRole("button", { name: "Sign out" });
    await out.click();
    await p.waitForURL(`${BASE}/`);
    await p.goto(`${BASE}/private`);
    await p.waitForURL(/\/private\/sign-in/);
    await ctx.close();
  });

  // ---- Vectorworks panel, against a stand-in for the connector's panel API ----------------
  const VW_PORT = 7391;
  const vw = startVectorworksMock(VW_PORT, new URL(BASE).origin);
  const vwPage = async (opts: Opts = {}) => {
    const { ctx, p } = await fresh(opts);
    await p.goto(`${BASE}/private/vectorworks`);
    await signIn(p);
    await p.waitForURL(`${BASE}/private/vectorworks`);
    return { ctx, p };
  };
  const pairLink = `${BASE}/private/vectorworks#port=${VW_PORT}&token=${MOCK_TOKEN}`;
  const lastCall = (op: string) => [...vw.calls].reverse().find((c) => c.op === op);

  await check("vectorworks: unpaired, the page says so in words and offers the link paste", async () => {
    const { ctx, p } = await vwPage();
    await p.getByText("Not paired with this computer yet.").waitFor();
    await p.getByLabel("Or paste the pairing link").fill("https://tylerflores.dev/private/vectorworks#nope");
    await p.getByRole("button", { name: "Pair" }).click();
    await p.getByText(/isn't a pairing link/).waitFor();
    await ctx.close();
  });

  await check("vectorworks: the pairing link connects, then leaves the URL (the token stays in this browser)", async () => {
    vw.reset();
    const { ctx, p } = await vwPage();
    await p.getByText("Not paired with this computer yet.").waitFor(); // the panel is up
    await p.goto(pairLink); // already on the page: only the hash changes
    await p.getByText(/Connected to/).waitFor({ timeout: 15000 });
    assert.equal(new URL(p.url()).hash, "");
    await p.getByText("E2E Plot.vwx").waitFor();
    await p.getByText(/Vectorworks 2026 ·/).waitFor();
    await p.reload();
    await p.getByText(/Connected to/).waitFor({ timeout: 15000 }); // remembered
    await ctx.close();
  });

  await check("vectorworks: dragging the deck sends one snapped move (24 in. at the 6 in. step)", async () => {
    vw.reset();
    const { ctx, p } = await vwPage({ viewport: { width: 1440, height: 1000 } });
    await p.goto(pairLink);
    await p.getByRole("button", { name: /^Deck/ }).waitFor({ timeout: 15000 });
    await p.getByRole("radio", { name: '6"' }).click();
    const geo = await p.evaluate(() => {
      const svg = document.querySelector('[role="application"]')!;
      const r = svg.getBoundingClientRect();
      const deck = [...svg.querySelectorAll("polygon")].map((e) => e.getBoundingClientRect()).sort((a, b) => b.width - a.width)[0];
      return { x: deck.left + deck.width / 2, y: deck.top + deck.height / 2, perIn: deck.width / 360, top: r.top };
    });
    await p.mouse.move(geo.x, geo.y);
    await p.mouse.down();
    for (let i = 1; i <= 8; i++) await p.mouse.move(geo.x + (25 * geo.perIn * i) / 8, geo.y);
    await p.getByText(/Move 2'-0" across, 0" up/).waitFor();
    await p.mouse.up();
    await p.getByText(/Moved it 2'-0" across/).waitFor();
    assert.deepEqual(lastCall("move_objects")?.args, { ids: ["{DECK}"], dx: 24, dy: 0 });
    await ctx.close();
  });

  await check("vectorworks: a burst of arrow keys becomes one move once the keys rest", async () => {
    vw.reset();
    const { ctx, p } = await vwPage();
    await p.goto(pairLink);
    await p.getByRole("button", { name: /^Deck/ }).click();
    await p.getByRole("application").focus();
    for (let i = 0; i < 4; i++) await p.keyboard.press("ArrowRight");
    await p.keyboard.press("Shift+ArrowUp");
    await p.getByText(/Nudge 2'-0" across, 5'-0" up/).waitFor(); // 4 × 6" across, 10 × 6" up (the default step)
    await p.getByText(/Moved it 2'-0" across, 5'-0" up/).waitFor();
    assert.equal(vw.calls.filter((c) => c.op === "move_objects").length, 1);
    await ctx.close();
  });

  await check("vectorworks: a fixture's channel is edited and saved by name; the list follows", async () => {
    vw.reset();
    const { ctx, p } = await vwPage();
    await p.goto(pairLink);
    await p.getByRole("button", { name: /Channel 103/ }).first().click();
    const ch = p.getByLabel("Channel", { exact: true });
    await ch.waitFor();
    assert.equal(await ch.inputValue(), "103");
    await ch.fill("203");
    await p.getByRole("button", { name: "Save 1 change" }).click();
    await p.getByText("Saved Channel.").waitFor();
    assert.deepEqual(lastCall("set_record_fields")?.args, { id: "{FX-3}", record: "Lighting Device", values: { Channel: "203" } });
    await p.getByRole("button", { name: /Channel 203/ }).first().waitFor();
    await ctx.close();
  });

  await check("vectorworks: measure snaps to fixtures (5 ft apart on the pipe); Escape clears it", async () => {
    vw.reset();
    const { ctx, p } = await vwPage({ viewport: { width: 1440, height: 1000 } });
    await p.goto(pairLink);
    await p.getByRole("button", { name: /^Deck/ }).waitFor({ timeout: 15000 });
    await p.getByRole("radio", { name: "Measure" }).click();
    const pts = await p.evaluate(() =>
      [...document.querySelectorAll('[role="application"] text')]
        .filter((t) => t.textContent === "101" || t.textContent === "102")
        .map((t) => { const b = t.getBoundingClientRect(); return { x: b.left + b.width / 2, y: b.bottom + 9 }; }),
    );
    await p.mouse.click(pts[0].x, pts[0].y);
    await p.mouse.click(pts[1].x, pts[1].y);
    await p.getByText(/Distance 5'-0"/).waitFor();
    await p.keyboard.press("Escape");
    await p.getByText("Click two points.", { exact: false }).waitFor();
    await ctx.close();
  });

  await check("vectorworks: a wrong token and a stopped connector are each explained", async () => {
    const { ctx, p } = await vwPage();
    await p.goto(`${BASE}/private/vectorworks#port=${VW_PORT}&token=${"x".repeat(32)}`);
    await p.getByText(/pairing doesn’t match|pairing doesn't match/).waitFor({ timeout: 15000 });
    await p.goto(`${BASE}/private/vectorworks#port=7399&token=${MOCK_TOKEN}`); // nothing listens there
    await p.getByText(/isn’t answering on this computer/).waitFor({ timeout: 15000 });
    await ctx.close();
  });

  await check("vectorworks: phone width fits without sideways scroll, in light and dark", async () => {
    for (const colorScheme of ["light", "dark"] as const) {
      const { ctx, p } = await vwPage({ viewport: { width: 375, height: 812 }, colorScheme });
      await p.goto(pairLink);
      await p.getByText(/Connected to/).waitFor({ timeout: 15000 });
      const over = await p.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
      assert.ok(over <= 0, `${colorScheme}: ${over}px sideways scroll`);
      await ctx.close();
    }
  });

  // The show: a rigging file with venue steel, trusses on hoists, and a referenced audio file.
  await check("vectorworks show: departments toggle in the panel and in Vectorworks; referenced objects are read-only", async () => {
    vw.useShow();
    const { ctx, p } = await vwPage({ viewport: { width: 1440, height: 1000 } });
    await p.goto(pairLink);
    await p.getByText("Spring Tour - Rigging.vwx").first().waitFor({ timeout: 15000 });
    await p.getByRole("button", { name: /^Venue: shown/ }).click();
    await p.getByRole("button", { name: /^Venue: dimmed/ }).click();
    await p.getByRole("button", { name: /^Venue: hidden/ }).waitFor();
    await p.getByRole("button", { name: "Same in Vectorworks" }).click();
    await p.getByText(/Vectorworks now shows the same/).waitFor();
    const layers = lastCall("set_visibility")?.args.layers as Record<string, string>;
    assert.equal(layers["Venue Steel"], "hidden");
    assert.equal(layers["Rigging"], "visible");
    await p.getByRole("button", { name: /^PA-L/ }).first().click();
    await p.getByText(/From a referenced file: read-only here/).waitFor();
    assert.equal(await p.getByRole("button", { name: "Move" }).count(), 0);
    const labels = await p.locator('[role="application"] text').allTextContents();
    assert.ok(labels.includes("CL") && labels.includes("PL"), "the datum is drawn and labeled");
    await ctx.close();
  });

  await check("vectorworks show: what arrived is named, and datum and limits are saved as typed", async () => {
    vw.useShow();
    const { ctx, p } = await vwPage({ viewport: { width: 1440, height: 1000 } });
    await p.goto(pairLink);
    await p.getByRole("tab", { name: /Show setup/ }).click();
    await p.getByRole("button", { name: "Look through the file" }).click();
    await p.getByText(/2 objects arrive through referenced files/).waitFor();
    await p.getByText(/Hoist × 5 · read as hoist/).waitFor();
    await p.getByLabel("Datum X (drawing)").fill("10'");
    await p.getByLabel("Datum Y (drawing)").fill("-6\"");
    await p.getByRole("radio", { name: "Down" }).click();
    await p.getByRole("button", { name: "Save datum" }).click();
    await p.getByText("Datum saved.").waitFor();
    const datum = vw.posts.at(-1)!.body.datum as Record<string, unknown>;
    assert.deepEqual(datum, { origin: [120, -6], upstage: "down", cl_name: "CL", pl_name: "PL" });
    await p.getByLabel("Per point (lb)").fill("1500");
    await p.getByRole("button", { name: "Save limits" }).click();
    await p.getByText("Limits saved.").waitFor();
    assert.equal((vw.posts.at(-1)!.body.limits as Record<string, unknown>).point_limit, 1500);
    await ctx.close();
  });

  await check("vectorworks show: rigging reads worst-first with words, picks a point, downloads the CSV, saves a revision", async () => {
    vw.useShow();
    const { ctx, p } = await vwPage({ viewport: { width: 1440, height: 1000 }, acceptDownloads: true });
    await p.goto(pairLink);
    await p.getByRole("tab", { name: /^Rigging/ }).click();
    await p.getByRole("button", { name: "Work out the rigging" }).click();
    const checks = await p.getByRole("list", { name: "Checks" }).getByRole("listitem").allInnerTexts();
    assert.match(checks[0], /^✕\s*Danger: Point PA-L/);
    const row4 = await p.getByRole("row").filter({ has: p.getByRole("button", { name: "4", exact: true }) }).innerText();
    assert.match(row4, /bridle \(Beam A \/ Beam B\)/);
    const pa = await p.getByRole("row").filter({ has: p.getByRole("button", { name: "PA-L", exact: true }) }).innerText();
    assert.match(pa, /no steel overhead\s+nearest: Beam A/);
    assert.match(pa, /Over a limit/);
    const dl = p.waitForEvent("download");
    await p.getByRole("button", { name: "Download point list (CSV)" }).click();
    assert.match((await dl).suggestedFilename(), /Spring Tour - Rigging - points\.csv$/);
    await p.getByLabel("Save this point list as a revision").fill("Advance v1");
    await p.getByRole("button", { name: "Save revision" }).click();
    await p.getByText("Since “Advance v1”").waitFor();
    await p.getByText("No points added, removed, moved or changed load.").waitFor();
    await p.getByRole("table").getByRole("button", { name: "4", exact: true }).click();
    await p.getByRole("tab", { name: "Drawing", selected: true }).waitFor();
    await ctx.close();
  });

  await check("vectorworks show: phone width fits on every tab", async () => {
    vw.useShow();
    const { ctx, p } = await vwPage({ viewport: { width: 375, height: 812 } });
    await p.goto(pairLink);
    await p.getByText(/Connected to/).waitFor({ timeout: 15000 });
    for (const t of ["Rigging", "Show setup", "Drawing"]) {
      await p.getByRole("tab", { name: new RegExp(`^${t}`) }).click();
      if (t === "Rigging") await p.getByRole("button", { name: "Work out the rigging" }).click();
      await p.waitForTimeout(300);
      const over = await p.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
      assert.ok(over <= 0, `${t}: ${over}px sideways scroll`);
    }
    await ctx.close();
  });

  await vw.close();

  // ---- Rig Planner: a phone-first 3D planner; no database here, so saving explains itself ----
  const rigPage = async (opts: Opts = {}) => {
    const { ctx, p } = await fresh(opts);
    await p.goto(`${BASE}/private/rig`);
    await signIn(p);
    await p.waitForURL(`${BASE}/private/rig`);
    return { ctx, p };
  };

  await check("rig: plain words change the design, and the rental list follows", async () => {
    const { ctx, p } = await rigPage({ viewport: { width: 390, height: 844 } });
    await p.getByRole("img", { name: /10' × 10' × 10' cube: \d+ parts in 3D/ }).waitFor({ timeout: 20000 });
    await p.getByRole("radio", { name: "Parts" }).click();
    await p.getByText("12\" box truss, 8' section").first().waitFor();
    await p.getByPlaceholder(/12 feet tall/).fill("no braces, and make it 12 feet tall");
    await p.getByRole("button", { name: "Go", exact: true }).click();
    await p.getByText(/✓ .*height 12'/i).waitFor({ timeout: 15000 });
    await p.getByRole("img", { name: /10' × 10' × 12' cube/ }).waitFor();
    assert.equal(await p.getByText("Cheeseborough (swivel coupler)").count(), 0, "no braces left, so no cheeseboroughs");
    await ctx.close();
  });

  await check("rig: steppers say the length in words and stop at the template's limits", async () => {
    const { ctx, p } = await rigPage({ viewport: { width: 390, height: 844 } });
    const shorter = p.getByRole("button", { name: "Height: shorter" });
    for (let i = 0; i < 8; i++) if (await shorter.isEnabled()) await shorter.click();
    assert.equal(await shorter.isEnabled(), false);
    assert.equal(await p.locator("output").nth(2).innerText(), "4'");
    await ctx.close();
  });

  await check("rig: without a database, Send to Vectorworks explains it and keeps the design", async () => {
    const { ctx, p } = await rigPage({ viewport: { width: 390, height: 844 } });
    await p.getByRole("button", { name: "Send to Vectorworks" }).click();
    await p.getByText(/✕ Saving isn't set up yet/).waitFor({ timeout: 15000 });
    await p.reload();
    await p.getByRole("img", { name: /cube/ }).waitFor({ timeout: 20000 });
    await ctx.close();
  });

  await check("rig: a part can be picked without touching the 3D view; the sheet takes focus and Escape gives it back", async () => {
    const { ctx, p } = await rigPage({ viewport: { width: 390, height: 844 } });
    await p.getByRole("radio", { name: "Parts" }).click();
    await p.getByText(/Pick a part to edit/).click();
    const top = p.getByRole("button", { name: /^Top section · / }).first();
    await top.focus();
    await top.press("Enter");
    const sheet = p.getByRole("dialog", { name: "Top section" });
    await sheet.waitFor();
    assert.equal(await p.evaluate(() => document.activeElement?.textContent), "Top section");
    // A wider floor needs more sections, so every id after it shifts: the sheet must stay on a top section.
    await sheet.getByRole("button", { name: "Width: longer" }).click();
    await p.waitForTimeout(300);
    assert.equal(await p.getByRole("dialog").getAttribute("aria-label"), "Top section");
    await p.keyboard.press("Escape");
    await sheet.waitFor({ state: "detached" });
    // Focus is back in the pick list (its rows renumber with the design, so not necessarily the same row).
    assert.match(await p.evaluate(() => document.activeElement?.textContent ?? ""), / · 12" box truss/);
    await ctx.close();
  });

  await check("rig: phone width fits without sideways scroll on every tab", async () => {
    const { ctx, p } = await rigPage({ viewport: { width: 375, height: 812 } });
    for (const t of ["Design", "Parts", "Checks", "Saved"]) {
      await p.getByRole("radio", { name: new RegExp(`^${t}`) }).click();
      await p.waitForTimeout(200);
      const over = await p.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
      assert.ok(over <= 0, `${t}: ${over}px sideways scroll`);
    }
    await ctx.close();
  });

  await check("rig: a stage of decks, with rails, stairs and skirting on the rental list", async () => {
    const { ctx, p } = await rigPage({ viewport: { width: 390, height: 844 } });
    await p.getByRole("button", { name: /^Stage/ }).click();
    await p.getByRole("img", { name: /16' × 8' stage, 2' high: \d+ parts in 3D/ }).waitFor({ timeout: 20000 });
    await p.getByRole("button", { name: "Deck height: longer" }).click();
    await p.getByRole("button", { name: "Deck height: longer" }).click();
    await p.getByRole("button", { name: "Deck height: longer" }).click();
    await p.getByRole("img", { name: /stage, 3' high/ }).waitFor();
    await p.getByRole("radio", { name: /^Checks · / }).click();
    await p.getByText(/over 30": open sides/).waitFor();
    await p.getByRole("radio", { name: "Design" }).click();
    await p.getByRole("radiogroup", { name: "Guardrails" }).getByRole("radio", { name: "Back + sides" }).click();
    await p.getByRole("radiogroup", { name: "Stairs" }).getByRole("radio", { name: "2" }).click();
    await p.getByRole("radio", { name: /^Checks/ }).click();
    await p.getByText(/rails on the back and both sides/).waitFor();
    await p.getByRole("radio", { name: "Parts" }).click();
    await p.getByText("4' × 8' stage deck", { exact: true }).waitFor();
    await p.getByText("Stage deck leg, 3'", { exact: true }).waitFor();
    await p.getByText(/Stage guardrail section, 8'/).first().waitFor();
    await p.getByText(/Stage stair unit, 4 steps/).first().waitFor();
    await p.getByText(/Stage skirting, 16' piece/).first().waitFor();
    // Tapping a rail opens its sheet with the one setting that changes it.
    await p.getByText(/Pick a part to edit/).click();
    await p.getByRole("button", { name: /^Guardrail · / }).first().click();
    const sheet = p.getByRole("dialog", { name: "Guardrail" });
    await sheet.getByRole("radiogroup", { name: "Guardrails" }).waitFor();
    await ctx.close();
  });

  await check("rig: a ground-support roof shows its towers' loads and the long spans", async () => {
    const { ctx, p } = await rigPage({ viewport: { width: 390, height: 844 } });
    await p.getByRole("button", { name: /^Ground-support roof/ }).click();
    await p.getByRole("img", { name: /87' × 42'0\.5" roof at 25': \d+ parts in 3D/ }).waitFor({ timeout: 20000 });
    await p.getByText("22'4\" · 42'4\" · 22'4\"").waitFor();
    await p.getByRole("radio", { name: /^Checks/ }).click();
    await p.getByText(/longest bay is 42'4"/).waitFor();
    await p.getByText("Front tower 1", { exact: true }).waitFor();
    await p.getByText(/planning figure/).waitFor();
    await p.getByRole("radio", { name: "Parts" }).click();
    await p.getByText(/Self-climber sleeve block/).first().waitFor();
    await ctx.close();
  });

  await check("rig: the connector API refuses anyone without the key", async () => {
    const r = await fetch(`${BASE}/api/rig/designs/abcde`);
    assert.equal(r.status, 401);
    const r2 = await fetch(`${BASE}/api/rig/designs/abcde/built`, { method: "POST", headers: { Authorization: "Bearer wrong" } });
    assert.equal(r2.status, 401);
  });
} finally {
  await browser.close();
  if (server?.pid) { try { process.kill(-server.pid, "SIGTERM"); } catch {} }
}
console.log(results.join("\n"));
process.exit(results.some((r) => r.startsWith("FAIL")) ? 1 : 0);
