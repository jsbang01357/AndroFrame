from __future__ import annotations

from datetime import datetime, timezone

from app.schemas.project import ProjectEnvelope, ProjectPayload


def normalize_project(envelope: ProjectEnvelope) -> ProjectEnvelope:
    created_at = envelope.created_at or datetime.now(timezone.utc)
    updated_at = envelope.updated_at or created_at
    return ProjectEnvelope(
        app="AndroFrame",
        version=envelope.version or "2.0.0-alpha",
        created_at=created_at,
        updated_at=updated_at,
        project=ProjectPayload(**envelope.project.model_dump()),
    )
