/* SPDX-License-Identifier: Apache-2.0 */
const {chromium} = require("playwright-core");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const snapshot = JSON.parse(fs.readFileSync("website/updates.json", "utf8"));
const release = snapshot.releases.find(r => !r.draft && !r.prerelease);
const iso = release.assets.find(a => a.name.endsWith(".iso")).browser_download_url;
async function main() {
  const browser = await chromium.launch({channel:"chrome"});
  try {
    for (const width of [320, 390, 768, 1366]) {
      const page = await browser.newPage({viewport:{width,height:844},reducedMotion:"reduce"});
      const errors = [];
      page.on("pageerror", e => errors.push(e.message));
      await page.route("**/*", route => {
        const u = new URL(route.request().url());
        if (u.hostname === "api.github.com" && width >= 768)
          return route.fulfill({headers:{"Access-Control-Allow-Origin":"*"},
            json:width === 768 ? snapshot.releases.filter(r=>r.prerelease) : snapshot.releases});
        if (u.hostname !== "el.test") return route.abort();
        const file = "website" + u.pathname;
        if (!fs.existsSync(file)) return route.abort();
        return route.fulfill({path:file,contentType:file.endsWith(".mjs")?"text/javascript":undefined});
      });
      await page.goto("https://el.test/index.html");
      await page.waitForFunction(()=>/Offline|GitHub releases/.test(document.querySelector("#feed-status").textContent));
      assert.match(await page.locator("#feed-status").textContent(),width >= 768 ? /GitHub releases/ : /Offline/);
      await page.screenshot({path:"build/site-check/home-"+width+".png"});
      await page.getByRole("link",{name:"About",exact:true}).click();
      await page.locator(".workbench img").evaluate(image=>image.decode());
      await page.screenshot({path:"build/site-check/about-"+width+".png"});
      assert.equal(await page.locator("#download-iso").getAttribute("href"),iso);
      await page.locator(".hero .primary").click();
      await page.locator("summary").click();
      await page.screenshot({path:"build/site-check/download-"+width+".png"});
      assert(await page.locator("details code").first().isVisible());
      assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),"Overflow at width "+width);
      assert.equal(await page.locator("#iso-digest").textContent(),release.assets.find(a=>a.name.endsWith(".iso")).digest.slice(7));
      assert.equal(await page.locator("#release-details").getAttribute("href"),release.html_url);
      assert.deepEqual(errors,[]);
      console.log("Passed",width,iso);
      await page.close();
    }
  } finally { await browser.close(); }
}
main().catch(e=>{console.error(e);process.exitCode=1});
