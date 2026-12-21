"use strict";

const assert = require("node:assert/strict");

const {make_stream} = require("./lib/example_stream.cjs");
const {zrequire} = require("./lib/namespace.cjs");
const {run_test} = require("./lib/test.cjs");

const channel_folders = zrequire("channel_folders");
const stream_data = zrequire("stream_data");

run_test("basics", () => {
    const params = {};
    const frontend_folder = {
        name: "Frontend",
        description: "Channels for frontend discussions",
        rendered_description: "<p>Channels for frontend discussions</p>",
        creator_id: null,
        date_created: 1596710000,
        id: 1,
        is_archived: false,
        order: 0,
    };
    const backend_folder = {
        name: "Backend",
        description: "Channels for backend discussions",
        rendered_description: "<p>Channels for backend discussions</p>",
        creator_id: null,
        date_created: 1596720000,
        id: 2,
        is_archived: false,
        order: 1,
    };
    params.channel_folders = [frontend_folder, backend_folder];
    channel_folders.initialize(params);

    assert.deepEqual(channel_folders.get_channel_folders(), [frontend_folder, backend_folder]);
    assert.deepEqual(
        channel_folders.get_active_folder_ids(),
        new Set([frontend_folder.id, backend_folder.id]),
    );

    const devops_folder = {
        name: "Devops",
        description: "",
        rendered_description: "",
        creator_id: 1,
        date_created: 1596810000,
        id: 3,
        is_archived: false,
        order: 2,
    };
    channel_folders.add(devops_folder);
    assert.deepEqual(channel_folders.get_channel_folders(), [
        frontend_folder,
        backend_folder,
        devops_folder,
    ]);

    devops_folder.is_archived = true;
    assert.deepEqual(channel_folders.get_channel_folders(), [frontend_folder, backend_folder]);

    assert.deepEqual(channel_folders.get_channel_folders(true), [
        frontend_folder,
        backend_folder,
        devops_folder,
    ]);

    assert.deepEqual(
        channel_folders.get_all_folder_ids(),
        new Set([frontend_folder.id, backend_folder.id, devops_folder.id]),
    );

    assert.ok(channel_folders.is_valid_folder_id(frontend_folder.id));
    assert.ok(!channel_folders.is_valid_folder_id(999));

    assert.equal(channel_folders.get_channel_folder_by_id(frontend_folder.id), frontend_folder);

    const new_order = [backend_folder.id, devops_folder.id, frontend_folder.id];
    channel_folders.reorder(new_order);
    assert.equal(backend_folder.order, 0);
    assert.equal(devops_folder.order, 1);
    assert.equal(frontend_folder.order, 2);

    const stream_1 = make_stream({
        stream_id: 1,
        name: "Stream 1",
        folder_id: null,
    });
    const stream_2 = make_stream({
        stream_id: 2,
        name: "Stream 2",
        folder_id: frontend_folder.id,
    });
    const stream_3 = make_stream({
        stream_id: 3,
        name: "Stream 3",
        folder_id: devops_folder.id,
    });
    const stream_4 = make_stream({
        stream_id: 4,
        name: "Stream 4",
        folder_id: frontend_folder.id,
    });
    const stream_5 = make_stream({
        stream_id: 5,
        name: "channel 5",
        folder_id: frontend_folder.id,
    });
    stream_data.add_sub_for_tests(stream_1);

    assert.deepEqual(channel_folders.user_has_folders(), false);

    stream_data.add_sub_for_tests(stream_2);
    stream_data.add_sub_for_tests(stream_3);
    stream_data.add_sub_for_tests(stream_4);
    stream_data.add_sub_for_tests(stream_5);

    assert.deepEqual(channel_folders.get_stream_ids_in_folder(frontend_folder.id), [
        stream_2.stream_id,
        stream_4.stream_id,
        stream_5.stream_id,
    ]);
    assert.deepEqual(channel_folders.get_stream_ids_in_folder(devops_folder.id), [
        stream_3.stream_id,
    ]);
    assert.deepEqual(channel_folders.get_stream_ids_in_folder(backend_folder.id), []);

    assert.deepEqual(channel_folders.get_sorted_streams_in_folder(frontend_folder.id), [
        stream_5,
        stream_2,
        stream_4,
    ]);

    const subscribed_streams = new Set([
        stream_1.stream_id,
        stream_2.stream_id,
        stream_3.stream_id,
        stream_4.stream_id,
    ]);

    // Tests for get_channels_in_folders_matching_search_term_in_folder_name
    // Should match 'Frontend' folder and return its streams
    assert.deepEqual(
        channel_folders.get_channels_in_folders_matching_search_term_in_folder_name(
            "Front",
            subscribed_streams,
        ),
        [stream_2.stream_id, stream_4.stream_id],
    );

    // Should match 'Backend' folder and return no streams
    assert.deepEqual(
        channel_folders.get_channels_in_folders_matching_search_term_in_folder_name(
            "Back",
            subscribed_streams,
        ),
        [],
    );

    // Should match no folder and return empty array
    assert.deepEqual(
        channel_folders.get_channels_in_folders_matching_search_term_in_folder_name(
            "Nonexistent",
            subscribed_streams,
        ),
        [],
    );

    assert.deepEqual(channel_folders.user_has_folders(), true);

    // Unarchive the folder for further tests.
    devops_folder.is_archived = false;
    assert.deepEqual(channel_folders.get_folders_with_accessible_channels(), [
        devops_folder,
        frontend_folder,
    ]);

    // Remove a stream to test case of an inaccessible stream.
    stream_data.delete_sub(stream_3.stream_id);
    assert.deepEqual(channel_folders.get_folders_with_accessible_channels(), [frontend_folder]);
});

