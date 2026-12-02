import * as fs from "node:fs";
import * as url from "node:url";

import type {Page} from "puppeteer";

import * as common from "./lib/common.ts";

// Generated outside the test from `./manage.py print_initial_password`
// for hamlet (member) and polonius (guest).
type Credentials = {username: string; password: string};
const credentials = JSON.parse(
    fs.readFileSync(
        url.fileURLToPath(
            new URL("../../var/puppeteer/_claude_pas474_credentials.json", import.meta.url),
        ),
        "utf8",
    ),
) as {member: Credentials; guest: Credentials};

const realm_url = "http://zulip.zulipdev.com:9981/";
const results: string[] = [];

function check(name: string, ok: boolean): void {
    results.push(`${ok ? "PASS" : "FAIL"}: ${name}`);
    console.log(`${ok ? "PASS" : "FAIL"}: ${name}`);
}

async function count(page: Page, selector: string): Promise<number> {
    return await page.$$eval(selector, (elements) => elements.length);
}

async function becomes_visible(page: Page, selector: string, timeout: number): Promise<boolean> {
    try {
        await page.waitForSelector(selector, {visible: true, timeout});
        return true;
    } catch {
        return false;
    }
}

async function hash_becomes(page: Page, hash: string): Promise<boolean> {
    try {
        await page.waitForFunction(
            (expected: string) => window.location.hash === expected,
            {timeout: 5000},
            hash,
        );
        return true;
    } catch {
        return false;
    }
}

async function hash_starts_with(page: Page, prefix: string): Promise<boolean> {
    try {
        await page.waitForFunction(
            (expected: string) => window.location.hash.startsWith(expected),
            {timeout: 5000},
            prefix,
        );
        return true;
    } catch {
        return false;
    }
}

// The test server runs with RESTRICT_STATUS_AND_PROFILE_FOR_MEMBERS_AND_GUESTS
// off, so members can still set a status through the API here.
async function set_own_status_via_api(page: Page): Promise<void> {
    await page.evaluate(async () => {
        const csrf_token =
            document.querySelector<HTMLInputElement>('input[name="csrfmiddlewaretoken"]')
                ?.value ?? "";
        const response = await fetch("/json/users/me/status", {
            method: "POST",
            headers: {
                "Content-Type": "application/x-www-form-urlencoded",
                "X-CSRFToken": csrf_token,
            },
            body: new URLSearchParams({
                status_text: "PAS-474 check",
                emoji_name: "car",
                emoji_code: "1f697",
                reaction_type: "unicode_emoji",
            }).toString(),
        });
        if (!response.ok) {
            throw new Error(await response.text());
        }
    });
    await page.waitForSelector(".user_sidebar_entry_me .status-emoji", {visible: true});
}

async function settings_sections(page: Page): Promise<string[]> {
    return await page.$$eval(
        "#settings_overlay_container .normal-settings-list li[data-section]",
        (items) => items.map((item) => item.dataset["section"] ?? ""),
    );
}

async function close_popover(page: Page, selector: string): Promise<void> {
    await page.keyboard.press("Escape");
    await page.waitForSelector(selector, {hidden: true});
}

async function open_gear_menu(page: Page): Promise<void> {
    await page.click("#settings-dropdown");
    await page.waitForSelector("#gear-menu-dropdown", {visible: true});
}

async function open_personal_menu(page: Page): Promise<void> {
    await common.open_personal_menu(page);
    await page.waitForSelector("#personal-menu-dropdown", {visible: true});
}

async function open_user_card_from_buddy_list(page: Page, row_selector: string): Promise<void> {
    // Rows in a collapsed "Others" section are hidden until it's expanded.
    if (!(await becomes_visible(page, row_selector, 2000))) {
        await page.click("#buddy-list-other-users-container .buddy-list-subsection-header");
    }
    await page.waitForSelector(row_selector, {visible: true});
    await page.hover(row_selector);
    // The default "with avatar" list style has no menu icon; clicking the
    // avatar opens the user card instead.
    const avatar_selector = `${row_selector} .user-profile-picture`;
    await page.click(
        (await page.$(avatar_selector))
            ? avatar_selector
            : `${row_selector} .user-list-sidebar-menu-icon`,
    );
    await page.waitForSelector("#user_card_popover", {visible: true});
}

