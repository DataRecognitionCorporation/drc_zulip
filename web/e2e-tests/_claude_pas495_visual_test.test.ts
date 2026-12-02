import assert from "node:assert/strict";
import * as fs from "node:fs";
import * as url from "node:url";

import type {Page} from "puppeteer";

import * as common from "./lib/common.ts";

type Credentials = {username: string; password: string};
function read_credentials(name: string): Record<string, Credentials> {
    return JSON.parse(
        fs.readFileSync(
            url.fileURLToPath(new URL(`../../var/puppeteer/${name}`, import.meta.url)),
            "utf8",
        ),
    ) as Record<string, Credentials>;
}
const member = read_credentials("_claude_pas474_credentials.json")["member"]!;
const moderator = read_credentials("_claude_pas495_credentials.json")["moderator"]!;

const top_button = "#drc-create-channel-top .subscribe-more-link";

async function visual_test(page: Page): Promise<void> {
    // Desdemona is an organization owner in the dev data.
    await common.log_in(page);
    await page.waitForSelector(top_button, {visible: true});
    await page.waitForSelector("#subscribe-to-more-streams .subscribe-more-link", {
        visible: true,
    });
    await common.screenshot(page, "step-1-owner-sidebar");

    const box = await page.$eval("#left-sidebar", (el) => {
        const r = el.getBoundingClientRect();
        return {x: r.x, y: r.y, width: r.width, height: Math.min(r.height, 500)};
    });
    await page.screenshot({path: "var/puppeteer/step-1b-owner-sidebar-top.png", clip: box});

    await page.hover(top_button);
    await page.screenshot({
        path: "var/puppeteer/step-2-hover-top-button.png",
        clip: {...box, height: 160},
    });

    await page.click(top_button);
    await page.waitForSelector("#subscription_overlay", {visible: true});
    await page.waitForSelector('xpath///*[text()="Configure new channel settings"]', {
        visible: true,
    });
    assert.ok((await page.url()).includes("#channels/new"));
    await common.screenshot(page, "step-3-create-form");
    await page.keyboard.press("Escape");
    await page.waitForSelector("#subscription_overlay", {hidden: true});
    await common.log_out(page);

    // A member and a moderator do not get the button.
    for (const [role, credentials] of [
        ["member", member],
        ["moderator", moderator],
    ] as const) {
        await common.log_in(page, credentials);
        await page.waitForSelector("#left-sidebar-search", {visible: true});
        assert.equal(await page.$(top_button), null, `${role} sees the button`);
        await common.screenshot(page, `step-4-${role}-sidebar`);
        if (role === "member") {
            await common.log_out(page);
        }
    }
}

await common.run_test(visual_test);
