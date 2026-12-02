import assert from "node:assert/strict";
import * as fs from "node:fs";
import * as url from "node:url";

import type {Page} from "puppeteer";

import * as common from "./lib/common.ts";

type Credentials = {username: string; password: string};
const member = (
    JSON.parse(
        fs.readFileSync(
            url.fileURLToPath(
                new URL("../../var/puppeteer/_claude_pas474_credentials.json", import.meta.url),
            ),
            "utf8",
        ),
    ) as Record<string, Credentials>
)["member"]!;

// Users actually drawn in the buddy list (any section that is displayed).
async function visible_buddy_user_ids(page: Page): Promise<string[]> {
    return await page.$$eval(
        "#buddy-list-users-matching-view-container, #buddy-list-participants-container, #buddy-list-other-users-container",
        (containers) =>
            containers
                .filter((c) => !c.classList.contains("no-display"))
                .flatMap((c) =>
                    [...c.querySelectorAll<HTMLElement>(".user_sidebar_entry")].map(
                        (li) => li.dataset["userId"] ?? "",
                    ),
                ),
    );
}

const VIEWS = [
    ["inbox", "#inbox"],
    ["recent", "#recent"],
    ["combined-feed", "#feed"],
    ["mentions", "#narrow/is/mentioned"],
    ["reactions", "#narrow/has/reaction/sender/me"],
    ["starred", "#narrow/is/starred"],
    ["drafts", "#drafts"],
] as const;

async function check_views(page: Page, role: string, expect_users: boolean): Promise<void> {
    for (const [name, hash] of VIEWS) {
        await page.goto(`http://zulip.zulipdev.com:9981/${hash}`);
        await page.waitForSelector("#buddy-list-users-matching-view", {visible: false});
        // Let the buddy list redraw for the new view.
        await page.waitForFunction(() => document.querySelector("#user-list") !== null);
        await page.waitForNetworkIdle({idleTime: 500});
        const ids = await visible_buddy_user_ids(page);
        console.log(role, name, "buddy list users:", ids.length);
        if (expect_users) {
            assert.ok(ids.length > 1, `${role} should see users in ${name}`);
        } else {
            assert.equal(ids.length, 0, `${role} sees ${ids.length} users in ${name}`);
        }
        await common.screenshot(page, `${role}-${name}`);
    }
}

async function visual_test(page: Page): Promise<void> {
    // Owner (Desdemona): unchanged, sees users in every view.
    await common.log_in(page);
    await check_views(page, "owner", true);
    await common.log_out(page);

    // Member (Hamlet): nobody outside a conversation.
    await common.log_in(page, member);
    await check_views(page, "member", false);

    // In a channel, only that channel's subscribers, and no "Others".
    await page.goto("http://zulip.zulipdev.com:9981/#narrow/channel/Verona");
    await page.waitForNetworkIdle({idleTime: 500});
    const others_hidden = await page.$eval("#buddy-list-other-users-container", (el) =>
        el.classList.contains("no-display"),
    );
    const ids = await visible_buddy_user_ids(page);
    console.log("member verona buddy list users:", ids.length, "others hidden:", others_hidden);
    assert.ok(others_hidden);
    assert.ok(ids.length > 0);
    await common.screenshot(page, "member-verona");
}

await common.run_test(visual_test);
