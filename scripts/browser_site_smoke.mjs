import assert from "node:assert/strict";
import { mkdir, readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";

// Prueba de la web actual: marca, secciones, planes, errores, ancho de celular
// y que la configuración editable no pueda inyectar HTML ni enlaces inseguros.
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const artifacts = path.join(root, "artifacts");
await mkdir(artifacts, { recursive: true });
const config = JSON.parse(await readFile(path.join(root, "data/eco-site-config.json"), "utf8"));
const base = process.env.ECO_TEST_BASE_URL || "http://127.0.0.1:4173";

const browser = await chromium.launch({ headless: true });

async function open(pathname, siteConfig) {
  const page = await browser.newPage({ viewport: { width: 1365, height: 900 } });
  const errors = [];
  page.on("pageerror", error => errors.push(error.message));
  page.on("dialog", async dialog => {
    errors.push("dialog: " + dialog.message());
    await dialog.dismiss();
  });
  await page.route("**/*", async route => {
    const url = new URL(route.request().url());
    if (url.hostname !== "127.0.0.1" && url.hostname !== "localhost") return route.abort();
    if (siteConfig && url.pathname.endsWith("/data/eco-site-config.json")) {
      return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(siteConfig) });
    }
    return route.continue();
  });
  const configLoaded = pathname === "/" ? page.waitForResponse(r => r.url().includes("eco-site-config.json")) : null;
  await page.goto(base + pathname, { waitUntil: "load" });
  if (configLoaded) await configLoaded;
  return { page, errors };
}

async function assertFits(page, label) {
  for (const width of [1365, 390]) {
    await page.setViewportSize({ width, height: 844 });
    // La luz animada del Plan Élite tarda un instante en reubicarse al cambiar el ancho.
    // Se espera a que se asiente; un desborde permanente igual falla abajo.
    await page.waitForFunction(() => document.documentElement.scrollWidth <= innerWidth, null, { timeout: 3000 }).catch(() => {});
    const size = await page.evaluate(() => ({ viewport: innerWidth, document: document.documentElement.scrollWidth }));
    assert.ok(size.document <= size.viewport, label + " overflows horizontally: " + JSON.stringify(size));
    await page.screenshot({ path: path.join(artifacts, label + "-" + width + ".png"), fullPage: true });
  }
}

const normalize = value => value.replace(/\s+/g, " ").trim();

try {
  const home = await open("/");
  const logo = home.page.locator("header.site-header .brand img");
  assert.equal(await logo.count(), 1, "Header must show the ECO image logo");
  assert.match(await logo.getAttribute("src"), /assets\/brand\/eco-blanco\.png$/);
  for (const id of ["historia", "artistas", "audiovisual", "contacto"]) {
    assert.equal(await home.page.locator("#" + id).isVisible(), true, "Missing home section: " + id);
  }
  assert.ok(await home.page.locator(".artist-card").count() > 0, "Home must list artists");
  await home.page.waitForFunction(
    expected => document.querySelector("#historia h2").innerText.replace(/\s+/g, " ").includes(expected),
    config.history.titleLine2
  );
  await assertFits(home.page, "home");
  assert.deepEqual(home.errors, [], "Home must not raise errors");

  for (const pathname of ["/precios.html", "/solicitudes.html"]) {
    const { page, errors } = await open(pathname);
    assert.equal(await page.locator("#plans .plan").count(), 3, pathname + " must show the three plans");
    await assertFits(page, pathname.slice(1, -5));
    assert.deepEqual(errors, [], pathname + " must not raise errors");
  }

  const hostileText = '<img src=x onerror="alert(1)">';
  const hostile = structuredClone(config);
  hostile.history.titleLine1 = hostileText;
  hostile.hero = { ...hostile.hero, imageUrl: "javascript:alert(1)" };
  const attacked = await open("/", hostile);
  await attacked.page.waitForFunction(
    expected => document.querySelector("#historia h2").innerText.includes(expected),
    "<img"
  );
  assert.ok(normalize(await attacked.page.locator("#historia h2").innerText()).includes(hostileText), "Untrusted text must render as text");
  assert.equal(await attacked.page.locator("#historia h2 img").count(), 0, "Config text must not inject HTML");
  assert.deepEqual(attacked.errors, [], "Hostile configuration must not run code");

  console.log("PASS: logo, home sections, artists and plans render without errors.");
  console.log("PASS: home, precios and solicitudes fit desktop and mobile widths.");
  console.log("PASS: editable config is rendered as text.");
} finally {
  await browser.close();
}
