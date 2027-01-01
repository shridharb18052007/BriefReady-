from django.db.models import Case, IntegerField, Max, When
from django.shortcuts import get_object_or_404
from django.utils import timezone
from pydantic import ValidationError
from rest_framework import status
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from ai.services import calculate_completeness_score
from changes.services import ChangeApprovalError, apply_approved_change_to_content
from core.brief_versions import create_brief_version
from core.models import (
    ApprovalStatus,
    Brief,
    Change,
    EditedBy,
    Point,
    PointCategory,
    PointLabel,
    ProjectStatus,
    Question,
    QuestionPriority,
    QuestionStatus,
)
from core.permissions import get_owned_project_or_404

from .schemas import BriefContent
from .services import generate_brief_content, is_resolved_answer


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
            try:
                import uuid
                uuid.UUID(str(point_id))
            except (ValueError, TypeError):
                return Response({"detail": "Invalid point_id format."}, status=status.HTTP_400_BAD_REQUEST)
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
        if question.status == QuestionStatus.ANSWERED or (question.answer or "").strip():
            if is_resolved_answer(question.answer):
                if question.point is not None and question.point.label != PointLabel.CONFIRMED:
                    question.point.label = PointLabel.CONFIRMED
                    question.point.save(update_fields=["label", "updated_at"])
            else:
                if question.point is not None and question.point.label == PointLabel.CONFIRMED:
                    question.point.label = PointLabel.UNCLEAR
                    question.point.save(update_fields=["label", "updated_at"])
            project.completeness_score = calculate_completeness_score(
                Point.objects.filter(project=project), project.project_type
            )
            project.save(update_fields=["completeness_score", "updated_at"])
        return Response(_serialize_question(question), status=status.HTTP_200_OK)


def _serialize_brief(brief: Brief) -> dict:
    return {
        "id": str(brief.id),
        "project_id": str(brief.project_id),
        "version": brief.version,
        "is_agreed": brief.is_agreed,
        "agreed_at": brief.agreed_at.isoformat() if brief.agreed_at else None,
        "content": brief.content,
    }


class BriefListCreateView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request, project_id):
        project = get_owned_project_or_404(request.user, project_id)
        briefs = Brief.objects.filter(project=project).order_by("-version")
        return Response([_serialize_brief(b) for b in briefs], status=status.HTTP_200_OK)

    def post(self, request, project_id):
        project = get_owned_project_or_404(request.user, project_id)
        points = list(Point.objects.filter(project=project).order_by("created_at"))
        if not points:
            return Response(
                {"detail": "Cannot generate a brief without any saved points."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        answered_questions = list(
            Question.objects.filter(project=project, status=QuestionStatus.ANSWERED).order_by("created_at")
        )

        brief_content = generate_brief_content(project, points, answered_questions)
        content_dict = brief_content.model_dump()

        approved_changes = list(
            Change.objects.filter(
                project=project,
                approval_status=ApprovalStatus.APPROVED,
            ).order_by("created_at")
        )
        for ch in approved_changes:
            try:
                content_dict = apply_approved_change_to_content(content_dict, ch)
            except ChangeApprovalError:
                pass

        brief = create_brief_version(
            request.user,
            project,
            content_dict,
            mark_agreed=False,
        )
        return Response(_serialize_brief(brief), status=status.HTTP_201_CREATED)


class BriefDetailView(APIView):
    permission_classes = [IsAuthenticated]

    def patch(self, request, project_id, brief_id):
        project = get_owned_project_or_404(request.user, project_id)
        brief = get_object_or_404(Brief, id=brief_id, project=project)

        if brief.is_agreed:
            return Response(
                {"detail": "Agreed briefs are locked and cannot be edited."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        data = request.data if isinstance(request.data, dict) else {}
        content_patch = data.get("content")
        if not isinstance(content_patch, dict):
            return Response(
                {"detail": "content must be a JSON object."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        merged = {**(brief.content or {}), **content_patch}
        try:
            validated = BriefContent.model_validate(merged)
        except ValidationError as exc:
            return Response(
                {"detail": f"Invalid brief content: {exc.errors()[0]['msg']}"},
                status=status.HTTP_400_BAD_REQUEST,
            )

        brief.content = validated.model_dump()
        brief.save(update_fields=["content", "updated_at"])
        return Response(_serialize_brief(brief), status=status.HTTP_200_OK)


class QuestionGenerateView(APIView):
    """Generate ranked client questions from Unclear and Missing points."""

    permission_classes = [IsAuthenticated]

    def post(self, request, project_id):
        project = get_owned_project_or_404(request.user, project_id)
        points = Point.objects.filter(
            project=project,
            label__in=[PointLabel.UNCLEAR, PointLabel.MISSING],
        ).order_by("created_at")

        existing_point_ids = set(
            Question.objects.filter(project=project, point__isnull=False).values_list("point_id", flat=True)
        )
        existing_checklist_keys = {
            (k or "").strip().lower()
            for k in Question.objects.filter(project=project, point__isnull=False)
            .values_list("point__checklist_key", flat=True)
            if (k or "").strip()
        }
        existing_texts = {
            " ".join(t.lower().split())
            for t in Question.objects.filter(project=project).values_list("text", flat=True)
        }

        created = []
        for pt in points:
            if pt.id in existing_point_ids:
                continue
            ck_low = (pt.checklist_key or "").strip().lower()
            if ck_low and ck_low in existing_checklist_keys:
                continue
            cat_lower = (pt.category or "").lower()
            key_lower = (pt.checklist_key or "").lower()
            if any(k in cat_lower or k in key_lower for k in ("price", "budget", "cost", "deadline", "timeline", "date")):
                priority = QuestionPriority.PRICE_DEADLINE
                q_cat = "price" if any(k in cat_lower or k in key_lower for k in ("price", "budget", "cost")) else "deadline"
            elif any(k in cat_lower or k in key_lower for k in ("style", "design", "tone", "brand", "color")):
                priority = QuestionPriority.STYLE
                q_cat = "style"
            else:
                priority = QuestionPriority.SCOPE
                q_cat = "scope"

            prefix = "Could you clarify" if pt.label == PointLabel.UNCLEAR else "Could you share details on"
            q_text = f"{prefix}: {pt.text.rstrip('.')}?"
            if " ".join(q_text.lower().split()) in existing_texts:
                continue

            q = Question.objects.create(
                owner=request.user,
                project=project,
                point=pt,
                text=q_text,
                priority=priority,
                category=q_cat,
                status=QuestionStatus.OPEN,
            )
            created.append(q)
            existing_texts.add(" ".join(q_text.lower().split()))
            if ck_low:
                existing_checklist_keys.add(ck_low)

        all_questions = Question.objects.filter(project=project).order_by("created_at")
        return Response([_serialize_question(q) for q in all_questions], status=status.HTTP_200_OK)


class BriefAgreeView(APIView):
    permission_classes = [IsAuthenticated]

    def post(self, request, project_id, brief_id):
        project = get_owned_project_or_404(request.user, project_id)
        brief = get_object_or_404(Brief, id=brief_id, project=project)

        if not brief.is_agreed:
            brief.is_agreed = True
            brief.agreed_at = timezone.now()
            brief.save(update_fields=["is_agreed", "agreed_at", "updated_at"])

        if project.status != ProjectStatus.AGREED:
            project.status = ProjectStatus.AGREED
            project.save(update_fields=["status", "updated_at"])

        return Response(_serialize_brief(brief), status=status.HTTP_200_OK)
