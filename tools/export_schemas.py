"""Export application contracts and the SDK's operation envelopes together.

This is the bridge from Python authoring types to language-neutral client
contracts. Studio owns the render/refine/assets/takes models; the SDK owns
call/status/page/log/plan. The browser speaks both, so exporting only the
application payloads would leave its operation client untyped.

Run after a deliberate contract change, then regenerate ``web/src/api/schema``.
Generated schema files are committed and checked for drift; do not edit them
by hand. Model docstrings and field descriptions are schema metadata too.
"""

import json
from pathlib import Path

from skulk_capability_sdk.operations import (
    OperationCall,
    OperationLog,
    OperationPage,
    OperationPlan,
    OperationStatus,
)

from foxlight_video_studio.contracts import (
    AssetsCall,
    AssetsReport,
    ReadinessReport,
    ReadinessRequest,
    RefineRequest,
    RefineResult,
    RenderPlan,
    RenderRequest,
    RenderResult,
    StudioSettings,
    TakesCall,
    TakesReport,
    build_manifest,
)


def main() -> None:
    """Write published schemas and the unsigned public-author source manifest."""
    project = Path(__file__).resolve().parents[1]
    root = project / "schemas"
    # A generated placeholder lets the public CLI build without installing
    # Core or an owner. The builder replaces it with the measured archive hash;
    # signing and installation still require their independent admission.
    (project / "manifest.json").write_text(
        build_manifest(
            executable="bundle.pyz", executable_sha256="0" * 64
        ).model_dump_json(indent=2)
        + "\n"
    )
    for name, schema in (
        ("video-studio-settings-v1", StudioSettings.model_json_schema()),
        ("video-studio-render-request-v1", RenderRequest.model_json_schema()),
        ("video-studio-render-plan-v1", RenderPlan.model_json_schema()),
        ("video-studio-render-result-v1", RenderResult.model_json_schema()),
        ("video-studio-readiness-v1", ReadinessReport.model_json_schema()),
        ("video-studio-readiness-request-v1", ReadinessRequest.model_json_schema()),
        ("video-studio-refine-request-v1", RefineRequest.model_json_schema()),
        ("video-studio-refine-result-v1", RefineResult.model_json_schema()),
        ("video-studio-assets-call-v1", AssetsCall.model_json_schema()),
        ("video-studio-assets-report-v1", AssetsReport.model_json_schema()),
        ("video-studio-takes-call-v1", TakesCall.model_json_schema()),
        ("video-studio-takes-report-v1", TakesReport.model_json_schema()),
        # The operation envelope the render and refine routes speak, from the
        # SDK, so a client generated from this directory can type the whole
        # exchange and not only the payloads nested inside it.
        ("video-studio-operation-call-v1", OperationCall.model_json_schema()),
        ("video-studio-operation-status-v1", OperationStatus.model_json_schema()),
        ("video-studio-operation-page-v1", OperationPage.model_json_schema()),
        ("video-studio-operation-log-v1", OperationLog.model_json_schema()),
        ("video-studio-operation-plan-v1", OperationPlan.model_json_schema()),
    ):
        schema["$schema"] = "https://json-schema.org/draft/2020-12/schema"
        (root / f"{name}.json").write_text(
            json.dumps(schema, indent=2, sort_keys=True) + "\n"
        )


if __name__ == "__main__":
    main()