run_test("nested folders", () => {
    // project -> subproject -> identifier, mirroring the DRC tiered layout.
    const project = {
        name: "Project",
        description: "",
        rendered_description: "",
        creator_id: null,
        date_created: 1,
        id: 10,
        is_archived: false,
        order: 0,
        parent_id: null,
    };
    const subproject = {
        name: "Subproject",
        description: "",
        rendered_description: "",
        creator_id: null,
        date_created: 2,
        id: 11,
        is_archived: false,
        order: 1,
        parent_id: project.id,
    };
    const identifier = {
        name: "Identifier",
        description: "",
        rendered_description: "",
        creator_id: null,
        date_created: 3,
        id: 12,
        is_archived: false,
        order: 2,
        parent_id: subproject.id,
    };
    // A second top-level folder, declared after the nested chain to confirm
    // tree order is by parent/child, not declaration or id order.
    const other_root = {
        name: "Other",
        description: "",
        rendered_description: "",
        creator_id: null,
        date_created: 4,
        id: 13,
        is_archived: false,
        order: 3,
        parent_id: null,
    };
    channel_folders.initialize({
        channel_folders: [project, subproject, identifier, other_root],
    });

    // Depth is the number of ancestors.
    assert.equal(channel_folders.get_channel_folder_depth(project.id), 0);
    assert.equal(channel_folders.get_channel_folder_depth(subproject.id), 1);
    assert.equal(channel_folders.get_channel_folder_depth(identifier.id), 2);
    assert.equal(channel_folders.get_channel_folder_depth(other_root.id), 0);

    // Ancestors are nearest-parent first.
    assert.deepEqual(channel_folders.get_channel_folder_ancestor_ids(project.id), []);
    assert.deepEqual(channel_folders.get_channel_folder_ancestor_ids(identifier.id), [
        subproject.id,
        project.id,
    ]);

    // Tree order: each parent immediately followed by its descendants;
    // siblings sorted by name, so "Other" comes before "Project".
    assert.deepEqual(
        channel_folders.get_channel_folders_in_tree_order().map((folder) => folder.id),
        [other_root.id, project.id, subproject.id, identifier.id],
    );

    // Descendants are every folder nested anywhere below the given one.
    assert.deepEqual(channel_folders.get_channel_folder_descendant_ids(project.id), [
        subproject.id,
        identifier.id,
    ]);
    assert.deepEqual(channel_folders.get_channel_folder_descendant_ids(subproject.id), [
        identifier.id,
    ]);
    assert.deepEqual(channel_folders.get_channel_folder_descendant_ids(identifier.id), []);
    assert.deepEqual(channel_folders.get_channel_folder_descendant_ids(other_root.id), []);
});

