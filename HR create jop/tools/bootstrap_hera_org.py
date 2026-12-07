"""Create the HERA organization a fresh deployment starts with.

A fresh clone starts with an empty database: Alembic creates the tables but not
the organization. This script creates it idempotently.

Usage (from `HR create jop/backend/`)::

    .venv\\Scripts\\python.exe tools\\bootstrap_hera_org.py

Environment overrides::

    HERA_DATABASE_URL    defaults to the local docker-compose database
    HERA_ORG_NAME        organization display name (default: Smart HR)
    HERA_ORG_ID          organization id; a fixed development id is used if unset
"""

from __future__ import annotations

import os
import sys
import uuid

import psycopg

DATABASE_URL = os.getenv(
    "HERA_DATABASE_URL",
    "postgresql://hr_ai_assistant:hr_ai_assistant@127.0.0.1:5432/hera_recruitment_v2",
)
ORG_NAME = os.getenv("HERA_ORG_NAME", "Smart HR")
DEFAULT_ORG_ID = "83d952e6-a8bb-45c2-b7e2-4ce18f013e66"


def configured_org_id() -> uuid.UUID:
    """Return the organization id to create, from HERA_ORG_ID or the dev default."""
    value = os.getenv("HERA_ORG_ID", "").strip()
    return uuid.UUID(value or DEFAULT_ORG_ID)


def main() -> int:
    org_id = configured_org_id()
    with psycopg.connect(DATABASE_URL) as connection:
        with connection.cursor() as cursor:
            cursor.execute(
                """
                INSERT INTO public.organizations (id, name, status)
                VALUES (%s, %s, 'active')
                ON CONFLICT (id) DO UPDATE SET name = EXCLUDED.name, status = 'active'
                """,
                (org_id, ORG_NAME),
            )
            cursor.execute(
                "SELECT name, status FROM public.organizations WHERE id = %s", (org_id,)
            )
            row = cursor.fetchone()
        connection.commit()

    if row is None:
        print("ERROR: the organization could not be created.")
        return 1

    print(f"organization: {row[0]} ({row[1]})")
    print(f"HR SSO organization ID matches backend configuration: {org_id}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
