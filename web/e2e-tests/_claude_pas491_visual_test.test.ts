import type {Page} from "puppeteer";

import * as common from "./lib/common.ts";

const results: string[] = [];

function check(name: string, ok: boolean): void {
    results.push(`${ok ? "PASS" : "FAIL"}: ${name}`);
    console.log(`${ok ? "PASS" : "FAIL"}: ${name}`);
}

async function pill_names(page: Page): Promise<string[]> {
    return await page.$$eval("#invite_streams_container .pill .pill-label", (labels) =>
        labels.map((label) => label.textContent!.trim()),
    );
}

async function visual_test(page: Page): Promise<void> {
    await common.log_in(page);

    await page.click("#settings-dropdown");
    await page.waitForSelector("#gear-menu-dropdown .invite-user-link", {visible: true});
    await page.click("#gear-menu-dropdown .invite-user-link");
    await page.waitForSelector("#invite-user-modal #invite_streams_container", {visible: true});

    const checkbox_count = await page.$$eval("#invite_select_default_streams", (els) => els.length);
    check("default channels checkbox is removed", checkbox_count === 0);

    const default_pills = await pill_names(page);
    console.log(`default pills: ${default_pills.join(", ")}`);
    check("picker starts with the default channels", default_pills.length > 0);
    await common.screenshot(page, "pas491-invite-modal-member");

    await page.select("#invite_as", "600");
    const guest_pills = await pill_names(page);
    check(
        "switching to guests keeps the default channels",
        JSON.stringify(guest_pills) === JSON.stringify(default_pills),
    );
    await common.screenshot(page, "pas491-invite-modal-guest");

    await common.select_item_via_typeahead(
        page,
        "#invite_streams_container .input",
        "Venice",
        "Venice",
    );
    const added_pills = await pill_names(page);
    check("admins can add another channel", added_pills.length === default_pills.length + 1);

    await page.setRequestInterception(true);
    const request_body = new Promise<string>((resolve) => {
        page.on("request", (request) => {
            if (request.url().endsWith("/json/invites") && request.method() === "POST") {
                resolve(request.postData() ?? "");
                void request.abort();
            } else {
                void request.continue();
            }
        });
    });
    await page.type("#invitee_emails", "Smith, Alex, pas491@zulip.com");
    await page.click("#invite-user-modal .dialog_submit_button");
    const params = new URLSearchParams(await request_body);
    const sent_stream_ids = JSON.parse(params.get("stream_ids") ?? "[]") as number[];
    check(
        "request sends the picked channels without default subscriptions",
        params.get("include_realm_default_subscriptions") === "false" &&
            sent_stream_ids.length === added_pills.length,
    );

    const failures = results.filter((result) => result.startsWith("FAIL"));
    console.log(`\n${results.length - failures.length}/${results.length} visual checks passed`);
    if (failures.length > 0) {
        throw new Error(failures.join("\n"));
    }
}

await common.run_test(visual_test);
