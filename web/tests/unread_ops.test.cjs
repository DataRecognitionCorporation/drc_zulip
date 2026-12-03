"use strict";

const assert = require("node:assert/strict");

const {make_message_list} = require("./lib/message_list.cjs");
const {mock_esm, set_global, zrequire} = require("./lib/namespace.cjs");
const {run_test} = require("./lib/test.cjs");

set_global("document", {hasFocus: () => true});
const channel = mock_esm("../src/channel");
const unread_ui = mock_esm("../src/unread_ui");
const message_lists = zrequire("message_lists");
const unread = zrequire("unread");
const unread_ops = zrequire("unread_ops");

run_test("get_message_count_text", () => {
    unread.set_old_unreads_missing_for_tests(true);
    assert.equal(
        unread_ops.get_message_count_text(5),
        "translated: 5+ messages will be marked as read.",
    );
    assert.equal(
        unread_ops.get_message_count_text(1),
        "translated: 1+ messages will be marked as read.",
    );

    unread.set_old_unreads_missing_for_tests(false);
    assert.equal(
        unread_ops.get_message_count_text(5),
        "translated: 5 messages will be marked as read.",
    );
    assert.equal(
        unread_ops.get_message_count_text(1),
        "translated: 1 message will be marked as read.",
    );
});

run_test("marking a topic unread does not resume a newly opened near view", ({override}) => {
    let on_success;
    override(channel, "post", ({success}) => {
        on_success = success;
    });
    override(unread_ui, "hide_unread_banner", () => {});

    unread_ops.mark_topic_as_unread(7, "lunch");
    const list = make_message_list([
        {operator: "channel", operand: "7"},
        {operator: "topic", operand: "lunch"},
        {operator: "near", operand: "42"},
    ]);
    message_lists.set_current(list);
    const response = {
        processed_count: 1,
        updated_count: 1,
        first_processed_id: 42,
        last_processed_id: 42,
        found_oldest: true,
        found_newest: true,
        ignored_because_not_subscribed_channels: [],
    };
    on_success(response);
    assert.equal(list.reading_prevented, true);

    unread_ops.mark_topic_as_read(7, "lunch");
    on_success(response);
    assert.equal(list.reading_prevented, false);
});
