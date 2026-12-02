import type {Page} from "puppeteer";

import * as common from "./lib/common.ts";

const banner_link_selector =
    "#stream_creation_form .stream-creation-confirmation-banner .stream_narrow_link";

async function create_channel(page: Page, name: string, step: string): Promise<void> {
    await page.waitForSelector("input#create_stream_name", {visible: true});
    await page.type("input#create_stream_name", name);
    await common.screenshot(page, `${step}-a-form-filled`);
    await page.click("#stream_creation_go_to_subscribers");
    await page.waitForSelector(".finalize_create_stream", {visible: true});
    await page.click("form#stream_creation_form .finalize_create_stream");
    await page.waitForSelector(
        `xpath///*[${common.has_class_x("stream_narrow_link")} and text()="#${name}"]`,
        {visible: true},
    );
    await page.waitForSelector(`.stream-row[data-stream-name='${name}']`, {visible: true});
    await common.screenshot(page, `${step}-b-after-create`);
}

async function visual_test(page: Page): Promise<void> {
    await common.log_in(page);
    await common.open_streams_modal(page);
    await page.click("#add_new_subscription .create_stream_button");

    await create_channel(page, "PAS494 first", "step-1");
    await create_channel(page, "PAS494 second", "step-2");

    // Closing the banner removes it.
    await page.click(
        "#stream_creation_form .stream-creation-confirmation-banner .main-view-banner-close-button",
    );
    await page.waitForSelector(banner_link_selector, {hidden: true});
    await common.screenshot(page, "step-3-banner-closed");
}

await common.run_test(visual_test);