async function open_settings(page: Page, section: string, section_selector: string): Promise<void> {
    await page.goto(`${realm_url}#settings/${section}`);
    await page.waitForSelector(section_selector, {visible: true});
}

async function close_settings(page: Page): Promise<void> {
    await page.keyboard.press("Escape");
    await page.waitForSelector("#settings_overlay_container", {hidden: true});
}

async function check_restricted_menus(page: Page, label: string): Promise<void> {
    // DRC guests only see buddy list users in the channel or DM they're
    // viewing, so start in Verona, which both test users are subscribed to.
    const verona_id = await common.get_stream_id(page, "Verona");
    await page.goto(`${realm_url}#narrow/channel/${verona_id}-Verona`);
    await set_own_status_via_api(page);

    const othello_id = await common.get_user_id_from_name(page, common.fullname.othello);
    await open_user_card_from_buddy_list(page, `.user_sidebar_entry[data-user-id="${othello_id}"]`);
    check(
        `${label}: other user's card hides Mute this user`,
        (await count(
            page,
            "#user_card_popover :is(.sidebar-popover-mute-user, .sidebar-popover-unmute-user)",
        )) === 0,
    );
    await common.screenshot(page, `pas474-${label}-other-user-card`);
    await close_popover(page, "#user_card_popover");

    await open_user_card_from_buddy_list(page, ".user_sidebar_entry_me");
    check(
        `${label}: own user card hides status and invisible mode`,
        (await count(
            page,
            "#user_card_popover :is(.user-card-clear-status-button, .update_status_text, .invisible_mode_turn_on, .invisible_mode_turn_off)",
        )) === 0,
    );
    await common.screenshot(page, `pas474-${label}-own-user-card`);
    await close_popover(page, "#user_card_popover");

    await page.click(".user_sidebar_entry_me .status-emoji");
    check(
        `${label}: own buddy list status emoji does not open the status modal`,
        !(await becomes_visible(page, "#set-user-status-modal", 2000)),
    );
    check(
        `${label}: own buddy list status emoji opens the DM view instead`,
        await hash_starts_with(page, "#narrow/dm/"),
    );
    await common.screenshot(page, `pas474-${label}-status-emoji-click`);

    await open_gear_menu(page);
    check(
        `${label}: gear menu hides Organization settings and Groups`,
        (await count(
            page,
            '#gear-menu-dropdown :is(a[href^="#organization"], a[href^="#groups"])',
        )) === 0,
    );
    check(
        `${label}: gear menu hides Usage statistics, Integrations and API links`,
        (await count(
            page,
            '#gear-menu-dropdown :is(a[href="/stats"], a[href="/integrations/"], a[href="/api/"])',
        )) === 0,
    );
    check(
        `${label}: gear menu keeps Personal settings`,
        (await count(page, '#gear-menu-dropdown a[href="#settings"]')) === 1,
    );
    await common.screenshot(page, `pas474-${label}-gear-menu`);
    await close_popover(page, "#gear-menu-dropdown");

    await page.click("#help-menu");
    await page.waitForSelector("#help-menu-dropdown", {visible: true});
    check(
        `${label}: help menu hides Help center and About Zulip`,
        (await count(
            page,
            '#help-menu-dropdown :is(a[href="/help/"], #gear_menu_about_zulip)',
        )) === 0,
    );
    await common.screenshot(page, `pas474-${label}-help-menu`);
    await close_popover(page, "#help-menu-dropdown");

    await open_personal_menu(page);
    check(
        `${label}: personal menu hides status and invisible mode`,
        (await count(
            page,
            "#personal-menu-dropdown :is(.personal-menu-status-wrapper, .update_status_text, .invisible_mode_turn_on, .invisible_mode_turn_off)",
        )) === 0,
    );
    await common.screenshot(page, `pas474-${label}-personal-menu`);
    await close_popover(page, "#personal-menu-dropdown");
}

