import type {Page} from "puppeteer";

import * as common from "./lib/common.ts";

const results: string[] = [];

function check(name: string, ok: boolean): void {
    results.push(`${ok ? "PASS" : "FAIL"}: ${name}`);
    console.log(`${ok ? "PASS" : "FAIL"}: ${name}`);
}

async function is_visible(page: Page, selector: string): Promise<boolean> {
    return await page.evaluate((selector) => {
        const element = document.querySelector(selector);
        return element !== null && element.getClientRects().length > 0;
    }, selector);
}

async function visual_test(page: Page): Promise<void> {
    await page.setViewport({width: 1400, height: 900});
    await common.log_in(page);

    const header_toggle_count = await page.$$eval(
        ".header-main .column-left .left-sidebar-toggle-button",
        (elements) => elements.length,
    );
    check("header collapse button is removed", header_toggle_count === 0);
    check("narrow-screen toggle is hidden on wide screens", !(await is_visible(page, "#streamlist-toggle")));
    check("left sidebar is open on wide screens", await is_visible(page, "#left-sidebar"));
    await common.screenshot(page, "pas496-wide");

    // A user who collapsed the sidebar before this change has this
    // value saved; it must no longer collapse the sidebar.
    await page.evaluate(() => {
        localStorage.setItem("ls__1__left-sidebar", JSON.stringify({data: true, __valid: true}));
    });
    await page.reload();
    await page.waitForSelector("#left-sidebar", {visible: true});
    check(
        "saved collapsed state no longer hides the sidebar",
        !(await page.$eval("body", (body) => body.classList.contains("hide-left-sidebar"))) &&
            (await is_visible(page, "#left-sidebar")),
    );

    await page.setViewport({width: 700, height: 900});
    await page.waitForSelector("#streamlist-toggle", {visible: true});
    check("narrow screens hide the docked sidebar", !(await is_visible(page, "#left-sidebar")));
    await page.click("#streamlist-toggle .left-sidebar-toggle-button");
    await page.waitForSelector("#left-sidebar", {visible: true});
    check("narrow-screen toggle opens the sidebar overlay", await is_visible(page, "#left-sidebar"));
    await common.screenshot(page, "pas496-narrow-open");

    const failures = results.filter((result) => result.startsWith("FAIL"));
    console.log(`\n${results.length - failures.length}/${results.length} visual checks passed`);
    if (failures.length > 0) {
        throw new Error(failures.join("\n"));
    }
}

await common.run_test(visual_test);
