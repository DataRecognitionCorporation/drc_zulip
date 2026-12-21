from typing import TYPE_CHECKING

import orjson
from django.test import override_settings

from zerver.actions.create_user import do_create_user
from zerver.actions.users import do_change_user_role
from zerver.lib.drc_email_notifications import EMAIL_NOTIFICATION_SETTINGS
from zerver.lib.test_classes import ZulipTestCase
from zerver.lib.test_helpers import get_subscription
from zerver.models import RealmUserDefault, UserProfile
from zerver.models.streams import get_stream

if TYPE_CHECKING:
    from django.test.client import _MonkeyPatchedWSGIResponse as TestHttpResponse


@override_settings(DISABLE_EMAIL_NOTIFICATIONS_FOR_MEMBERS_AND_GUESTS=True)
class DisableEmailNotificationsTest(ZulipTestCase):
    def turn_off_email_settings(self, user: UserProfile) -> None:
        for setting_name in EMAIL_NOTIFICATION_SETTINGS:
            setattr(user, setting_name, False)
        user.save(update_fields=EMAIL_NOTIFICATION_SETTINGS)

    def set_channel_email_notifications(self, user: UserProfile, value: bool) -> "TestHttpResponse":
        stream_id = get_stream("Denmark", user.realm).id
        subscription_data = [
            {"stream_id": stream_id, "property": "email_notifications", "value": value}
        ]
        return self.api_post(
            user,
            "/api/v1/users/me/subscriptions/properties",
            {"subscription_data": orjson.dumps(subscription_data).decode()},
        )

    def test_members_and_guests_cannot_turn_on_email_settings(self) -> None:
        for user in [self.example_user("hamlet"), self.example_user("polonius")]:
            self.turn_off_email_settings(user)
            for setting_name in EMAIL_NOTIFICATION_SETTINGS:
                result = self.api_patch(user, "/api/v1/settings", {setting_name: "true"})
                self.assert_json_error(result, "Insufficient permission")

                result = self.api_patch(user, "/api/v1/settings", {setting_name: "false"})
                self.assert_json_success(result)

            user.refresh_from_db()
            for setting_name in EMAIL_NOTIFICATION_SETTINGS:
                self.assertFalse(getattr(user, setting_name))

    def test_admins_and_moderators_can_turn_on_email_settings(self) -> None:
        for user in [
            self.example_user("desdemona"),
            self.example_user("iago"),
            self.example_user("shiva"),
        ]:
            self.turn_off_email_settings(user)
            for setting_name in EMAIL_NOTIFICATION_SETTINGS:
                result = self.api_patch(user, "/api/v1/settings", {setting_name: "true"})
                self.assert_json_success(result)

            user.refresh_from_db()
            for setting_name in EMAIL_NOTIFICATION_SETTINGS:
                self.assertTrue(getattr(user, setting_name))

    def test_admin_bulk_change_skips_members_and_guests(self) -> None:
        iago = self.example_user("iago")
        shiva = self.example_user("shiva")
        hamlet = self.example_user("hamlet")
        polonius = self.example_user("polonius")
        for user in [shiva, hamlet, polonius]:
            self.turn_off_email_settings(user)

        target_users = {
            "user_ids": [shiva.id, hamlet.id, polonius.id],
            "group_ids": [],
            "skip_if_already_edited": False,
        }
        result = self.api_patch(
            iago,
            "/api/v1/settings",
            {
                "target_users": orjson.dumps(target_users).decode(),
                "enable_offline_email_notifications": "true",
            },
        )
        self.assert_json_success(result)

        for user in [shiva, hamlet, polonius]:
            user.refresh_from_db()
        self.assertTrue(shiva.enable_offline_email_notifications)
        self.assertFalse(hamlet.enable_offline_email_notifications)
        self.assertFalse(polonius.enable_offline_email_notifications)

    def test_channel_email_notifications(self) -> None:
        for user in [self.example_user("hamlet"), self.example_user("polonius")]:
            self.subscribe(user, "Denmark")
            result = self.set_channel_email_notifications(user, True)
            self.assert_json_error(result, "Insufficient permission")
            result = self.set_channel_email_notifications(user, False)
            self.assert_json_success(result)

        iago = self.example_user("iago")
        self.subscribe(iago, "Denmark")
        result = self.set_channel_email_notifications(iago, True)
        self.assert_json_success(result)

    def test_new_members_and_guests_start_with_email_settings_off(self) -> None:
        realm = self.example_user("iago").realm
        realm_user_default = RealmUserDefault.objects.get(realm=realm)
        for setting_name in EMAIL_NOTIFICATION_SETTINGS:
            setattr(realm_user_default, setting_name, True)
        realm_user_default.save()

        for email, role in [
            ("new-member@zulip.com", UserProfile.ROLE_MEMBER),
            ("new-guest@zulip.com", UserProfile.ROLE_GUEST),
            ("new-admin@zulip.com", UserProfile.ROLE_REALM_ADMINISTRATOR),
        ]:
            user = do_create_user(email, "password", realm, "New user", role=role, acting_user=None)
            user.refresh_from_db()
            email_on = role == UserProfile.ROLE_REALM_ADMINISTRATOR
            for setting_name in EMAIL_NOTIFICATION_SETTINGS:
                self.assertEqual(getattr(user, setting_name), email_on)

    def test_demotion_turns_off_email_notifications(self) -> None:
        iago = self.example_user("iago")
        for setting_name in EMAIL_NOTIFICATION_SETTINGS:
            setattr(iago, setting_name, True)
        iago.save(update_fields=EMAIL_NOTIFICATION_SETTINGS)
        self.subscribe(iago, "Denmark")
        self.assert_json_success(self.set_channel_email_notifications(iago, True))

        do_change_user_role(iago, UserProfile.ROLE_MEMBER, acting_user=None, notify=False)

        iago.refresh_from_db()
        for setting_name in EMAIL_NOTIFICATION_SETTINGS:
            self.assertFalse(getattr(iago, setting_name))
        subscription = get_subscription("Denmark", iago)
        self.assertFalse(subscription.email_notifications)

    @override_settings(DISABLE_EMAIL_NOTIFICATIONS_FOR_MEMBERS_AND_GUESTS=False)
    def test_setting_off_allows_members(self) -> None:
        hamlet = self.example_user("hamlet")
        self.turn_off_email_settings(hamlet)
        result = self.api_patch(hamlet, "/api/v1/settings", {"enable_digest_emails": "true"})
        self.assert_json_success(result)
