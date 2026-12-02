import type {Page} from "puppeteer";

import * as common from "./lib/common.ts";

const results: string[] = [];
function check(name: string, ok: boolean): void {
    results.push(`${ok ? "PASS" : "FAIL"}: ${name}`);
    console.log(`${ok ? "PASS" : "FAIL"}: ${name}`);
}

function make_rows(prefix: string, count: number): string[] {
    return Array.from({length: count}, (_, i) => `Last${i}, First${i}, ${prefix}${i}@zulip.com`);
}

async function open_invite_modal(page: Page): Promise<void> {
    await page.waitForSelector(".invite-user-link");
    await page.evaluate(() => {
        document.querySelector<HTMLElement>(".invite-user-link")!.click();
    });
    await page.waitForSelector("#invite-user-modal", {visible: true});
    await common.wait_for_micromodal_to_open(page);
}

async function set_rows(page: Page, rows: string[]): Promise<void> {
    await page.evaluate((text) => {
        const textarea = document.querySelector<HTMLTextAreaElement>("#invitee_emails")!;
        textarea.value = text;
        textarea.dispatchEvent(new Event("input", {bubbles: true}));
    }, rows.join("\n"));
}

async function submit(page: Page): Promise<void> {
    await page.waitForSelector("#invite-user-modal .dialog_submit_button:not([disabled])");
    await page.click("#invite-user-modal .dialog_submit_button");
}

async function bulk_import_chunk_test(page: Page): Promise<void> {
    await common.log_in(page);

    await page.evaluate(async () => {
        const csrf_token =
            document.querySelector<HTMLInputElement>('input[name="csrfmiddlewaretoken"]')?.value ??
            "";
        for (const name of ["first_name", "last_name"]) {
            await fetch("/json/realm/profile_fields", {
                method: "POST",
                headers: {
                    "Content-Type": "application/x-www-form-urlencoded",
                    "X-CSRFToken": csrf_token,
                },
                body: `name=${name}&field_type=1`,
            });
        }
    });

    let invite_posts = 0;
    page.on("request", (request) => {
        if (request.method() === "POST" && request.url().endsWith("/json/invites")) {
            invite_posts += 1;
        }
    });

    // 120 users should go out as 3 requests of at most 50.
    await open_invite_modal(page);
    await set_rows(page, make_rows("chunked", 120));
    await submit(page);
    await page.waitForSelector("#invite-success-banner-container .banner", {visible: true});
    await common.screenshot(page, "step-1-chunked-success");
    check("120 users sent as 3 requests", invite_posts === 3);
    check(
        "textarea cleared after success",
        (await page.$eval("#invitee_emails", (el) => (el as HTMLTextAreaElement).value)) === "",
    );
    check(
        "submit button re-enabled",
        await page.$eval(
            "#invite-user-modal .dialog_submit_button",
            (el) => !(el as HTMLButtonElement).disabled,
        ),
    );
    const last_user_exists = await page.evaluate(async () => {
        const response = await fetch("/json/users/chunked119@zulip.com");
        return response.ok;
    });
    check("last user of last chunk was created", last_user_exists);

    // A bad row in the second chunk: the first chunk is imported and
    // only the remaining rows stay in the textarea.
    invite_posts = 0;
    const rows = make_rows("partial", 60);
    rows[55] = "Bad, Row, not-an-email";
    await set_rows(page, rows);
    await submit(page);
    await page.waitForSelector("#dialog_error", {visible: true});
    await page.waitForFunction(
        () =>
            !document.querySelector<HTMLButtonElement>("#invite-user-modal .dialog_submit_button")
                ?.disabled,
    );
    await common.screenshot(page, "step-2-partial-failure");
    check("stopped after the failing chunk", invite_posts === 2);
    const remaining = await page.$eval(
        "#invitee_emails",
        (el) => (el as HTMLTextAreaElement).value,
    );
    check(
        "only the failed chunk's rows remain",
        remaining.split("\n").length === 10 && remaining.startsWith("Last50, First50"),
    );
    const error_text = await page.$eval("#dialog_error", (el) => el.textContent ?? "");
    console.log(`error text: ${error_text.trim()}`);
    check("error says 50 users were added", error_text.includes("50 users were added"));

    const failures = results.filter((r) => r.startsWith("FAIL"));
    console.log(`\n${results.length - failures.length}/${results.length} tests passed`);
    if (failures.length > 0) {
        throw new Error(failures.join("\n"));
    }
}

await common.run_test(bulk_import_chunk_test);
