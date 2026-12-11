from __future__ import annotations

from typing import Any, Dict, List, Literal, Optional
from pydantic import BaseModel, Field

SupportedTaskType = Literal[
    "karigar_deadline_reminder",
    "customer_work_update",
    "sync_deadline_notify_both",
    "karigar_reply_parse",
    "wastage_check_notify",
    "settlement_draft_notify",
    "work_record_guard",
    "translate_digit_safe",
]

SupportedEventType = Literal[
    "gold_issued",
    "piece_returned",
    "job_closed",
    "order_status_changed",
    "reply_received",
    "daily_check",
    "month_end",
]

SUPPORTED_TASKS: List[str] = [
    "karigar_deadline_reminder",
    "customer_work_update",
    "sync_deadline_notify_both",
    "karigar_reply_parse",
    "wastage_check_notify",
    "settlement_draft_notify",
    "work_record_guard",
    "translate_digit_safe",
]

SUPPORTED_EVENTS: List[str] = [
    "gold_issued",
    "piece_returned",
    "job_closed",
    "order_status_changed",
    "reply_received",
    "daily_check",
    "month_end",
]


class OpsRunRequest(BaseModel):
    task_type: SupportedTaskType
    payload: Dict[str, Any] = Field(default_factory=dict)


class OpsEventRequest(BaseModel):
    event_type: SupportedEventType
    payload: Dict[str, Any] = Field(default_factory=dict)


class WorkRecordUpsertRequest(BaseModel):
    karigar_name: str
    jobs_done: int = 0
    on_time_pct: float = 100.0
    avg_wastage_pct: float = 0.0
    flags: int = 0
    notes: str = ""


class WorkRecordConsentRequest(BaseModel):
    consent_granted: bool = True
    verification_token: Optional[str] = None
    masked_phone: Optional[str] = None


class SchedulerJobItem(BaseModel):
    order_no: str
    karigar_id: str
    karigar_name: str
    karigar_phone: Optional[str] = None
    karigar_language: str = "English"
    customer_name: Optional[str] = None
    customer_phone: Optional[str] = None
    item_name: str = "Jewellery piece"
    gold_grams: float = 0.0
    due_date: str  # YYYY-MM-DD
    wedding_date: Optional[str] = None  # YYYY-MM-DD
    status: str = "inProgress"


class SchedulerJobsSyncRequest(BaseModel):
    jobs: List[SchedulerJobItem] = Field(default_factory=list)


class SchedulerRunNowRequest(BaseModel):
    send_real_sms: bool = False
    lead_days: Optional[int] = None
    reference_date: Optional[str] = None  # YYYY-MM-DD override for testing


class WhatsAppTestTemplateRequest(BaseModel):
    phone: str
    template_name: str = "hello_world"
    language_code: str = "en_US"


class AutopilotAnalyzeNotifyRequest(BaseModel):
    order_id: str
    item: str = "Jewellery piece"
    weight_grams: float = 0.0
    due_date: str = ""
    wedding_date: Optional[str] = None
    karigar_name: str = "Karigar"
    karigar_phone: Optional[str] = None
    karigar_language: str = "English"
    customer_name: str = "Valued Customer"
    customer_phone: Optional[str] = None
    shop_name: str = "KarigarKhata Jewellers"
    stage: Literal["pre_deadline", "on_deadline"] = "pre_deadline"
    channel: Literal["whatsapp", "sms", "both"] = "whatsapp"
    auto_send: bool = True
    call_transcript: Optional[str] = None


class AutopilotDeadlineFollowupRequest(BaseModel):
    order_id: str
    item: str = "Jewellery piece"
    weight_grams: float = 0.0
    due_date: str = ""
    wedding_date: Optional[str] = None
    karigar_name: str = "Karigar"
    karigar_phone: Optional[str] = None
    karigar_language: str = "English"
    customer_name: str = "Valued Customer"
    customer_phone: Optional[str] = None
    shop_name: str = "KarigarKhata Jewellers"
    channel: Literal["whatsapp", "sms", "both"] = "whatsapp"
    auto_send: bool = True
    extension: str = "1002"


class AutopilotWatchConfigRequest(BaseModel):
    order_id: str
    item: str = "Jewellery piece"
    weight_grams: float = 0.0
    due_date: str = ""
    wedding_date: Optional[str] = None
    karigar_name: str = "Karigar"
    karigar_phone: Optional[str] = None
    customer_name: str = "Valued Customer"
    customer_phone: Optional[str] = None
    channel: Literal["whatsapp", "sms", "both"] = "whatsapp"
    auto_send: bool = True
    stage: Literal["pre_deadline", "on_deadline"] = "pre_deadline"
