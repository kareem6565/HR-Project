"""Provider implementations.

``OpenRouterProvider`` is the only live adapter; ``FakeAIProvider`` supports
offline tests and the test suite. Provider selection is handled through
``get_provider``.
"""

from app.ai.providers.base import (
    AIProvider,
    StructuredGenerationRequest,
    TextGenerationRequest,
)
from app.ai.providers.errors import (
    ProviderBudgetExceededError,
    ProviderConfigurationError,
    ProviderContextLimitError,
    ProviderError,
    ProviderInsufficientCreditsError,
    ProviderInvalidRequestError,
    ProviderInvalidResponseError,
    ProviderRateLimitError,
    ProviderTimeoutError,
    ProviderTruncatedResponseError,
    ProviderUnavailableError,
    ProviderUsageCheckError,
    provider_error_for,
)
from app.ai.providers.factory import get_provider
from app.ai.providers.fake import FakeAIProvider
from app.ai.providers.openai_compatible import OpenAICompatibleProvider
from app.ai.providers.openrouter import OpenRouterProvider

__all__ = [
    "AIProvider",
    "FakeAIProvider",
    "OpenAICompatibleProvider",
    "OpenRouterProvider",
    "ProviderError",
    "ProviderBudgetExceededError",
    "ProviderConfigurationError",
    "ProviderContextLimitError",
    "ProviderInsufficientCreditsError",
    "ProviderInvalidRequestError",
    "ProviderInvalidResponseError",
    "ProviderRateLimitError",
    "ProviderTimeoutError",
    "ProviderTruncatedResponseError",
    "ProviderUnavailableError",
    "ProviderUsageCheckError",
    "StructuredGenerationRequest",
    "TextGenerationRequest",
    "get_provider",
    "provider_error_for",
]
