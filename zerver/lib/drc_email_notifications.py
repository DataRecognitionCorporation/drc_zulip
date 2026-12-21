from django.conf import settings
from django.utils.translation import gettext as _

from zerver.lib.exceptions import JsonableError
from zerver.models import UserProfile

# DRC: the user settings that send email about messages. Account and security
# emails (password reset, new login, invitations) are not affected. Keep in
# sync with zerver/migrations/0805_turn_off_member_guest_email_notifications.py.
EMAIL_NOTIFICATION_SETTINGS = [
    "enable_digest_emails",
    "enable_followed_topic_email_notifications",
    "enable_offline_email_notifications",
    "enable_stream_email_notifications",
]


def email_notifications_disabled(user_profile: UserProfile) -> bool:
    """Whether the user is a human member or guest, who must have email
    notifications turned off."""
    return (
        settings.DISABLE_EMAIL_NOTIFICATIONS_FOR_MEMBERS_AND_GUESTS
        and not user_profile.is_bot
        and not user_profile.is_realm_admin
        and not user_profile.is_moderator
    )


def check_can_enable_email_notifications(user_profile: UserProfile) -> None:
    if email_notifications_disabled(user_profile):
        raise JsonableError(_("Insufficient permission"))
