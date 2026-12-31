from django.db.models import Case, IntegerField, When
from django.shortcuts import get_object_or_404
from rest_framework import status
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from ai.services import calculate_completeness_score
from core.models import (
    EditedBy,
    Point,
    PointCategory,
    PointLabel,
    Question,
    QuestionPriority,
    QuestionStatus,
)
from core.permissions import get_owned_project_or_404, stub_response


def _serialize_point(point: Point) -> dict:
    return {
        "id": str(point.id),
        "category": point.category,
        "label": point.label,
        "text": point.text,
        "quote": point.quote,
        "quote_verified": point.quote_verified,
        "flagged": point.flagged,
        "edited_by": point.edited_by,
        "checklist_key": point.checklist_key,
    }


def _serialize_question(question: Question) -> dict:
    return {
        "id": str(question.id),
        "point_id": str(question.point_id) if question.point_id else None,
        "text": question.text,
        "priority": question.priority,
        "category": question.category,
        "answer": question.answer,
        "status": question.status,
    }


class PointListView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request, project_id):
        project = get_owned_project_or_404(request.user, project_id)
        points = Point.objects.filter(project=project).order_by("created_at")
        return Response([_serialize_point(pt) for pt in points], status=status.HTTP_200_OK)


class PointDetailView(APIView):
    permission_classes = [IsAuthenticated]

    def patch(self, request, project_id, point_id):
        project = get_owned_project_or_404(request.user, project_id)
        point = get_object_or_404(Point, id=point_id, project=project)
        data = request.data if isinstance(request.data, dict) else {}

        if "label" in data:
            if data["label"] not in PointLabel.values:
                return Response({"detail": "Invalid label."}, status=status.HTTP_400_BAD_REQUEST)
            point.label = data["label"]

        if "category" in data:
            if data["category"] not in PointCategory.values:
                return Response({"detail": "Invalid category."}, status=status.HTTP_400_BAD_REQUEST)
            point.category = data["category"]

        if "text" in data:
            if not isinstance(data["text"], str) or not data["text"].strip():
                return Response({"detail": "text cannot be blank."}, status=status.HTTP_400_BAD_REQUEST)
            point.text = data["text"].strip()

        if "flagged" in data:
            if not isinstance(data["flagged"], bool):
                return Response({"detail": "flagged must be a boolean."}, status=status.HTTP_400_BAD_REQUEST)
            point.flagged = data["flagged"]

        point.edited_by = EditedBy.USER
        point.save()

        project.completeness_score = calculate_completeness_score(
            Point.objects.filter(project=project),
            project.project_type,
        )
        project.save(update_fields=["completeness_score", "updated_at"])

        return Response(_serialize_point(point), status=status.HTTP_200_OK)


class QuestionListCreateView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request, project_id):
        project = get_owned_project_or_404(request.user, project_id)
        priority_order = Case(
            When(priority=QuestionPriority.PRICE_DEADLINE, then=0),
            When(priority=QuestionPriority.SCOPE, then=1),
            When(priority=QuestionPriority.STYLE, then=2),
            default=3,
            output_field=IntegerField(),
        )
        questions = (
            Question.objects.filter(project=project)
            .annotate(_priority_rank=priority_order)
            .order_by("_priority_rank", "created_at")
        )
        return Response([_serialize_question(q) for q in questions], status=status.HTTP_200_OK)

    def post(self, request, project_id):
        project = get_owned_project_or_404(request.user, project_id)
        data = request.data if isinstance(request.data, dict) else {}

        text = data.get("text")
        if not isinstance(text, str) or not text.strip():
            return Response(
                {"detail": "text is required and cannot be blank."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        priority = data.get("priority", QuestionPriority.SCOPE)
        if priority not in QuestionPriority.values:
            return Response({"detail": "Invalid priority."}, status=status.HTTP_400_BAD_REQUEST)

        q_status = data.get("status", QuestionStatus.OPEN)
        if q_status not in QuestionStatus.values:
            return Response({"detail": "Invalid status."}, status=status.HTTP_400_BAD_REQUEST)

        category = data.get("category", "")
        if not isinstance(category, str):
            return Response({"detail": "category must be a string."}, status=status.HTTP_400_BAD_REQUEST)

        answer = data.get("answer", "")
        if not isinstance(answer, str):
            return Response({"detail": "answer must be a string."}, status=status.HTTP_400_BAD_REQUEST)

        point = None
        point_id = data.get("point_id")
        if point_id is not None:
            point = get_object_or_404(Point, id=point_id, project=project)

        question = Question.objects.create(
            owner=request.user,
            project=project,
            point=point,
            text=text.strip(),
            priority=priority,
            category=category,
            answer=answer,
            status=q_status,
        )
        return Response(_serialize_question(question), status=status.HTTP_201_CREATED)


class QuestionDetailView(APIView):
    permission_classes = [IsAuthenticated]

    def patch(self, request, project_id, question_id):
        project = get_owned_project_or_404(request.user, project_id)
        question = get_object_or_404(Question, id=question_id, project=project)
        data = request.data if isinstance(request.data, dict) else {}

        if "text" in data:
            if not isinstance(data["text"], str) or not data["text"].strip():
                return Response({"detail": "text cannot be blank."}, status=status.HTTP_400_BAD_REQUEST)
            question.text = data["text"].strip()

        if "priority" in data:
            if data["priority"] not in QuestionPriority.values:
                return Response({"detail": "Invalid priority."}, status=status.HTTP_400_BAD_REQUEST)
            question.priority = data["priority"]

        if "status" in data:
            if data["status"] not in QuestionStatus.values:
                return Response({"detail": "Invalid status."}, status=status.HTTP_400_BAD_REQUEST)
            question.status = data["status"]

        if "category" in data:
            if not isinstance(data["category"], str):
                return Response({"detail": "category must be a string."}, status=status.HTTP_400_BAD_REQUEST)
            question.category = data["category"]

        if "answer" in data:
            if not isinstance(data["answer"], str):
                return Response({"detail": "answer must be a string."}, status=status.HTTP_400_BAD_REQUEST)
            question.answer = data["answer"]

        question.save()
        return Response(_serialize_question(question), status=status.HTTP_200_OK)


class BriefListCreateView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request, project_id):
        get_owned_project_or_404(request.user, project_id)
        return stub_response("List briefs", "Om (backend/briefs)")

    def post(self, request, project_id):
        get_owned_project_or_404(request.user, project_id)
        return stub_response("Create brief draft", "Om (backend/briefs)")


class BriefDetailView(APIView):
    permission_classes = [IsAuthenticated]

    def patch(self, request, project_id, brief_id):
        get_owned_project_or_404(request.user, project_id)
        return stub_response("Edit brief draft", "Om (backend/briefs)")


class BriefAgreeView(APIView):
    permission_classes = [IsAuthenticated]

    def post(self, request, project_id, brief_id):
        get_owned_project_or_404(request.user, project_id)
        return stub_response("Mark brief as Agreed", "Om (backend/briefs)")
