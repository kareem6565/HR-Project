"""Add an explicit HR employee code mapping to users."""

from collections.abc import Sequence

import sqlalchemy as sa

from alembic import op

revision: str = "036_hr_employee_code"
down_revision: str | Sequence[str] | None = "035_merge_billing_pipeline"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.add_column("users", sa.Column("hr_employee_code", sa.String(length=64), nullable=True))
    op.create_check_constraint(
        "ck_users_hr_employee_code_upper",
        "users",
        "hr_employee_code IS NULL OR hr_employee_code = upper(hr_employee_code)",
    )
    op.create_index(
        "ix_users_org_hr_employee_code",
        "users",
        ["organization_id", "hr_employee_code"],
        unique=True,
        postgresql_where=sa.text("hr_employee_code IS NOT NULL"),
    )


def downgrade() -> None:
    op.drop_index("ix_users_org_hr_employee_code", table_name="users")
    op.drop_constraint("ck_users_hr_employee_code_upper", table_name="users", type_="check")
    op.drop_column("users", "hr_employee_code")
