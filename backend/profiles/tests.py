import json
import unittest
import uuid
from copy import deepcopy
from pathlib import Path

try:
    from django.test import TestCase
    from rest_framework.test import APIClient

    from core.models import AppUser, Profile

    DJANGO_AVAILABLE = True
except ImportError:  # pragma: no cover - allows standalone unittest of memory.py
    DJANGO_AVAILABLE = False

from profiles.memory import suggest_project

CASES_PATH = Path(__file__).with_name("memory_cases.json")
with CASES_PATH.open(encoding="utf-8") as _f:
    MEMORY_FIXTURE = json.load(_f)

SAMPLE_PROJECTS = MEMORY_FIXTURE["projects"]


class ProjectSuggestionMemoryTests(unittest.TestCase):
    """Pure-Python tests for backend/profiles/memory.py using shared parity cases."""

    def test_shared_parity_cases(self):
        for case in MEMORY_FIXTURE["cases"]:
            with self.subTest(case=case["name"]):
                result = suggest_project(case["message"], SAMPLE_PROJECTS)
                self.assertEqual(
                    result["suggested_project_id"],
                    case["expected_project_id"],
                    f"Case {case['name']} failed: {result}",
                )
                self.assertTrue(result["requires_confirmation"])

    def test_returns_none_for_no_projects(self):
        no_projects = suggest_project("Cake shop logo colours", [])
        self.assertIsNone(no_projects["suggested_project_id"])
        self.assertTrue(no_projects["requires_confirmation"])

    def test_does_not_mutate_input_projects(self):
        snapshot = deepcopy(SAMPLE_PROJECTS)
        suggest_project("Cake shop logo revision", SAMPLE_PROJECTS)
        self.assertEqual(SAMPLE_PROJECTS, snapshot)


