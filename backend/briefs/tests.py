import uuid

from django.db import connection
from django.urls import reverse
from rest_framework import status
from rest_framework.test import APITestCase

from core.models import (
    AppUser,
    EditedBy,
    Point,
    PointCategory,
    PointLabel,
    Project,
    ProjectType,
    Question,
    QuestionPriority,
    QuestionStatus,
)


class PointsAndQuestionsAPITests(APITestCase):
    @classmethod
    def setUpClass(cls):
        super().setUpClass()
        assert connection.vendor == "sqlite", (
            f"Tests must run against local SQLite, not {connection.vendor}!"
        )

    def setUp(self):
        self.user = AppUser.objects.create(
            supabase_user_id=uuid.uuid4(),
            email="priya@example.com",
            display_name="Priya Nair",
        )
        self.other_user = AppUser.objects.create(
            supabase_user_id=uuid.uuid4(),
            email="other@example.com",
            display_name="Other User",
        )
        self.project = Project.objects.create(
            owner=self.user,
            name="Cake Shop Logo",
            client_name="Meera's Bakery",
            project_type=ProjectType.GRAPHIC_DESIGN,
            completeness_score=0,
        )
        self.other_project = Project.objects.create(
            owner=self.other_user,
            name="Secret Project",
            project_type=ProjectType.SOFTWARE,
        )
        self.client.force_authenticate(user=self.user)

    def test_unauthenticated_requests_return_401(self):
        self.client.force_authenticate(user=None)
        res = self.client.get(reverse("project-points", kwargs={"project_id": self.project.id}))
        self.assertEqual(res.status_code, status.HTTP_401_UNAUTHORIZED)

        res = self.client.get(reverse("project-questions", kwargs={"project_id": self.project.id}))
        self.assertEqual(res.status_code, status.HTTP_401_UNAUTHORIZED)

    def test_list_and_patch_point_marks_user_edit_and_updates_completeness_score(self):
        pt = Point.objects.create(
            owner=self.user,
            project=self.project,
            category=PointCategory.DELIVERABLE,
            label=PointLabel.UNCLEAR,
            text="Logo formats unclear",
            quote="logo",
            quote_verified=True,
            edited_by=EditedBy.AI,
            checklist_key="deliverable",
        )

        list_res = self.client.get(reverse("project-points", kwargs={"project_id": self.project.id}))
        self.assertEqual(list_res.status_code, status.HTTP_200_OK)
        self.assertEqual(len(list_res.data), 1)
        self.assertEqual(list_res.data[0]["id"], str(pt.id))

        patch_res = self.client.patch(
            reverse("point-detail", kwargs={"project_id": self.project.id, "point_id": pt.id}),
            {"label": "confirmed", "text": "Logo delivered in SVG and PNG"},
            format="json",
        )
        self.assertEqual(patch_res.status_code, status.HTTP_200_OK)
        self.assertEqual(patch_res.data["label"], PointLabel.CONFIRMED)
        self.assertEqual(patch_res.data["text"], "Logo delivered in SVG and PNG")
        self.assertEqual(patch_res.data["edited_by"], EditedBy.USER)

        self.project.refresh_from_db()
        # 1 of 8 graphic_design checklist keys confirmed -> round(1/8 * 100) = 12
        self.assertEqual(self.project.completeness_score, 12)

    def test_cross_project_point_returns_404(self):
        other_pt = Point.objects.create(
            owner=self.other_user,
            project=self.other_project,
            category=PointCategory.BUDGET,
            label=PointLabel.MISSING,
            text="Budget missing",
        )
        res = self.client.patch(
            reverse("point-detail", kwargs={"project_id": self.project.id, "point_id": other_pt.id}),
            {"label": "confirmed"},
            format="json",
        )
        self.assertEqual(res.status_code, status.HTTP_404_NOT_FOUND)

    def test_questions_ranked_and_crud(self):
        q_style = Question.objects.create(
            owner=self.user,
            project=self.project,
            text="What colours do you prefer?",
            priority=QuestionPriority.STYLE,
            category="colours",
        )
        q_price = Question.objects.create(
            owner=self.user,
            project=self.project,
            text="What is your budget?",
            priority=QuestionPriority.PRICE_DEADLINE,
            category="budget",
        )
        q_scope = Question.objects.create(
            owner=self.user,
            project=self.project,
            text="Which file formats do you need?",
            priority=QuestionPriority.SCOPE,
            category="formats",
        )

        list_res = self.client.get(reverse("project-questions", kwargs={"project_id": self.project.id}))
        self.assertEqual(list_res.status_code, status.HTTP_200_OK)
        self.assertEqual(
            [item["id"] for item in list_res.data],
            [str(q_price.id), str(q_scope.id), str(q_style.id)],
        )

        create_res = self.client.post(
            reverse("project-questions", kwargs={"project_id": self.project.id}),
            {
                "text": "How many revision rounds do you need?",
                "priority": "scope",
                "category": "revisions",
            },
            format="json",
        )
        self.assertEqual(create_res.status_code, status.HTTP_201_CREATED)
        self.assertEqual(create_res.data["status"], QuestionStatus.OPEN)

        patch_res = self.client.patch(
            reverse(
                "question-detail",
                kwargs={"project_id": self.project.id, "question_id": create_res.data["id"]},
            ),
            {"answer": "2 revision rounds.", "status": "answered"},
            format="json",
        )
        self.assertEqual(patch_res.status_code, status.HTTP_200_OK)
        self.assertEqual(patch_res.data["answer"], "2 revision rounds.")
        self.assertEqual(patch_res.data["status"], QuestionStatus.ANSWERED)

    def test_cross_project_question_returns_404(self):
        other_q = Question.objects.create(
            owner=self.other_user,
            project=self.other_project,
            text="Other project question",
            priority=QuestionPriority.SCOPE,
        )
        res = self.client.patch(
            reverse("question-detail", kwargs={"project_id": self.project.id, "question_id": other_q.id}),
            {"status": "answered"},
            format="json",
        )
        self.assertEqual(res.status_code, status.HTTP_404_NOT_FOUND)