async function check_restricted_settings(page: Page, label: string): Promise<void> {
    await open_settings(page, "profile", "#profile-settings");
    const sections = await settings_sections(page);
    check(
        `${label}: settings sidebar hides Account & privacy, Bots and Topics`,
        !sections.some((section) => ["account-and-privacy", "bots", "topics"].includes(section)),
    );
    check(
        `${label}: settings sidebar keeps Profile, Preferences, Notifications, Alert words, Muted users`,
        ["profile", "preferences", "notifications", "alert-words", "muted-users"].every(
            (section) => sections.includes(section),
        ),
    );
    check(
        `${label}: settings overlay has no Personal/Organization switcher`,
        (await count(page, "#settings_overlay_container .tab-container > *")) === 0,
    );
    check(
        `${label}: profile hides custom profile fields`,
        (await count(page, "#profile-settings .custom_user_field")) === 0,
    );
    await common.screenshot(page, `pas474-${label}-settings-profile`);

    await open_settings(page, "preferences", "#user-preferences");
    check(
        `${label}: preferences hide the typing notifications checkbox`,
        (await count(page, "#user-preferences #user_receives_typing_notifications")) === 0,
    );
    check(
        `${label}: preferences hide the Left sidebar section`,
        (await count(page, "#user-preferences .left-sidebar-settings")) === 0,
    );
    await page.evaluate(() => {
        document
            .querySelector("#user-preferences #user_web_inbox_show_channel_folders")
            ?.scrollIntoView({block: "center"});
    });
    await common.screenshot(page, `pas474-${label}-settings-preferences-typing-area`);
    await page.evaluate(() => {
        const subsections = document.querySelectorAll("#user-preferences .subsection-parent");
        subsections[subsections.length - 1]?.scrollIntoView({block: "end"});
    });
    await common.screenshot(page, `pas474-${label}-settings-preferences-bottom`);

    await open_settings(page, "notifications", "#user-notification-settings");
    check(
        `${label}: notifications hide everything but the sound`,
        (await count(
            page,
            "#user-notification-settings :is(.general_notifications, .mobile_notifications, .desktop-notification-settings-banners, #user_desktop_icon_count_display, #user_enable_desktop_notifications)",
        )) === 0 &&
            (await count(page, "#user-notification-settings #user_notification_sound")) === 1,
    );
    const sound_select_enabled = await page.$eval(
        "#user_notification_sound",
        (select) => !(select as HTMLSelectElement).disabled,
    );
    check(`${label}: notification sound select is enabled`, sound_select_enabled);
    if (sound_select_enabled) {
        const new_sound = await page.$eval("#user_notification_sound", (element) => {
            const select = element as HTMLSelectElement;
            return (
                [...select.options].find(
                    (option) => option.value !== select.value && option.value !== "none",
                )?.value ?? ""
            );
        });
        await page.select("#user_notification_sound", new_sound);
        let saved = true;
        try {
            await page.waitForFunction(
                () =>
                    document
                        .querySelector("#user-notification-settings .desktop-message-settings-status")
                        ?.textContent?.includes("Saved") === true,
                {timeout: 5000},
            );
        } catch {
            saved = false;
        }
        check(`${label}: changing the notification sound saves (${new_sound})`, saved);
    }
    await common.screenshot(page, `pas474-${label}-settings-notifications`);

    for (const hidden_section of ["account-and-privacy", "your-bots", "bots", "topics"]) {
        await page.goto(`${realm_url}#settings/${hidden_section}`);
        const redirected = await hash_becomes(page, "#settings/profile");
        const active_section = await page.$eval(
            "#settings_overlay_container .normal-settings-list li.active",
            (item) => (item as HTMLElement).dataset["section"],
        );
        check(
            `${label}: #settings/${hidden_section} redirects to profile`,
            redirected && active_section === "profile",
        );
    }
    await common.screenshot(page, `pas474-${label}-settings-hidden-section-redirect`);
    await close_settings(page);

    for (const blocked_hash of ["#organization/organization-profile", "#groups/your"]) {
        await page.goto(`${realm_url}${blocked_hash}`);
        const overlay_opened = await becomes_visible(
            page,
            "#settings_overlay_container, #groups_overlay",
            2000,
        );
        check(`${label}: ${blocked_hash} stays on the home view`, !overlay_opened);
    }
    await common.screenshot(page, `pas474-${label}-organization-blocked`);

    await page.goto(`${realm_url}#settings/profile`);
    check(
        `${label}: #settings still opens after a blocked hash`,
        await becomes_visible(page, "#profile-settings", 5000),
    );
    await close_settings(page);
}