if DJANGO_AVAILABLE:

    class ProfileApiTests(TestCase):
        """Django tests for GET and PUT /api/v1/profiles/me/."""

        def setUp(self):
            self.client = APIClient()
            self.user_a = AppUser.objects.create(
                supabase_user_id=uuid.uuid4(),
                email="priya@example.com",
                display_name="Priya Nair",
            )
            self.user_b = AppUser.objects.create(
                supabase_user_id=uuid.uuid4(),
                email="rahul@example.com",
                display_name="Rahul Verma",
            )

        def test_unauthenticated_requests_are_rejected(self):
            self.assertEqual(self.client.get("/api/v1/profiles/me/").status_code, 401)
            self.assertEqual(
                self.client.put("/api/v1/profiles/me/", {}, format="json").status_code,
                401,
            )

        def test_get_creates_and_returns_empty_profile_for_new_user(self):
            self.client.force_authenticate(user=self.user_a)
            res = self.client.get("/api/v1/profiles/me/")
            self.assertEqual(res.status_code, 200)
            body = res.json()
            self.assertIn("id", body)
            self.assertEqual(body["skills"], [])
            self.assertEqual(body["services"], [])
            self.assertEqual(body["rate_type"], "hourly")
            self.assertEqual(body["currency"], "INR")
            self.assertEqual(body["reference_links"], {"upwork": "", "fiverr": ""})
            self.assertEqual(Profile.objects.filter(user=self.user_a).count(), 1)

        def test_put_saves_and_get_reads_back_profile(self):
            self.client.force_authenticate(user=self.user_a)
            payload = {
                "skills": ["Logo design", "Brand identity"],
                "services": ["Graphic design"],
                "rate_type": "hourly",
                "hourly_rate": "1200.00",
                "min_project_price": "5000.00",
                "currency": "inr",
                "weekly_available_hours": 20,
                "booked_dates": [
                    {"start": "2027-01-10", "end": "2027-01-14", "note": "Bakery brochure"}
                ],
                "past_work": ["Artisan Coffee Rebrand"],
                "tools": ["Illustrator", "Figma"],
                "reference_links": {
                    "upwork": "https://www.upwork.com/freelancers/priya",
                    "fiverr": "",
                },
            }
            put_res = self.client.put("/api/v1/profiles/me/", payload, format="json")
            self.assertEqual(put_res.status_code, 200)

            get_res = self.client.get("/api/v1/profiles/me/")
            self.assertEqual(get_res.status_code, 200)
            body = get_res.json()
            self.assertEqual(body["skills"], ["Logo design", "Brand identity"])
            self.assertEqual(body["hourly_rate"], "1200.00")
            self.assertEqual(body["min_project_price"], "5000.00")
            self.assertEqual(body["currency"], "INR")
            self.assertEqual(body["weekly_available_hours"], 20)
            self.assertEqual(
                body["reference_links"]["upwork"],
                "https://www.upwork.com/freelancers/priya",
            )

        def test_users_cannot_read_or_overwrite_each_others_profiles(self):
            self.client.force_authenticate(user=self.user_a)
            res_a = self.client.put(
                "/api/v1/profiles/me/",
                {"skills": ["Logo design"], "hourly_rate": "1500.00"},
                format="json",
            )
            self.assertEqual(res_a.status_code, 200)
            profile_a_id = res_a.json()["id"]

            self.client.force_authenticate(user=self.user_b)
            res_b = self.client.put(
                "/api/v1/profiles/me/",
                {
                    "id": profile_a_id,
                    "user": str(self.user_a.id),
                    "skills": ["PCB design"],
                    "hourly_rate": "900.00",
                },
                format="json",
            )
            self.assertEqual(res_b.status_code, 200)
            self.assertNotEqual(res_b.json()["id"], profile_a_id)

            self.client.force_authenticate(user=self.user_a)
            check_a = self.client.get("/api/v1/profiles/me/").json()
            self.assertEqual(check_a["skills"], ["Logo design"])
            self.assertEqual(check_a["hourly_rate"], "1500.00")

        def test_put_empty_string_weekly_hours_and_rates_saves_null(self):
            self.client.force_authenticate(user=self.user_a)
            res = self.client.put(
                "/api/v1/profiles/me/",
                {
                    "weekly_available_hours": "",
                    "hourly_rate": "",
                    "min_project_price": "",
                },
                format="json",
            )
            self.assertEqual(res.status_code, 200)
            body = res.json()
            self.assertIsNone(body["weekly_available_hours"])
            self.assertIsNone(body["hourly_rate"])
            self.assertIsNone(body["min_project_price"])

        def test_rejects_negative_rates_and_hours(self):
            self.client.force_authenticate(user=self.user_a)
            for bad_payload, field in (
                ({"hourly_rate": "-100"}, "hourly_rate"),
                ({"min_project_price": "-500"}, "min_project_price"),
                ({"weekly_available_hours": -5}, "weekly_available_hours"),
                ({"weekly_available_hours": 200}, "weekly_available_hours"),
            ):
                res = self.client.put("/api/v1/profiles/me/", bad_payload, format="json")
                self.assertEqual(res.status_code, 400, f"Should reject {bad_payload}")
                self.assertIn(field, res.json())

        def test_rejects_invalid_booked_dates_and_reference_links(self):
            self.client.force_authenticate(user=self.user_a)
            bad_dates = self.client.put(
                "/api/v1/profiles/me/",
                {
                    "booked_dates": [
                        {"start": "2027-01-20", "end": "2027-01-10", "note": "Backwards"}
                    ]
                },
                format="json",
            )
            self.assertEqual(bad_dates.status_code, 400)

            bad_link = self.client.put(
                "/api/v1/profiles/me/",
                {"reference_links": {"upwork": "javascript:alert(1)", "fiverr": ""}},
                format="json",
            )
            self.assertEqual(bad_link.status_code, 400)

        def test_profile_parse_endpoint_remains_stub(self):
            self.client.force_authenticate(user=self.user_a)
            res = self.client.post(
                "/api/v1/profiles/parse/",
                {"text": "Designer ₹1200/hr"},
                format="json",
            )
            self.assertEqual(res.status_code, 501)


if __name__ == "__main__":
    unittest.main()
