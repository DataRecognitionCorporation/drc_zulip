import type {Page} from "puppeteer";

import * as common from "./lib/common.ts";

const results: string[] = [];

function check(name: string, ok: boolean): void {
    results.push(`${ok ? "PASS" : "FAIL"}: ${name}`);
    console.log(`${ok ? "PASS" : "FAIL"}: ${name}`);
}

async function visual_test(page: Page): Promise<void> {
    await common.log_in(page);

    await page.evaluate(() => {
        zulip_test.current_user.is_admin = false;
        zulip_test.current_user.is_moderator = false;
    });

    await page.click("#settings-dropdown");
    await page.waitForSelector("#gear-menu-dropdown", {visible: true});
    const gear_channel_settings_count = await page.$$eval(
        '#gear-menu-dropdown a[href="#channels/subscribed"]',
        (links) => links.length,
    );
    check("gear menu hides channel settings", gear_channel_settings_count === 0);
    await common.screenshot(page, "pas485-restricted-gear-menu");

    await page.keyboard.press("Escape");
    await page.click("#stream_filters .narrow-filter .stream-name");
    await page.waitForSelector("#message_view_header .message-header-stream-settings-button", {
        visible: true,
    });
    const channel_header_settings_is_link = await page.$eval(
        "#message_view_header .message-header-stream-settings-button",
        (element) => element.tagName === "A",
    );
    check("channel header title is not a settings link", !channel_header_settings_is_link);
    await common.screenshot(page, "pas485-restricted-channel-header");

    await page.hover("#stream_filters .narrow-filter .stream-sidebar-menu-icon");
    await page.click("#stream_filters .narrow-filter .stream-sidebar-menu-icon");
    await page.waitForSelector("#stream-actions-menu-popover", {visible: true});
    const restricted_channel_actions = await page.evaluate(() => ({
        settings:
            document.querySelectorAll("#stream-actions-menu-popover .open_stream_settings").length,
        unsubscribe:
            document.querySelectorAll("#stream-actions-menu-popover .popover_sub_unsub_button")
                .length,
        mute:
            document.querySelectorAll("#stream-actions-menu-popover .toggle_stream_muted").length,
    }));
    check(
        "channel menu hides settings, unsubscribe, and mute actions",
        Object.values(restricted_channel_actions).every((count) => count === 0),
    );
    await common.screenshot(page, "pas485-restricted-channel-menu");

    const failures = results.filter((result) => result.startsWith("FAIL"));
    console.log(`\n${results.length - failures.length}/${results.length} visual checks passed`);
    if (failures.length > 0) {
        throw new Error(failures.join("\n"));
    }
}

await common.run_test(visual_test);
