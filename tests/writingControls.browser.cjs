const assert = require("node:assert/strict");
const { chromium } = require(process.env.WRAVA_PLAYWRIGHT || "playwright-core");

(async () => {
  const browser = await chromium.launch({ executablePath: process.env.WRAVA_BROWSER_PATH });
  try {
    const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
    const errors = [];
    page.on("pageerror", error => errors.push(error.message));
    page.on("dialog", dialog => dialog.accept());
    // Exercise the real production frontend against a controllable desktop IPC boundary.
    await page.addInitScript(() => {
      const stats = Object.fromEntries(["today", "week", "month", "year"].flatMap(period =>
        ["Added", "Net", "Documents"].map(metric => [period + metric, 0])));
      const docs = {
        "first.md": { path: "first.md", content: "# First\n\nOriginal words.\n", tags: [], wordCount: 3 },
        "second.md": { path: "second.md", content: "# Second\n\nOther writing.\n", tags: [], wordCount: 3 },
      };
      const workspace = { root: "C:\\Writing", files: Object.keys(docs), stats };
      window.testStorage = { docs, workspace, calls: [], delay: 0, fail: false, active: 0, maxActive: 0,
        searches: [], searchDelays: {} };
      window.__TAURI_INTERNALS__ = {
        metadata: { currentWindow: { label: "main" }, currentWebview: { label: "main" } },
        invoke: async (command, args) => {
          if (command === "plugin:window|set_theme") return;
          if (command === "plugin:dialog|open") return workspace.root;
          if (command === "open_workspace" || command === "refresh_workspace") return structuredClone(workspace);
          if (command === "read_document") return structuredClone(docs[args.path]);
          if (command === "search_document_content") {
            // Mirrors the Rust command: file names are the sidebar's job, only
            // the body is searched, and front matter is not something a writer wrote.
            const test = window.testStorage;
            test.searches.push(args.query);
            await new Promise(resolve => setTimeout(resolve, test.searchDelays[args.query] ?? 0));
            const query = String(args.query).toLowerCase().trim();
            if (query.length < 2) return [];
            return Object.values(docs)
              .filter(doc => doc.content.replace(/^---\n[\s\S]*?\n---\n/, "").toLowerCase().includes(query))
              .map(doc => doc.path);
          }
          if (command === "save_document") {
            const test = window.testStorage;
            test.calls.push({ ...args, time: performance.now() });
            test.active++;
            test.maxActive = Math.max(test.maxActive, test.active);
            try {
              await new Promise(resolve => setTimeout(resolve, test.delay));
              if (test.fail) throw new Error("Disk is read-only");
              const tags = [...new Set(args.tags.map(tag => tag.toLowerCase()))].sort();
              const emotion = args.emotion || [];
              const body = args.content.replace(/^---\n[\s\S]*?\n---\n/, "");
              // Mirrors the Rust command: tags and feelings are written to the
              // front matter and come back on the saved document, which is what
              // settles the draft.
              const front = [
                tags.length ? `tags: [${tags.join(", ")}]` : "",
                emotion.length === 1 ? `emotion: ${emotion[0]}` : "",
                emotion.length > 1 ? `emotion: [${emotion.join(", ")}]` : "",
                emotion.length && args.emotionReason ? `emotion_reason: ${args.emotionReason}` : "",
              ].filter(Boolean);
              const content = front.length ? `---\n${front.join("\n")}\n---\n${body}` : body;
              docs[args.path] = { ...docs[args.path], content, tags, emotion, emotionReason: args.emotionReason };
              return structuredClone({ workspace, document: docs[args.path] });
            } finally { test.active--; }
          }
          throw new Error(`Unexpected IPC: ${command}`);
        },
      };
    });
    const url = process.env.WRAVA_TEST_URL || "http://localhost:1421/";
    await page.goto(url, { waitUntil: "networkidle" });
    const button = name => page.getByRole("button", { name, exact: true });
    const settings = async callback => {
      await button("Settings").click();
      await callback();
      await button("Save settings").click();
      await page.locator(".settings-panel").waitFor({ state: "detached" });
    };
    const saved = () => button("Saved").waitFor();
    const count = () => page.evaluate(() => window.testStorage.calls.length);
    await button("Switch to dark mode").click();
    assert.equal(await page.locator("html").getAttribute("data-theme"), "dark");
    await settings(async () => {
      assert.equal(await page.getByLabel("Autosave", { exact: true }).isChecked(), true);
      assert.equal(await page.getByLabel("Colour theme").inputValue(), "dark");
      assert.equal(await page.getByLabel("Compact headers", { exact: true }).isChecked(), true);
      await page.getByRole("slider").fill("24");
      await page.getByLabel("Daily goal").fill("400");
      await page.getByLabel("Weekly goal").fill("2000");
    });
    await button("Choose writing folder").first().click();
    await page.locator(".activity-summary").click();
    assert.equal(await page.getByRole("progressbar", { name: "Today goal progress" }).getAttribute("aria-valuemax"), "400");
    await page.evaluate(() => {
      window.testStorage.workspace.stats.todayNet = -20;
      window.testStorage.workspace.stats.weekNet = 1000;
    });
    await button("Refresh").click();
    assert.equal(await page.getByRole("progressbar", { name: "Today goal progress" }).getAttribute("aria-valuenow"), "0");
    assert.equal(await page.getByRole("progressbar", { name: "This week goal progress" }).getAttribute("aria-valuenow"), "1000");
    assert.match(await page.locator(".metric-card").first().innerText(), /-20 net words/);
    assert.match(await page.locator(".metric-card").nth(1).innerText(), /per day needed/);
    assert.equal(await page.locator(".more-activity").getAttribute("open"), null);
    assert.match(await page.locator(".activity-summary").innerText(), /Today\s+-20\s+net/);
    await page.locator(".activity-summary").click();
    assert.match(await page.locator(".file-button").first().innerText(), /second\.md/);
    await button("Sort documents oldest first").click();
    assert.match(await page.locator(".file-button").first().innerText(), /first\.md/);
    await page.locator(".file-button").filter({ hasText: "first.md" }).click();
    const rich = page.locator(".ProseMirror");
    await rich.waitFor();
    assert.equal(await rich.evaluate(el => getComputedStyle(el).fontSize), "24px");
    await settings(async () => { await page.getByLabel("Autosave", { exact: true }).uncheck(); });
    for (const mode of ["rich", "source"]) {
      if (mode === "source") await button("Markdown source").click();
      const editor = page.locator(mode === "rich" ? ".ProseMirror" : ".cm-content");
      await editor.evaluate(el => { window.titleEditor = el; });
      await editor.click();
      await page.keyboard.press("Control+End");
      await page.keyboard.insertText(" Body edit before title.");
      await button("Save").waitFor();
      await button("Edit writing title: First").click();
      await page.getByRole("textbox", { name: "Writing title", exact: true }).fill("Changed *title*");
      await button("Apply writing title").click();
      await button("Edit writing title: Changed *title*").waitFor();
      assert.equal(await editor.evaluate(el => el === window.titleEditor), true, "Title edits retain the editor");
      await editor.click();
      await page.keyboard.press("Control+z");
      await button("Edit writing title: First").waitFor().catch(async error => {
        console.error("Title undo failed:", mode, await editor.innerText(), await page.locator(".document-heading").innerText(), errors);
        throw error;
      });
      assert.match(await editor.innerText(), /Body edit before title/);
      await page.keyboard.press("Control+z");
      assert.doesNotMatch(await editor.innerText(), /Body edit before title/);
    }
    await button("Rich editor").click();
    await settings(async () => { await page.getByLabel("Autosave", { exact: true }).check(); });
    await rich.evaluate(el => { window.originalEditor = el; });
    await rich.click();
    await page.keyboard.press("Control+End");
    await page.keyboard.insertText(" Added with autosave.");
    const selection = await page.evaluate(() => window.getSelection().anchorOffset);
    await button("Save").waitFor();
    await saved();
    assert.equal(await rich.evaluate(el => window.originalEditor === el && el === document.activeElement), true);
    assert.equal(await page.evaluate(() => window.getSelection().anchorOffset), selection);
    assert.match(await page.evaluate(() => window.testStorage.docs["first.md"].content), /Added with autosave/);
    await page.keyboard.press("Control+z");
    assert.doesNotMatch(await rich.innerText(), /Added with autosave/);
    await button("Save").waitFor();
    await saved();

    await button("Markdown source").click();
    const source = page.locator(".cm-content");
    assert.equal(await source.evaluate(el => getComputedStyle(el).fontSize), "24px");
    const initial = await count();
    await source.click();
    await page.keyboard.press("Control+End");
    await page.keyboard.insertText("\nDebounced");
    await page.waitForTimeout(1300);
    await page.keyboard.insertText(" writing");
    await page.waitForTimeout(1100);
    assert.equal(await count(), initial, "Editing restarts the two-second timer");
    await saved();
    assert.equal(await count(), initial + 1);

    await page.evaluate(() => { window.testStorage.delay = 1800; });
    await source.click();
    await page.keyboard.press("Control+End");
    await page.keyboard.insertText(" first snapshot");
    await page.keyboard.press("Control+s");
    await button("Saving…").waitFor();
    await page.keyboard.insertText(" newer edit");
    await page.locator(".meta-summary").click();
    await page.getByLabel("Tags", { exact: true }).fill("new-tag");
    await page.locator(".meta-summary").click();
    await page.keyboard.press("Control+s");
    await page.waitForFunction(() => window.testStorage.active === 0);
    assert.match(await source.innerText(), /newer edit/);
    assert.equal(await page.getByLabel("Tags", { exact: true }).inputValue(), "new-tag");
    assert.equal(await button("Save").isEnabled(), true);
    await page.evaluate(() => { window.testStorage.delay = 0; });
    await saved();
    assert.match(await page.evaluate(() => window.testStorage.docs["first.md"].content), /newer edit/);
    assert.deepEqual(await page.evaluate(() => window.testStorage.docs["first.md"].tags), ["new-tag"]);
    assert.equal(await page.evaluate(() => window.testStorage.maxActive), 1);

    await button("Rich editor").click();
    await rich.waitFor();
    await page.evaluate(() => { window.testStorage.delay = 200; });
    await rich.click();
    await page.keyboard.press("Control+End");
    await page.keyboard.insertText(" quick save");
    await page.keyboard.press("Control+s");
    await button("Saving…").waitFor();
    await page.keyboard.insertText(" newer rich edit");
    await page.waitForFunction(() => window.testStorage.active === 0);
    assert.match(await rich.innerText(), /newer rich edit/);
    await page.evaluate(() => { window.testStorage.delay = 0; });
    await button("Save").waitFor();
    await saved();
    assert.match(await page.evaluate(() => window.testStorage.docs["first.md"].content), /newer rich edit/);
    await button("Markdown source").click();

    await page.evaluate(() => { window.testStorage.fail = true; });
    await source.click();
    await page.keyboard.press("Control+End");
    await page.keyboard.insertText(" retained after failure");
    await page.getByRole("alert").waitFor();
    assert.match(await page.getByRole("alert").innerText(), /Autosave failed.*Disk is read-only/);
    const failedCount = await count();
    await page.waitForTimeout(2500);
    assert.equal(await count(), failedCount, "Failures do not cause a retry loop");
    assert.match(await source.innerText(), /retained after failure/);
    await page.evaluate(() => { window.testStorage.fail = false; });
    await button("Save").click();
    await saved();
    assert.equal(await page.getByRole("alert").count(), 0);

    // The emotional check-in (issue #22): eleven feelings collapsed, the
    // whole vocabulary behind the disclosure, and a selection never hidden by
    // collapsing again. Runs in the compact meta popover, dark theme, at the
    // 760px minimum window width.
    await page.setViewportSize({ width: 760, height: 900 });
    await settings(async () => { await page.getByLabel("Emotional check-in", { exact: true }).check(); });
    await page.locator(".meta-summary").click();
    const chips = page.locator(".emotion-chip");
    const more = page.locator(".emotion-more");
    assert.equal(await chips.count(), 11, "collapsed shows exactly today's eleven feelings");
    assert.equal(await more.getAttribute("aria-expanded"), "false");
    assert.equal(await more.getAttribute("aria-controls"), "emotion-chips");
    assert.equal(await page.getByLabel("Reason for this feeling").isDisabled(), true, "a reason needs a feeling");
    await more.click();
    assert.equal(await more.getAttribute("aria-expanded"), "true");
    assert.equal(await chips.count(), 50, "expanding reveals the whole vocabulary");
    assert.equal(await page.locator(".emotion-group-label").count(), 6, "expanded feelings sit in six groups");
    assert.equal(await page.evaluate(() => {
      const popover = document.querySelector(".meta-popover");
      return !!popover && popover.getBoundingClientRect().bottom <= innerHeight + 1;
    }), true, "the meta popover stays inside the viewport with the full list open");
    if (process.env.WRAVA_SCREENSHOT_DIR) {
      await page.screenshot({ path: require("node:path").join(process.env.WRAVA_SCREENSHOT_DIR, "wrava-emotions-expanded-dark.png") });
    }
    await page.getByRole("button", { name: "hopeful", exact: true }).click();
    assert.equal(await page.getByRole("button", { name: "hopeful", exact: true }).getAttribute("aria-pressed"), "true");
    assert.equal(await page.getByLabel("Reason for this feeling").isDisabled(), false, "a feeling enables the reason");
    await more.click();
    assert.equal(await more.getAttribute("aria-expanded"), "false");
    assert.equal(await chips.count(), 12, "the selected extended feeling stays visible when collapsed");
    await page.getByRole("button", { name: "hopeful", exact: true }).waitFor();
    await page.keyboard.press("Control+s");
    await saved();
    assert.deepEqual(await page.evaluate(() => window.testStorage.calls.at(-1).emotion), ["hopeful"]);

    // A document carrying a feeling outside the fifty (older or hand-edited
    // front matter) must stay visible collapsed and get its own group expanded.
    await page.evaluate(() => { window.testStorage.docs["first.md"].emotion = ["hopeful", "joyful"]; });
    await page.locator(".file-button").filter({ hasText: "second.md" }).click();
    await page.locator(".file-button").filter({ hasText: "first.md" }).click();
    if (!(await page.locator(".meta-popover").isVisible())) await page.locator(".meta-summary").click();
    assert.equal(await chips.count(), 13, "a legacy selection survives re-reading the document");
    assert.equal(await page.getByRole("button", { name: "joyful", exact: true }).getAttribute("aria-pressed"), "true");
    await more.click();
    assert.equal(await page.locator(".emotion-group-label", { hasText: "From this document" }).count(), 1,
      "legacy feelings appear in their own group when expanded");
    assert.equal(await page.getByRole("button", { name: "joyful", exact: true }).getAttribute("aria-pressed"), "true");
    await more.click();
    await page.locator(".meta-summary").click();
    await page.setViewportSize({ width: 1280, height: 900 });

    await settings(async () => {
      await page.getByLabel("Autosave", { exact: true }).uncheck();
      await page.getByRole("slider").fill("28");
    });
    assert.equal(await source.evaluate(el => getComputedStyle(el).fontSize), "28px");
    const manualCount = await count();
    await source.click();
    await page.keyboard.press("Control+End");
    await page.keyboard.insertText(" manual only");
    await page.waitForTimeout(2600);
    assert.equal(await count(), manualCount);
    await page.keyboard.press("Control+s");
    await saved();
    await settings(async () => { await page.getByLabel("Autosave", { exact: true }).check(); });
    const switchCount = await count();
    await source.click();
    await page.keyboard.press("Control+End");
    await page.keyboard.insertText(" discard pending edit");
    await page.locator(".file-button").filter({ hasText: "second.md" }).click();
    await page.waitForTimeout(2600);
    assert.equal(await count(), switchCount, "Switching documents cancels the old document's timer");
    assert.doesNotMatch(await page.evaluate(() => window.testStorage.docs["first.md"].content), /discard pending/);
    assert.doesNotMatch(await source.innerText(), /discard pending/);
    await settings(async () => { await page.getByLabel("Autosave", { exact: true }).uncheck(); });
    await button("Settings").click();
    await page.getByLabel("Autosave", { exact: true }).check();
    await page.getByRole("slider").fill("12");
    await button("Cancel").click();
    assert.equal(await source.evaluate(el => getComputedStyle(el).fontSize), "28px");
    await button("Switch to light mode").click();
    await page.reload({ waitUntil: "networkidle" });
    await button("Settings").click();
    assert.equal(await page.getByLabel("Autosave", { exact: true }).isChecked(), false);
    assert.equal(await page.getByLabel("Daily goal").inputValue(), "400");
    assert.equal(await page.getByLabel("Weekly goal").inputValue(), "2000");
    assert.equal(await page.getByRole("slider").inputValue(), "28");
    assert.equal(await page.getByLabel("Colour theme").inputValue(), "light");
    await page.setViewportSize({ width: 760, height: 640 });
    if (process.env.WRAVA_SCREENSHOT_DIR) {
      await page.screenshot({ path: require("node:path").join(process.env.WRAVA_SCREENSHOT_DIR, "wrava-writing-settings.png") });
    }
    await button("Save settings").scrollIntoViewIfNeeded();
    assert.equal(await button("Save settings").isVisible(), true);
    await button("Save settings").click();
    await button("Choose writing folder").first().click();
    await page.locator(".file-button").filter({ hasText: "first.md" }).click();
    await settings(async () => { await page.getByRole("slider").fill("12"); });
    assert.equal(await rich.evaluate(el => getComputedStyle(el).fontSize), "12px");
    const geometry = await page.evaluate(() => {
      const rect = (selector) => document.querySelector(selector)?.getBoundingClientRect() ?? null;
      const topbar = rect(".topbar");
      const header = rect(".document-header");
      const crepeBar = rect(".milkdown-top-bar");
      const surface = rect(".writing-surface");
      const topbarNode = document.querySelector(".topbar");
      return {
        topbarHeight: topbar?.height ?? null,
        headerHeight: header?.height ?? null,
        crepeHeight: crepeBar?.height ?? null,
        chromeAboveEditor: crepeBar?.top ?? null,
        surfaceHeight: surface?.height ?? null,
        viewportHeight: innerHeight,
        topbarOverflow: topbarNode ? topbarNode.scrollWidth - topbarNode.clientWidth : 0,
      };
    });
    assert.ok(geometry.topbarHeight !== null && geometry.topbarHeight <= 54,
      `compact top rail should be about 52px high, got ${geometry.topbarHeight}`);
    assert.ok(geometry.headerHeight !== null && geometry.headerHeight <= 46,
      `compact document header should be about 44px high, got ${geometry.headerHeight}`);
    assert.ok(geometry.crepeHeight !== null && geometry.crepeHeight <= 38,
      `rich formatting bar should be about 36px high, got ${geometry.crepeHeight}`);
    assert.ok(geometry.chromeAboveEditor !== null && geometry.chromeAboveEditor <= 190,
      `chrome above the editor should be <=190px, got ${geometry.chromeAboveEditor}`);
    assert.ok(geometry.surfaceHeight !== null && geometry.surfaceHeight >= geometry.viewportHeight * 0.70,
      `editor surface should own at least 70% of the window height, got ${geometry.surfaceHeight}/${geometry.viewportHeight}`);
    assert.equal(geometry.topbarOverflow <= 1, true, "compact top rail should not overflow horizontally");
    if (process.env.WRAVA_SCREENSHOT_DIR) {
      await page.screenshot({ path: require("node:path").join(process.env.WRAVA_SCREENSHOT_DIR, "wrava-writing-controls-narrow.png") });
    }
    await button("Enter focus mode").click();
    assert.equal(await page.locator(".topbar").isVisible(), false);
    assert.equal(await page.locator(".document-header").isVisible(), false);
    assert.equal(await page.locator(".statusbar").isVisible(), false);
    assert.equal(await page.locator(".focus-controls").isVisible(), true);
    assert.equal(await page.locator(".writing-surface").isVisible(), true);
    // The Exit focus control must be hit-testable: Crepe's sticky bar used to
    // paint over it, which isVisible() alone cannot catch.
    const exitReachable = await page.evaluate(() => {
      const exit = document.querySelector(".focus-exit");
      if (!exit) return false;
      const rect = exit.getBoundingClientRect();
      const hit = document.elementFromPoint(rect.left + rect.width / 2, rect.top + rect.height / 2);
      return !!hit && exit.contains(hit);
    });
    assert.equal(exitReachable, true, "Exit focus control must receive clicks in focus mode");
    await page.locator(".focus-exit").click();
    assert.equal(await page.locator(".focus-controls").count(), 0);
    assert.equal(await page.locator(".topbar").isVisible(), true);
    await button("Enter focus mode").click();
    await page.keyboard.press("Escape");
    assert.equal(await page.locator(".focus-controls").count(), 0);
    assert.equal(await page.locator(".topbar").isVisible(), true);
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);

    // Document search covers what a document says, not only what it is called.
    const search = page.locator(".document-search input");
    assert.equal(await page.locator(".file-button").count(), 2, "no query lists every document");
    await search.fill("second");
    await page.locator(".file-button").filter({ hasText: "second.md" }).waitFor();
    assert.equal(await page.locator(".file-button").count(), 1, "a file name still matches on its own");
    await search.fill("original");
    await page.locator(".file-button").filter({ hasText: "first.md" }).waitFor();
    assert.deepEqual(
      await page.locator(".file-button").allInnerTexts().then(lines => lines.map(line => line.replace("¶", "").trim())),
      ["first.md"],
      "a document is found by its text although its name says nothing of the sort");
    await search.fill("new-tag");
    await page.locator(".empty-sidebar").filter({ hasText: "No matching documents" }).waitFor();
    assert.equal(
      await page.locator(".file-button").count(), 0,
      "front matter is metadata, so the tag first.md carries is not a match");
    // A slow response to a phrase the user has already replaced must never
    // reach the sidebar: "original" is answered only after "zzz" has been, so
    // it is the later of the two answers and the stale one.
    await page.evaluate(() => {
      window.testStorage.searches = [];
      window.testStorage.searchDelays = { original: 900 };
    });
    await search.fill("original");
    await page.waitForTimeout(400);
    await search.fill("zzz");
    await page.waitForTimeout(1800);
    assert.deepEqual(
      await page.evaluate(() => window.testStorage.searches), ["original", "zzz"],
      "the replaced phrase was really searched for, and really answered late");
    assert.equal(await page.locator(".file-button").count(), 0, "a stale search result is discarded");
    await page.evaluate(() => { window.testStorage.searchDelays = {}; });
    await search.fill("");
    await page.locator(".file-button").filter({ hasText: "second.md" }).waitFor();
    assert.equal(await page.locator(".file-button").count(), 2, "an empty query restores the full list");

    assert.deepEqual(errors, []);
    const demo = await browser.newPage();
    demo.on("pageerror", error => errors.push(error.message));
    await demo.goto(url, { waitUntil: "networkidle" });
    await demo.getByRole("button", { name: "Choose writing folder", exact: true }).first().click();
    assert.match(await demo.locator(".file-button").first().innerText(), /2026-09-16 Book notes/);
    await demo.getByRole("button", { name: "Settings", exact: true }).click();
    await demo.getByLabel("Monthly goal").fill("2000");
    await demo.getByLabel("Default document order").selectOption("oldest");
    await demo.getByLabel("Writing session timer", { exact: true }).check();
    await demo.getByRole("button", { name: "Save settings", exact: true }).click();
    await demo.locator(".session-timer-slim").waitFor();
    await demo.locator(".session-timer-options-popover summary").click();
    assert.equal(await demo.locator(".session-timer-preset select").isVisible(), true);
    await demo.locator(".session-timer-options-popover summary").click();
    assert.match(await demo.locator(".file-button").first().innerText(), /2026-09-10 Morning pages/);
    await demo.locator(".activity-summary").click();
    await demo.locator(".more-activity summary").click();
    assert.equal(await demo.getByRole("progressbar", { name: "This month goal progress" }).getAttribute("aria-valuemax"), "2000");
    await demo.locator(".activity-summary").click();
    await demo.locator(".file-button").first().click();
    await demo.getByRole("button", { name: "Markdown source", exact: true }).click();
    await demo.locator(".cm-content").click();
    await demo.keyboard.press("Control+End");
    await demo.keyboard.insertText("\nAutosave in the browser demo.");
    await demo.getByRole("button", { name: "Save", exact: true }).waitFor();
    await demo.getByRole("button", { name: "Saved", exact: true }).waitFor();
    await demo.locator(".file-button").nth(1).click();
    await demo.locator(".file-button").first().click();
    assert.match(await demo.locator(".cm-content").innerText(), /Autosave in the browser demo/);

    // The same search, through the in-browser demo backend rather than the mocked
    // IPC: a body-only hit is found, and a tag a document carries is not.
    const demoSearch = demo.locator(".document-search input");
    await demoSearch.fill("daughter");
    await demo.locator(".file-button").filter({ hasText: "2026-09-15 Novel outline" }).waitFor();
    assert.equal(await demo.locator(".file-button").count(), 1, "the demo finds a document by its text");
    await demoSearch.fill("reading");
    await demo.locator(".empty-sidebar").filter({ hasText: "No matching documents" }).waitFor();
    assert.equal(await demo.locator(".file-button").count(), 0, "a demo document's tag is not a match");
    await demoSearch.fill("");
    await demo.locator(".file-button").filter({ hasText: "2026-09-10 Morning pages" }).waitFor();
    assert.equal(await demo.locator(".file-button").count(), 4, "an empty query restores the demo list");

    await demo.getByRole("button", { name: "Settings", exact: true }).click();
    await demo.getByLabel("Compact headers", { exact: true }).uncheck();
    await demo.getByRole("button", { name: "Save settings", exact: true }).click();
    assert.match(await demo.locator(".app-shell").getAttribute("class"), /roomy-chrome/);
    assert.equal(await demo.locator(".activity-summary").count(), 0);
    await demo.locator(".metric-strip").waitFor();

    // Roomy layout at 760px: the picker sits inline in the document header
    // and the disclosure behaves the same way there, with no overflow.
    await demo.setViewportSize({ width: 760, height: 640 });
    await demo.getByRole("button", { name: "Settings", exact: true }).click();
    await demo.getByLabel("Emotional check-in", { exact: true }).check();
    await demo.getByRole("button", { name: "Save settings", exact: true }).click();
    await demo.locator(".emotion-editor").waitFor();
    assert.equal(await demo.locator(".emotion-chip").count(), 11, "roomy collapsed stays at eleven feelings");
    await demo.locator(".emotion-more").click();
    assert.equal(await demo.locator(".emotion-more").getAttribute("aria-expanded"), "true");
    assert.equal(await demo.locator(".emotion-chip").count(), 50, "roomy expands to the full vocabulary");
    if (process.env.WRAVA_SCREENSHOT_DIR) {
      await demo.screenshot({ path: require("node:path").join(process.env.WRAVA_SCREENSHOT_DIR, "wrava-emotions-expanded-light-roomy.png") });
    }
    await demo.locator(".emotion-more").click();
    assert.equal(await demo.locator(".emotion-chip").count(), 11, "collapsing returns to the default eleven");
    assert.equal(await demo.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true,
      "the expanded-then-collapsed picker leaves no horizontal overflow at 760px");

    assert.deepEqual(errors, []);
    console.log("PASS: writing controls, goals, dashboard hierarchy, document ordering, document content search and persistence");
  } finally {
    await browser.close();
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
