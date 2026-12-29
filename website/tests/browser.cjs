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
      // EL-I view controls must remain readable against either selected state.
      await page.getByRole("link",{name:"Desktop",exact:true}).click();
      await page.locator('[data-view="settings"]').click();
      await page.locator("#capture-settings").evaluate(image=>image.decode());
      assert.equal(await page.locator('[data-view="settings"]').getAttribute("aria-pressed"),"true");
      assert.match(await page.locator("#view-caption").textContent(),/Settings/);
      assert.equal(await page.locator("#view-source").textContent(),"Native GTK · preview");
      assert.equal(await page.locator("#capture-settings").getAttribute("src"),"captures/settings-contrast.png");
      assert.equal(await page.locator("#capture-settings").evaluate(image=>image.naturalWidth),760);
      const contrast=await page.locator(".view-controls button").evaluateAll(buttons=>buttons.map(button=>{
        const rgb=value=>value.match(/[0-9.]+/g).slice(0,3).map(Number);
        const luminance=value=>rgb(value).map(v=>v/255).map(v=>v<=.04045?v/12.92:((v+.055)/1.055)**2.4).reduce((sum,v,i)=>sum+v*[.2126,.7152,.0722][i],0);
        const css=getComputedStyle(button), a=luminance(css.color), b=luminance(css.backgroundColor);
        return (Math.max(a,b)+.05)/(Math.min(a,b)+.05);
      }));
      assert(contrast.every(value=>value>=4.5),"EL-I view control contrast: "+contrast);
      await page.screenshot({path:"build/site-check/settings-"+width+".png"});
      await page.getByRole("link",{name:"Kernel",exact:true}).click();
      assert.equal(new URL(page.url()).hash,"#kernel");
      const kernel=page.locator("#kernel");
      assert.equal(await kernel.locator("tbody tr").count(),7);
      assert.equal(await kernel.locator(".kernel-score").textContent(),"14/14 checks passed");
      assert(await kernel.getByRole("link",{name:/Test logs/}).isVisible());
      assert(await kernel.evaluate(el=>el.scrollWidth<=el.clientWidth),"Kernel overflow at "+width);
      assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),"Page overflow at "+width);
      await kernel.screenshot({path:"build/site-check/kernel-"+width+".png"});
      // Follow the new standalone cinematic guide from the real site navigation.
      await page.getByRole("link",{name:"Installation",exact:true}).click();
      assert.match(page.url(),/\/install\.html$/);
      assert.equal(await page.locator(".guide-scene:not([hidden])").count(),1);
      assert.equal(await page.locator("#guide-counter").textContent(),"01 / 07");
      assert.equal(await page.locator(".scene-download + .scene-copy a.primary").getAttribute("href"),iso);
      assert(await page.locator("#guide-prev").isDisabled());
      assert(await page.locator("#guide-play").isDisabled());
      await page.screenshot({path:"build/site-check/install-"+width+".png"});
      for(let step=1;step<7;step++){
        await page.locator("#guide-next").click();
        assert.equal(await page.locator(".guide-scene:not([hidden])").count(),1);
        assert.equal(await page.locator("#guide-progress").getAttribute("value"),String(step+1));
        assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),"Guide overflow at width "+width+", step "+step);
        if(step===3){
          await page.locator(".guide-scene:not([hidden]) img").evaluate(image=>image.decode());
          await page.screenshot({path:"build/site-check/install-live-"+width+".png"});
        }
      }
      assert(await page.locator("#guide-next").isDisabled());
      assert.match(await page.locator(".guide-scene:not([hidden])").innerText(),/Physical installation is not certified/);
      await page.locator("#guide-chapters button").nth(0).click();
      assert.equal(await page.locator("#guide-counter").textContent(),"01 / 07");
      if(width===1366){
        // Exercise the playback controls in a motion-enabled browser, without waiting ten seconds.
        await page.emulateMedia({reducedMotion:"no-preference"});
        await page.waitForFunction(()=>!document.querySelector("#guide-play").disabled);
        await page.locator("#guide-play").click();
        assert.equal(await page.locator("#guide-play").getAttribute("aria-pressed"),"true");
        await page.locator("#guide-motion").click();
        assert.equal(await page.locator("#guide-play").getAttribute("aria-pressed"),"false");
        assert(await page.locator("#guide-play").isDisabled());
      }
      assert.deepEqual(errors,[]);
      console.log("Passed",width,iso);
      await page.close();
    }
  } finally { await browser.close(); }
}
main().catch(e=>{console.error(e);process.exitCode=1});
