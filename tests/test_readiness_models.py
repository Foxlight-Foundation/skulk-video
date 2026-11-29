"""Readiness model lookup adds no placement authority."""

import pytest

from foxlight_video_studio.contracts import ReadinessRequest


def test_readiness_query_is_additive_and_still_strict() -> None:
    """Old empty calls remain valid while new queries reject unknown actions."""
    assert ReadinessRequest.model_validate({}).model is None
    assert ReadinessRequest.model_validate({"model": "chosen"}).model == "chosen"
    with pytest.raises(ValueError):
        ReadinessRequest.model_validate({"model": ""})
    with pytest.raises(ValueError):
        ReadinessRequest.model_validate({"model": "chosen", "place": True})