run_test("tree order sorts folders alphabetically at each level", () => {
    let next_id = 100;
    const make_folder = (name, parent_id = null) => {
        next_id += 1;
        return {
            name,
            description: "",
            rendered_description: "",
            creator_id: null,
            date_created: next_id,
            id: next_id,
            is_archived: false,
            // `order` matches creation order, which must not decide the
            // sidebar order.
            order: next_id,
            parent_id,
        };
    };
    // Created in the order they showed up in the sidebar before PAS-505.
    const dnu736 = make_folder("DNU736");
    const eal280ft = make_folder("EAL280FT");
    const ega614ft = make_folder("EGA614FT");
    const pas = make_folder("PAS");
    const eak = make_folder("EAK120 & EAK121 FT");
    const pas_zeta = make_folder("zeta", pas.id);
    const pas_alpha = make_folder("Alpha", pas.id);
    channel_folders.initialize({
        channel_folders: [dnu736, eal280ft, ega614ft, pas, eak, pas_zeta, pas_alpha],
    });

    const tree_order_names = () =>
        channel_folders.get_channel_folders_in_tree_order().map((folder) => folder.name);

    // Top level A-Z; children stay under their parent, also A-Z, ignoring case.
    assert.deepEqual(tree_order_names(), [
        "DNU736",
        "EAK120 & EAK121 FT",
        "EAL280FT",
        "EGA614FT",
        "PAS",
        "Alpha",
        "zeta",
    ]);

    // A newly created folder takes its alphabetical place, not the end.
    channel_folders.add(make_folder("bravo"));
    assert.deepEqual(tree_order_names(), [
        "bravo",
        "DNU736",
        "EAK120 & EAK121 FT",
        "EAL280FT",
        "EGA614FT",
        "PAS",
        "Alpha",
        "zeta",
    ]);
});

run_test("folders with accessible channels include nested parents", () => {
    const project = {
        name: "Project",
        description: "",
        rendered_description: "",
        creator_id: null,
        date_created: 1,
        id: 30,
        is_archived: false,
        order: 0,
        parent_id: null,
    };
    const subproject = {
        name: "Subproject",
        description: "",
        rendered_description: "",
        creator_id: null,
        date_created: 2,
        id: 31,
        is_archived: false,
        order: 1,
        parent_id: project.id,
    };
    // An empty root folder with no channels anywhere in its subtree.
    const empty_root = {
        name: "Empty",
        description: "",
        rendered_description: "",
        creator_id: null,
        date_created: 3,
        id: 32,
        is_archived: false,
        order: 2,
        parent_id: null,
    };
    channel_folders.initialize({channel_folders: [project, subproject, empty_root]});

    // The only channel lives in the leaf subproject; the parent project has no
    // directly-assigned channels.
    const leaf_channel = make_stream({
        stream_id: 60,
        name: "leaf",
        folder_id: subproject.id,
    });
    stream_data.add_sub_for_tests(leaf_channel);

    // Both the leaf and its ancestor are considered to have accessible
    // channels; the wholly-empty root is not.
    assert.deepEqual(
        channel_folders.get_folders_with_accessible_channels().map((folder) => folder.id),
        [project.id, subproject.id],
    );
});

run_test("parse_auto_channel_folder_name", () => {
    assert.deepEqual(
        channel_folders.parse_auto_channel_folder_name(
            "EAL280FT - Grades 4/6/8 - Reading - All Users",
        ),
        {folder_path: ["EAL280FT", "Grades 4/6/8", "Reading"], channel_label: "All Users"},
    );
    // Segments are trimmed, as on the server.
    assert.deepEqual(channel_folders.parse_auto_channel_folder_name(" A -  B - C - D "), {
        folder_path: ["A", "B", "C"],
        channel_label: "D",
    });
    // Anything but exactly four non-empty segments does not set a folder.
    assert.equal(channel_folders.parse_auto_channel_folder_name("general"), undefined);
    assert.equal(channel_folders.parse_auto_channel_folder_name("A - B - C"), undefined);
    assert.equal(channel_folders.parse_auto_channel_folder_name("A - B - C - D - E"), undefined);
    assert.equal(channel_folders.parse_auto_channel_folder_name("A -  - C - D"), undefined);
});
