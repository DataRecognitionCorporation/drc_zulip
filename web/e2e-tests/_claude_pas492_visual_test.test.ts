import assert from "node:assert/strict";

import type {Page} from "puppeteer";

import * as common from "./lib/common.ts";

async function icon_style(page: Page, stream: string): Promise<{cursor: string; color: string}> {
    return await page.$eval(`[data-stream-name='${stream}'] .sub-unsub-icon`, (el) => {
        const style = getComputedStyle(el);
        return {cursor: style.cursor, color: style.color};
    });
}

async function check_icon_is_not_a_button(page: Page, stream: string): Promise<void> {
    await page.mouse.move(0, 0);
    const before = await icon_style(page, stream);
    await page.hover(`[data-stream-name='${stream}'] .check`);
    const during = await icon_style(page, stream);
    console.log(stream, "before hover", before, "during hover", during);
    // The row's pointer cursor, never "not-allowed"; no hover color change.
    assert.equal(during.cursor, "pointer");
    assert.equal(during.color, before.color);
}

async function visual_test(page: Page): Promise<void> {
    await common.log_in(page);
    await common.open_streams_modal(page);
    await page.click("[data-tab-key='all-streams']");
    await page.waitForSelector(
        "[data-stream-name='Venice'] .check.subscription-status-only.checked",
        {visible: true},
    );
    await common.screenshot(page, "step-1-all-channels");

    await check_icon_is_not_a_button(page, "Venice");
    await check_icon_is_not_a_button(page, "Rome");
    await common.screenshot(page, "step-2-hover-plus");

    // Clicking the checkmark opens the channel and keeps the subscription.
    await page.click("[data-stream-name='Venice'] .check");
    await page.waitForSelector(".stream-row[data-stream-name='Venice'].active", {visible: true});
    await page.waitForSelector(
        "[data-stream-name='Venice'] .check.subscription-status-only.checked",
        {visible: true},
    );
    await common.screenshot(page, "step-3-after-click-still-subscribed");
}

await common.run_test(visual_test);
