import datetime
from decimal import Decimal
from urllib.parse import urlparse

from rest_framework import serializers

from core.models import Profile, RateType


class NullableDecimalField(serializers.DecimalField):
    """DecimalField that treats empty strings or None as null without min_value 500s."""

    def run_validation(self, data=serializers.empty):
        if data == "" or data is None:
            return None
        return super().run_validation(data)


class NullableIntegerField(serializers.IntegerField):
    """IntegerField that treats empty strings or None as null without min_value 500s."""

    def run_validation(self, data=serializers.empty):
        if data == "" or data is None:
            return None
        return super().run_validation(data)


class ProfileSerializer(serializers.ModelSerializer):
    """Serializer for GET/PUT /profiles/me/ matching API.md."""

    hourly_rate = NullableDecimalField(
        max_digits=12,
        decimal_places=2,
        required=False,
        allow_null=True,
        min_value=Decimal("0.00"),
        error_messages={"min_value": "Hourly rate cannot be negative."},
    )
    min_project_price = NullableDecimalField(
        max_digits=12,
        decimal_places=2,
        required=False,
        allow_null=True,
        min_value=Decimal("0.00"),
        error_messages={"min_value": "Minimum project price cannot be negative."},
    )
    weekly_available_hours = NullableIntegerField(
        required=False,
        allow_null=True,
        min_value=0,
        max_value=168,
        error_messages={
            "min_value": "Weekly available hours cannot be negative.",
            "max_value": "Weekly available hours cannot exceed 168.",
        },
    )
    rate_type = serializers.ChoiceField(
        choices=RateType.choices,
        required=False,
    )
    currency = serializers.CharField(
        max_length=10,
        required=False,
        allow_blank=False,
    )
    skills = serializers.JSONField(required=False)
    services = serializers.JSONField(required=False)
    booked_dates = serializers.JSONField(required=False)
    past_work = serializers.JSONField(required=False)
    tools = serializers.JSONField(required=False)
    reference_links = serializers.JSONField(required=False)

    class Meta:
        model = Profile
        fields = [
            "id",
            "skills",
            "services",
            "rate_type",
            "hourly_rate",
            "min_project_price",
            "currency",
            "weekly_available_hours",
            "booked_dates",
            "past_work",
            "tools",
            "reference_links",
        ]
        read_only_fields = ["id"]

    def _validate_string_list(self, value, field_label: str) -> list[str]:
        if not isinstance(value, list):
            raise serializers.ValidationError(f"{field_label} must be a list of strings.")
        cleaned: list[str] = []
        for item in value:
            if not isinstance(item, str):
                raise serializers.ValidationError(
                    f"Every item in {field_label} must be a string."
                )
            text = item.strip()
            if text:
                cleaned.append(text)
        return cleaned

    def validate_currency(self, value: str) -> str:
        cleaned = value.strip().upper()
        if not cleaned:
            raise serializers.ValidationError("Currency cannot be empty.")
        if len(cleaned) > 10:
            raise serializers.ValidationError("Currency must be 10 characters or fewer.")
        return cleaned

    def validate_skills(self, value) -> list[str]:
        return self._validate_string_list(value, "skills")

    def validate_services(self, value) -> list[str]:
        return self._validate_string_list(value, "services")

    def validate_past_work(self, value) -> list[str]:
        return self._validate_string_list(value, "past_work")

    def validate_tools(self, value) -> list[str]:
        return self._validate_string_list(value, "tools")

    def validate_booked_dates(self, value) -> list[dict]:
        if not isinstance(value, list):
            raise serializers.ValidationError("booked_dates must be a list of date ranges.")
        cleaned: list[dict] = []
        for index, entry in enumerate(value):
            if not isinstance(entry, dict):
                raise serializers.ValidationError(
                    f"booked_dates[{index}] must be an object with start, end, and optional note."
                )
            start = entry.get("start", "")
            end = entry.get("end", "")
            note = entry.get("note", "")
            if not isinstance(start, str) or not isinstance(end, str) or not isinstance(note, str):
                raise serializers.ValidationError(
                    f"booked_dates[{index}] fields must be strings."
                )
            start = start.strip()
            end = end.strip()
            note = note.strip()
            if not start or not end:
                raise serializers.ValidationError(
                    f"booked_dates[{index}] must include both start and end dates."
                )
            try:
                start_date = datetime.date.fromisoformat(start)
                end_date = datetime.date.fromisoformat(end)
            except ValueError as exc:
                raise serializers.ValidationError(
                    f"booked_dates[{index}] dates must use YYYY-MM-DD format."
                ) from exc
            if end_date < start_date:
                raise serializers.ValidationError(
                    f"booked_dates[{index}] end date cannot be earlier than start date."
                )
            cleaned.append({"start": start, "end": end, "note": note})
        return cleaned

    def validate_reference_links(self, value) -> dict[str, str]:
        if not isinstance(value, dict):
            raise serializers.ValidationError(
                "reference_links must be an object containing optional upwork/fiverr URLs."
            )
        allowed_keys = ("upwork", "fiverr")
        unknown_keys = [k for k in value.keys() if k not in allowed_keys]
        if unknown_keys:
            raise serializers.ValidationError(
                f"Unsupported reference link keys: {', '.join(unknown_keys)}."
            )

        cleaned: dict[str, str] = {"upwork": "", "fiverr": ""}
        for key in allowed_keys:
            raw_url = value.get(key, "")
            if raw_url is None:
                raw_url = ""
            if not isinstance(raw_url, str):
                raise serializers.ValidationError(f"{key} link must be a string.")
            url = raw_url.strip()
            if url:
                parsed = urlparse(url)
                if parsed.scheme not in ("http", "https") or not parsed.netloc:
                    raise serializers.ValidationError(
                        f"{key} link must start with http:// or https://."
                    )
            cleaned[key] = url
        return cleaned

    def to_representation(self, instance: Profile) -> dict:
        data = super().to_representation(instance)
        # Ensure reference_links always exposes both keys cleanly per API.md.
        links = data.get("reference_links") or {}
        if isinstance(links, dict):
            data["reference_links"] = {
                "upwork": str(links.get("upwork") or ""),
                "fiverr": str(links.get("fiverr") or ""),
            }
        else:
            data["reference_links"] = {"upwork": "", "fiverr": ""}
        return data
