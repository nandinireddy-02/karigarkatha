from typing import Optional

from fastapi import APIRouter, Depends, HTTPException, Request, status
from pydantic import BaseModel
from sqlalchemy.orm import Session

from app.api.deps import get_current_admin
from app.core.config import settings
from app.core.security import create_access_token, hash_password, verify_password
from app.core.security_guard import owner_vault_auth, require_owner_auth
from app.database.session import get_db
from app.models.admin_user import AdminUser
from app.schemas.auth import AdminUserOut, ChangePasswordRequest, LoginRequest, TokenResponse

router = APIRouter(prefix="/auth", tags=["Authentication"])


class VaultLoginOrAdminRequest(BaseModel):
    pin: Optional[str] = None
    email: Optional[str] = None
    password: Optional[str] = None


class ChangePinRequest(BaseModel):
    old_pin: str
    new_pin: str


@router.get("/status")
def auth_status() -> dict:
    """Return Owner Vault PIN authentication status."""
    return owner_vault_auth.status_info()


@router.post("/login")
def login(payload: VaultLoginOrAdminRequest, request: Request) -> dict:
    """Authenticate Owner via PIN (returns 12h HS256 JWT) or legacy Admin email/password."""
    if payload.pin is not None:
        client_ip = request.client.host if request.client else "local"
        if not owner_vault_auth.verify_pin(payload.pin, client_ip=client_ip):
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail="Invalid Owner Vault PIN.",
            )
        return owner_vault_auth.issue_jwt()

    if not payload.email or not payload.password:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="Provide Owner PIN or email/password.",
        )

    db = next(get_db())
    try:
        admin_req = LoginRequest(email=payload.email, password=payload.password)
        admin = (
            db.query(AdminUser)
            .filter(AdminUser.email == admin_req.email.lower().strip())
            .first()
        )
        if not admin or not verify_password(admin_req.password, admin.hashed_password):
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail="Invalid email or password.",
            )
        if not admin.is_active:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Administrator account is disabled.",
            )
        token = create_access_token(
            subject=str(admin.id),
            extra_claims={"email": admin.email, "role": "admin"},
        )
        return TokenResponse(
            access_token=token,
            expires_in_minutes=settings.ACCESS_TOKEN_EXPIRE_MINUTES,
            user=AdminUserOut.model_validate(admin),
        ).model_dump()
    finally:
        db.close()


@router.post("/change-pin")
def change_owner_pin(
    payload: ChangePinRequest,
    _: dict = Depends(require_owner_auth),
) -> dict:
    """Update the salted PBKDF2 Owner Vault PIN."""
    owner_vault_auth.change_pin(payload.old_pin, payload.new_pin)
    return {"ok": True, "message": "Owner Vault PIN updated."}


@router.get("/me", response_model=AdminUserOut)
def get_me(current_admin: AdminUser = Depends(get_current_admin)) -> AdminUserOut:
    return AdminUserOut.model_validate(current_admin)


@router.post("/change-password", status_code=status.HTTP_200_OK)
def change_password(
    payload: ChangePasswordRequest,
    current_admin: AdminUser = Depends(get_current_admin),
    db: Session = Depends(get_db),
) -> dict:
    if not verify_password(payload.current_password, current_admin.hashed_password):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Current password is incorrect.",
        )
    current_admin.hashed_password = hash_password(payload.new_password)
    db.commit()
    return {"message": "Password updated successfully."}
