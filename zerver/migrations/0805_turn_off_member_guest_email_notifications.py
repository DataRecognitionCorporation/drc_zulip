from django.conf import settings
from django.db import migrations
from django.db.backends.base.schema import BaseDatabaseSchemaEditor
from django.db.migrations.state import StateApps

# DRC: kept in sync with zerver/lib/drc_email_notifications.py.
EMAIL_NOTIFICATION_SETTINGS = [
    "enable_digest_emails",
    "enable_followed_topic_email_notifications",
    "enable_offline_email_notifications",
    "enable_stream_email_notifications",
]
ROLE_MEMBER = 400


def turn_off_member_guest_email_notifications(
    apps: StateApps, schema_editor: BaseDatabaseSchemaEditor
) -> None:
    """Turn off email notifications for existing human members and guests.

    Writes no audit logs or client events; clients pick up the new values
    when they next load.
    """
    if not settings.DISABLE_EMAIL_NOTIFICATIONS_FOR_MEMBERS_AND_GUESTS:
        return

    UserProfile = apps.get_model("zerver", "UserProfile")
    Subscription = apps.get_model("zerver", "Subscription")

    users = UserProfile.objects.filter(is_bot=False, role__gte=ROLE_MEMBER)
    updated_users = users.update(**dict.fromkeys(EMAIL_NOTIFICATION_SETTINGS, False))
    updated_subscriptions = Subscription.objects.filter(
        user_profile__in=users, email_notifications=True
    ).update(email_notifications=False)

    if updated_users or updated_subscriptions:
        print(
            f"Turned off email notifications for {updated_users} member(s) and guest(s) "
            f"and {updated_subscriptions} channel subscription(s)."
        )


class Migration(migrations.Migration):
    dependencies = [
        ("zerver", "0804_backfill_auto_channel_folders"),
    ]

    operations = [
        migrations.RunPython(
            turn_off_member_guest_email_notifications,
            reverse_code=migrations.RunPython.noop,
            elidable=True,
        ),
    ]
