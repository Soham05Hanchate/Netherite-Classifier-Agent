from pydantic import BaseModel, Field
from typing import Literal

class TransactionInput(BaseModel):
    transaction_id: str

    step: int
    type: Literal[
        "CASH_IN",
        "CASH_OUT",
        "DEBIT",
        "PAYMENT",
        "TRANSFER"
    ]

    amount: float = Field(ge=0)

    oldbalanceOrg: float
    newbalanceOrig: float
    oldbalanceDest: float
    newbalanceDest: float

    isFlaggedFraud: int = Field(default=0, ge=0, le=1)
