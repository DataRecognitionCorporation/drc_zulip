import $ from "jquery";

import * as browser_history from "./browser_history.ts";
import * as components from "./components.ts";
import * as hash_util from "./hash_util.ts";
import {$t} from "./i18n.ts";
import * as settings_data from "./settings_data.ts";
import * as sub_store from "./sub_store.ts";

export let toggler: components.Toggle;
export let select_tab = "personal";

// DRC: Members only get the Personal tab of channel settings (PAS-512).
const DRC_HIDDEN_TABS = ["general", "subscribers", "permissions"];

export function set_select_tab(right_side_tab: string): void {
    select_tab = settings_data.user_has_drc_channel_restrictions() ? "personal" : right_side_tab;
}

export function setup_toggler(): void {
    toggler = components.toggle({
        child_wants_focus: true,
        values: [
            {label: $t({defaultMessage: "General"}), key: "general"},
            {label: $t({defaultMessage: "Personal"}), key: "personal"},
            {label: $t({defaultMessage: "Subscribers"}), key: "subscribers"},
            {label: $t({defaultMessage: "Permissions"}), key: "permissions"},
        ],
        callback(_name, key) {
            $(".stream_section").hide();
            $(`[data-stream-section="${CSS.escape(key)}"]`).show();
            select_tab = key;
            const $stream_header = $("#channels_overlay_container .stream_settings_header");
            const stream_id = Number.parseInt($stream_header.attr("data-stream-id") ?? "", 10);
            const sub = sub_store.get(stream_id);
            if (sub) {
                const hash = hash_util.channels_settings_edit_url(sub, select_tab);
                browser_history.update(hash);
            }
            $("#stream_settings").toggleClass("subscribers-tab-active", key === "subscribers");
        },
    });

    if (settings_data.user_has_drc_channel_restrictions()) {
        // Hidden tabs cannot be selected; see select_tab in components.ts.
        for (const key of DRC_HIDDEN_TABS) {
            toggler
                .get()
                .find(`.ind-tab[data-tab-key="${CSS.escape(key)}"]`)
                .hide();
        }
    }
}
