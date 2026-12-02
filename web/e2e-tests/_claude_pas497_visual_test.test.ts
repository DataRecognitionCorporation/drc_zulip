import type {Page} from "puppeteer";

import * as common from "./lib/common.ts";

const results: string[] = [];

function check(name: string, ok: boolean): void {
    results.push(`${ok ? "PASS" : "FAIL"}: ${name}`);
    console.log(`${ok ? "PASS" : "FAIL"}: ${name}`);
}

// Dev users have no idle presence, so mark a few buddy list rows idle
// the way buddy_list_presence.ts does.
async function mark_rows_idle(page: Page): Promise<void> {
    await page.evaluate(() => {
        const circles = [...document.querySelectorAll("#right-sidebar .buddy-list-section .user-circle")];
        for (const circle of circles.slice(1, 4)) {
            circle.classList.remove(
                "user-circle-active",
                "zulip-icon-user-circle-active",
                "user-circle-offline",
                "zulip-icon-user-circle-offline",
            );
            circle.classList.add("user-circle-idle", "zulip-icon-user-circle-idle");
        }
    });
}

async function idle_style(page: Page): Promise<{color: string; fill: string; background: string}> {
    return await page.$eval("#right-sidebar .buddy-list-section .user-circle-idle", (circle) => {
        const style = getComputedStyle(circle);
        return {
            color: style.color,
            fill: style.getPropertyValue("-webkit-text-fill-color"),
            background: style.backgroundImage,
        };
    });
}

async function visual_test(page: Page): Promise<void> {
    await common.log_in(page);
    await page.click("#stream_filters .narrow-filter .stream-name");
    await page.waitForSelector("#right-sidebar .buddy-list-section .user-circle");

    await mark_rows_idle(page);
    const expected_color = await page.evaluate(() => {
        const probe = document.createElement("span");
        probe.style.color = "hsl(29deg 84% 51%)";
        document.body.append(probe);
        const color = getComputedStyle(probe).color;
        probe.remove();
        return color;
    });
    const light = await idle_style(page);
    console.log(`light: ${JSON.stringify(light)}`);
    check("idle icon uses the 9.2 orange", light.color === expected_color);
    check("idle icon has no faded gradient", light.background === "none");
    const $sidebar = await page.$("#right-sidebar");
    await $sidebar!.screenshot({path: "var/puppeteer/pas497-light.png"});

    await page.evaluate(() => {
        document.documentElement.classList.remove("color-scheme-automatic");
        document.documentElement.classList.add("dark-theme");
    });
    await mark_rows_idle(page);
    const dark = await idle_style(page);
    console.log(`dark: ${JSON.stringify(dark)}`);
    check("idle icon keeps the 9.2 orange in dark theme", dark.color === expected_color);
    await $sidebar!.screenshot({path: "var/puppeteer/pas497-dark.png"});

    // Compact user list style, which has no avatars, as in production.
    await page.evaluate(async () => {
        const csrf = document.querySelector<HTMLInputElement>("input[name=csrfmiddlewaretoken]")!.value;
        await fetch("/json/settings", {
            method: "PATCH",
            headers: {"X-CSRFToken": csrf},
            body: new URLSearchParams({user_list_style: "1"}),
        });
    });
    await page.reload();
    await page.waitForSelector("#right-sidebar .buddy-list-section .user-circle");
    await mark_rows_idle(page);
    const compact = await idle_style(page);
    check("idle icon uses the 9.2 orange without avatars", compact.color === expected_color);
    const $compact_sidebar = await page.$("#right-sidebar");
    await $compact_sidebar!.screenshot({path: "var/puppeteer/pas497-compact.png"});

    const failures = results.filter((result) => result.startsWith("FAIL"));
    console.log(`\n${results.length - failures.length}/${results.length} visual checks passed`);
    if (failures.length > 0) {
        throw new Error(failures.join("\n"));
    }
}

await common.run_test(visual_test);
