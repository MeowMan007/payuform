from typing import Literal
from pydantic import BaseModel, ConfigDict, EmailStr, Field

class Input(BaseModel):
    model_config = ConfigDict(extra='forbid', str_strip_whitespace=True)

class Register(Input):
    name: str = Field(min_length=2, max_length=120)
    email: EmailStr
    password: str = Field(min_length=12, max_length=128)
    organization: str = Field(min_length=2, max_length=120)

class Login(Input):
    email: EmailStr
    password: str = Field(max_length=128)

class OrganizationInput(Input):
    name: str = Field(min_length=2, max_length=120)

class CustomerInput(Input):
    name: str = Field(min_length=2, max_length=120)
    email: EmailStr
    phone: str = Field(default='', max_length=30)

class ProductInput(Input):
    name: str = Field(min_length=2, max_length=120)
    amount: int = Field(strict=True, gt=0, le=100_000_000_000)

class PaymentInput(Input):
    customer_id: str
    amount: int = Field(strict=True, gt=0, le=100_000_000_000)
    description: str = Field(min_length=2, max_length=500)
    method: Literal['upi', 'card', 'bank_transfer', 'cash']

class Outcome(Input):
    outcome: Literal['captured', 'failed']