async function check_member_group_popover(page: Page): Promise<void> {
    await common.send_message(page, "stream", {
        stream_name: "Verona",
        topic: "pas474 group popover",
        content: "@_*hamletcharacters* group popover check",
    });
    const list_id = await common.get_current_msg_list_id(page);
    const mention_selector = `.message-list[data-message-list-id='${list_id}'] .user-group-mention`;
    await page.waitForSelector(mention_selector, {visible: true});
    const mentions = await page.$$(mention_selector);
    await mentions.at(-1)!.click();
    await page.waitForSelector(".user-group-info-popover", {visible: true});
    check(
        "member: group popover hides Group settings and View all links",
        (await count(
            page,
            '.user-group-info-popover :is(a[href^="#groups"], a[href^="#organization"])',
        )) === 0,
    );
    await common.screenshot(page, "pas474-member-group-popover");
    await close_popover(page, ".user-group-info-popover");
}

async function check_owner_unaffected(page: Page): Promise<void> {
    await set_own_status_via_api(page);
    await page.click(".user_sidebar_entry_me .status-emoji");
    check(
        "owner: own buddy list status emoji opens the status modal",
        await becomes_visible(page, "#set-user-status-modal", 5000),
    );
    await common.screenshot(page, "pas474-owner-status-modal");
    await page.keyboard.press("Escape");
    await page.waitForSelector("#set-user-status-modal", {hidden: true});

    await open_gear_menu(page);
    check(
        "owner: gear menu shows Organization settings",
        (await count(page, '#gear-menu-dropdown a[href="#organization"]')) === 1,
    );
    await common.screenshot(page, "pas474-owner-gear-menu");
    await close_popover(page, "#gear-menu-dropdown");

    await page.click("#help-menu");
    await page.waitForSelector("#help-menu-dropdown", {visible: true});
    check(
        "owner: help menu shows Help center and About Zulip",
        (await count(
            page,
            '#help-menu-dropdown :is(a[href="/help/"], #gear_menu_about_zulip)',
        )) === 2,
    );
    await common.screenshot(page, "pas474-owner-help-menu");
    await close_popover(page, "#help-menu-dropdown");

    await open_personal_menu(page);
    check(
        "owner: personal menu shows status and invisible mode",
        (await count(page, "#personal-menu-dropdown .update_status_text")) > 0 &&
            (await count(
                page,
                "#personal-menu-dropdown :is(.invisible_mode_turn_on, .invisible_mode_turn_off)",
            )) === 1,
    );
    await common.screenshot(page, "pas474-owner-personal-menu");
    await close_popover(page, "#personal-menu-dropdown");

    await open_settings(page, "profile", "#profile-settings");
    const sections = await settings_sections(page);
    check(
        "owner: settings sidebar shows Account & privacy, Bots and Topics",
        ["account-and-privacy", "bots", "topics"].every((section) => sections.includes(section)),
    );
    check(
        "owner: settings overlay shows the Personal/Organization switcher",
        (await count(page, "#settings_overlay_container .tab-container > *")) > 0,
    );
    check(
        "owner: profile shows custom profile fields",
        (await count(page, "#profile-settings .custom_user_field")) > 0,
    );
    await common.screenshot(page, "pas474-owner-settings-profile");

    await open_settings(page, "preferences", "#user-preferences");
    check(
        "owner: preferences show typing notifications and Left sidebar",
        (await count(page, "#user-preferences #user_receives_typing_notifications")) === 1 &&
            (await count(page, "#user-preferences .left-sidebar-settings")) === 1,
    );

    await open_settings(page, "notifications", "#user-notification-settings");
    check(
        "owner: notifications show triggers and mobile sections",
        (await count(
            page,
            "#user-notification-settings :is(.general_notifications, .mobile_notifications)",
        )) === 2,
    );

    await page.goto(`${realm_url}#organization/organization-profile`);
    check(
        "owner: #organization opens organization settings",
        await becomes_visible(page, "#organization-profile", 5000),
    );
    await common.screenshot(page, "pas474-owner-organization");
}

async function pas474_visual_test(page: Page): Promise<void> {
    await common.log_in(page, credentials.member);
    await check_restricted_menus(page, "member");
    await check_restricted_settings(page, "member");
    await check_member_group_popover(page);
    await common.log_out(page);

    await common.log_in(page, credentials.guest);
    await check_restricted_menus(page, "guest");
    await check_restricted_settings(page, "guest");
    await common.log_out(page);

    await common.log_in(page);
    await check_owner_unaffected(page);

    const failures = results.filter((result) => result.startsWith("FAIL"));
    console.log(`\n${results.length - failures.length}/${results.length} visual checks passed`);
}

await common.run_test(pas474_visual_test);
