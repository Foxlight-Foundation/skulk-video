"""The qualification harness: the plan's cells, the fixed prompts, and the runner."""

import hashlib
import json
import shutil
from dataclasses import replace
from pathlib import Path
from typing import Any

import httpx
import pytest

from foxlight_video_studio.skulk_api import JobEngine, SkulkApi
from tools import qualify
from tools.qualify import (
    A0,
    ANCHOR_COLUMNS,
    BLOCKS,
    FL2VA_CARD,
    REF2VA_CARD,
    Cell,
    Runner,
    anchors_verdict,
    block3,
    engine_mismatches,
    find_cell,
    full_canvas,
    prompt_text,
    read_rows,
)

# --- The plan's cells ---------------------------------------------------------


def test_every_block_has_the_plans_cell_count_and_ids_never_collide() -> None:
    counts = {name: len(cells()) for name, cells in BLOCKS.items()}
    assert counts == {
        "0": 10,
        "1": 27,
        "2": 30,
        "3": 24,
        "4": 24,
        "5": 36,
        "6": 12,
        "7": 8,
    }
    ids = [cell.cell_id for cells in BLOCKS.values() for cell in cells()]
    assert len(ids) == len(set(ids))


def test_the_anchor_is_a0_v1_exactly() -> None:
    """Changing the anchor invalidates every comparison across sessions."""
    assert (A0.model, A0.mode, A0.prompt, A0.size, A0.seconds) == (
        FL2VA_CARD,
        "t2va",
        "P1",
        "1344x768",
        5,
    )
    assert (A0.adapter, A0.steps, A0.sampler, A0.scheduler) == (
        "turbo_fl2v_8step",
        8,
        "res_multistep",
        "simple",
    )
    assert (A0.video_shift, A0.audio_shift, A0.seed) == (12.0, 3.0, 42)
    assert qualify.PLAN_VERSION == "A0-v1"


def test_the_matrices_run_at_draft_and_confirm_at_full() -> None:
    drafts = [cell for name in "1234" for cell in BLOCKS[name]()]
    assert {cell.size for cell in drafts} == {"864x480"}
    confirmed = full_canvas(find_cell("b1-beta-P1"))
    assert (confirmed.cell_id, confirmed.size, confirmed.scheduler) == (
        "b1-beta-P1-full",
        "1344x768",
        "beta",
    )
    # Block 3 runs on Block 1's winner.
    assert {cell.scheduler for cell in block3("beta")} == {"beta"}
    with pytest.raises(KeyError):
        find_cell("b9-nothing")


def test_block_two_leaves_the_shifts_to_the_adapter() -> None:
    """The 4-step turbo was trained at its own shift; the record says what ran."""
    cells = BLOCKS["2"]()
    assert all(cell.video_shift is None and cell.audio_shift is None for cell in cells)
    body = cells[0].body("prompt")
    assert "video_shift" not in body and "audio_shift" not in body
    assert body["lora"] == cells[0].adapter


def test_block_seven_names_exactly_the_references_it_attaches() -> None:
    cells = BLOCKS["7"]()
    assert {cell.model for cell in cells} == {REF2VA_CARD}
    for cell in cells:
        if cell.prompt.startswith("P3r"):
            expected = (
                "P3r-face-clip" if cell.references == ("face", "clip") else "P3r-face"
            )
            assert cell.prompt == expected
    assert {cell.reference_fidelity for cell in cells} == {"match", "max"}


def test_a_two_evaluation_sampler_costs_double_per_step() -> None:
    euler = next(cell for cell in block3() if cell.sampler == "euler")
    heun = next(cell for cell in block3() if cell.sampler == "heun")
    staging = qualify.STAGING_SECONDS
    assert heun.estimated_seconds() - staging == pytest.approx(
        2 * (euler.estimated_seconds() - staging), abs=1
    )


# --- The fixed prompts --------------------------------------------------------


def test_every_prompt_matches_its_recorded_digest() -> None:
    """An edited prompt is a new plan version, never a silent change."""
    for name in ("P1", "P2", "P3", "P3r-face", "P3r-face-clip"):
        text = prompt_text(name)
        assert "overall_soundscape" in text and "non_diegetic_music" in text


def test_the_prompts_carry_the_guides_structure() -> None:
    p2 = prompt_text("P2")
    # The hard cut at 2.5 s, inside the 5 s clip.
    assert "[Shot 2] At 00:02.500" in p2
    p3 = prompt_text("P3")
    assert p3.count("<d>[English]") == 2 and "(S1)" in p3
    reference = prompt_text("P3r-face-clip")
    assert reference.startswith("subject_definitions:")
    assert "<Picture 1>" in reference and "<Video 1>" in reference
    assert "<Video 1>" not in prompt_text("P3r-face")


def test_an_edited_prompt_is_refused(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    prompts = tmp_path / "prompts"
    shutil.copytree(qualify.PROMPTS, prompts)
    (prompts / "P1.txt").write_text(prompt_text("P1") + " An extra sentence.")
    monkeypatch.setattr(qualify, "PROMPTS", prompts)
    with pytest.raises(ValueError, match="new plan version"):
        prompt_text("P1")


# --- What ran -----------------------------------------------------------------


def _engine(cell: Cell, **over: Any) -> JobEngine:
    width, height = (int(part) for part in cell.size.split("x"))
    values: dict[str, Any] = {
        "sampler": cell.sampler,
        "scheduler": cell.scheduler,
        "steps": cell.steps,
        "seed": cell.seed,
        "adapter": cell.adapter,
        "video_shift": cell.video_shift if cell.video_shift is not None else 6.0,
        "audio_shift": cell.audio_shift if cell.audio_shift is not None else 3.0,
        "width": width,
        "height": height,
        "frame_count": 124,
        "reference_fidelity": cell.reference_fidelity,
    }
    values.update(over)
    return JobEngine.model_validate(values)


def test_a_record_that_matches_the_cell_is_trusted() -> None:
    cell = BLOCKS["2"]()[0]
    # The shifts were left to the adapter, so whatever ran is not a mismatch.
    assert engine_mismatches(cell, _engine(cell, video_shift=6.0)) == []


def test_a_clip_of_another_length_is_not_the_cell() -> None:
    """Every block holds the length fixed; the anchor is 5 s, 124 frames."""
    assert A0.frames() == 124
    cell = BLOCKS["1"]()[0]
    assert engine_mismatches(cell, _engine(cell, frame_count=107)) == [
        "frame_count 107 != 124"
    ]


def test_a_substituted_seed_is_named() -> None:
    cell = BLOCKS["3"]()[0]
    assert engine_mismatches(cell, _engine(cell, seed=7)) == ["seed 7 != 42"]


def test_a_factor_the_host_did_not_apply_is_named() -> None:
    cell = BLOCKS["3"]()[1]
    mismatches = engine_mismatches(cell, _engine(cell, sampler="res_multistep"))
    assert mismatches == [f"sampler res_multistep != {cell.sampler}"]
    assert engine_mismatches(cell, None) == ["the host recorded no engine settings"]


def test_anchor_agreement_is_checked_mechanically() -> None:
    rows = [
        {"session": "s1", "position": "start", "output_sha256": "a"},
        {"session": "s1", "position": "end", "output_sha256": "a"},
        {"session": "s2", "position": "start", "output_sha256": "a"},
        {"session": "s2", "position": "end", "output_sha256": "a"},
        {"session": "s3", "position": "start", "output_sha256": "b"},
        {"session": "s3", "position": "end", "output_sha256": "b"},
        {"session": "s4", "position": "start", "output_sha256": "a"},
        {"session": "s4", "position": "end", "output_sha256": "c"},
        {"session": "s5", "position": "start", "output_sha256": "a"},
    ]
    verdict = anchors_verdict(rows)
    assert verdict[0] == "s1: anchors agree; the reference session"
    assert "byte-identical with the reference" in verdict[1]
    assert "DIFFER from the reference session" in verdict[2]
    assert "DIFFER within the session" in verdict[3]
    assert verdict[4] == "s5: open (anchors so far: start)"


# --- The runner ---------------------------------------------------------------


class FleetFake:
    """A `/v1/videos` that records what it was asked, and a re-placeable fleet."""

    def __init__(
        self,
        placed: tuple[str, ...] = (FL2VA_CARD,),
        ignore: str | None = None,
        cached: bool = False,
    ) -> None:
        self.cached = cached
        self.placed = {f"inst-{index}": model for index, model in enumerate(placed)}
        self.next_instance = len(placed)
        self.ignore = ignore
        self.created: list[dict[str, Any]] = []
        self.jobs: dict[str, dict[str, Any]] = {}
        self.deleted: list[str] = []
        self.placements: list[str] = []
        self.clip_for: dict[str, bytes] = {}
        self.multipart: list[bytes] = []

    def state(self) -> dict[str, Any]:
        return {
            "nodeIdentities": {"n-gpu": {"friendlyName": "render-host"}},
            "nodeResources": {"n-gpu": {"backends": ["comfy-cuda"]}},
            "instances": {
                instance_id: {
                    "ComfyInstance": {
                        "instanceId": instance_id,
                        "shardAssignments": {
                            "modelId": model,
                            "nodeToRunner": {"n-gpu": f"runner-{instance_id}"},
                            "runnerToShard": {},
                        },
                    }
                }
                for instance_id, model in self.placed.items()
            },
            "runners": {
                f"runner-{instance_id}": {"RunnerReady": {}}
                for instance_id in self.placed
            },
        }

    def handler(self, request: httpx.Request) -> httpx.Response:
        path = request.url.path
        if path == "/state":
            return httpx.Response(200, json=self.state())
        if path.startswith("/instance/") and request.method == "DELETE":
            instance_id = path.split("/")[2]
            self.deleted.append(instance_id)
            self.placed.pop(instance_id, None)
            return httpx.Response(200, json={"message": "deleting"})
        if path == "/place_instance" and request.method == "POST":
            model = json.loads(request.content)["model_id"]
            self.placements.append(model)
            instance_id = f"inst-{self.next_instance}"
            self.next_instance += 1
            self.placed[instance_id] = model
            return httpx.Response(
                200, json={"command_id": instance_id, "instance_id": instance_id}
            )
        if path == "/v1/videos" and request.method == "POST":
            multipart = not request.headers.get("content-type", "").startswith(
                "application/json"
            )
            if multipart:
                self.multipart.append(request.content)
            body: dict[str, Any] = (
                {"multipart": True} if multipart else json.loads(request.content)
            )
            self.created.append(body)
            job_id = f"job-{len(self.created)}"
            ran = dict(body)
            if self.ignore is not None:
                ran.pop(self.ignore, None)
            width, height = (
                int(part) for part in str(ran.get("size", "864x480")).split("x")
            )
            clip = hashlib.sha256(json.dumps(ran, sort_keys=True).encode()).digest()
            self.clip_for[job_id] = clip
            self.jobs[job_id] = {
                "id": job_id,
                "object": "video",
                "status": "completed",
                "progress": 100,
                "output": {
                    "sha256": hashlib.sha256(clip).hexdigest(),
                    "size_bytes": len(clip),
                    "width": width,
                    "height": height,
                    "frame_count": 124,
                    "fps": 24,
                    "seconds": 5.17,
                    "has_thumbnail": True,
                },
                "stats": {
                    "steps": ran.get("steps", 8),
                    "seconds_per_step": 0 if self.cached else 16.5,
                    "total_generation_time": 312.0,
                    "peak_memory_bytes": 61_000_000_000,
                    "engine": {
                        "sampler": ran.get("sampler", "res_multistep"),
                        "scheduler": ran.get("scheduler", "simple"),
                        "steps": ran.get("steps", 8),
                        "seed": ran.get("seed", 42),
                        "adapter": ran.get("lora"),
                        "video_shift": ran.get("video_shift", 6.0),
                        "audio_shift": ran.get("audio_shift", 3.0),
                        "width": width,
                        "height": height,
                        "frame_count": 124,
                        "reference_fidelity": ran.get("reference_fidelity"),
                        "styles": [],
                        "codec": "h264",
                    },
                },
            }
            return httpx.Response(200, json={**self.jobs[job_id], "status": "queued"})
        if path.endswith("/content"):
            job_id = path.split("/")[3]
            variant = request.url.params.get("variant", "video")
            return httpx.Response(
                200,
                content=self.clip_for[job_id]
                if variant == "video"
                else b"\xff\xd8\xff",
            )
        if path.startswith("/v1/videos/"):
            return httpx.Response(200, json=self.jobs[path.split("/")[3]])
        return httpx.Response(404, json={"error": path})


async def _nosleep(_: float) -> None:
    return None


def _runner(
    fake: FleetFake, clips: Path, allow_swap: bool = False
) -> tuple[Runner, list[str]]:
    transport = httpx.MockTransport(fake.handler)
    api = SkulkApi(
        "http://skulk.test",
        httpx.AsyncClient(base_url="http://skulk.test", transport=transport),
    )
    control = httpx.AsyncClient(base_url="http://skulk.test", transport=transport)
    said: list[str] = []
    runner = Runner(
        api, control, clips, {}, sleep=_nosleep, say=said.append, allow_swap=allow_swap
    )
    return runner, said


async def test_a_session_is_anchored_recorded_and_resumable(tmp_path: Path) -> None:
    fake = FleetFake()
    runner, said = _runner(fake, tmp_path / "clips")
    results, anchors = tmp_path / "results.csv", tmp_path / "anchors.csv"
    cells = BLOCKS["2"]()[:2]
    await runner.session("s1", cells, results, anchors)
    # A0, the two cells, A0: four renders in that order.
    assert [body["steps"] for body in fake.created] == [
        8,
        cells[0].steps,
        cells[1].steps,
        8,
    ]
    assert fake.created[0]["prompt"] == prompt_text("P1")
    rows = read_rows(results)
    assert [row["cell_id"] for row in rows] == [cell.cell_id for cell in cells]
    first = rows[0]
    assert first["engine_match"] == "yes"
    # What the adapter chose is recorded, with the derived ratio.
    assert (
        first["ran_video_shift"],
        first["ran_audio_shift"],
        first["shift_ratio"],
    ) == ("6", "3", "2")
    assert first["peak_memory_bytes"] == "61000000000"
    clip = tmp_path / "clips" / first["clip"]
    assert hashlib.sha256(clip.read_bytes()).hexdigest() == first["output_sha256"]
    assert (tmp_path / "clips" / first["thumbnail"]).exists()
    marks = read_rows(anchors)
    assert [row["position"] for row in marks] == ["start", "end"]
    assert set(marks[0]) == set(ANCHOR_COLUMNS)
    assert marks[0]["output_sha256"] == marks[1]["output_sha256"]
    assert said[-1] == "s1: anchors agree; the reference session"
    # A closed session is never extended.
    with pytest.raises(ValueError, match="is closed"):
        await runner.session("s1", cells, results, anchors)


async def test_an_interrupted_session_resumes_without_repeating_a_cell(
    tmp_path: Path,
) -> None:
    fake = FleetFake()
    runner, said = _runner(fake, tmp_path / "clips")
    results, anchors = tmp_path / "results.csv", tmp_path / "anchors.csv"
    cells = BLOCKS["4"]()[:3]
    original = runner.render
    calls = 0

    async def failing(session: str, cell: Cell) -> Any:
        nonlocal calls
        calls += 1
        if calls == 3:
            raise RuntimeError("the fleet went away")
        return await original(session, cell)

    runner.render = failing  # type: ignore[method-assign]
    with pytest.raises(RuntimeError, match="went away"):
        await runner.session("s2", cells, results, anchors)
    assert [row["cell_id"] for row in read_rows(results)] == [cells[0].cell_id]
    runner.render = original  # type: ignore[method-assign]
    await runner.session("s2", cells, results, anchors)
    assert [row["cell_id"] for row in read_rows(results)] == [
        cell.cell_id for cell in cells
    ]
    # The opening anchor was not rendered again.
    assert [row["position"] for row in read_rows(anchors)] == ["start", "end"]
    assert f"{cells[0].cell_id}: recorded already, skipped" in said


async def test_a_factor_the_host_ignored_is_marked_not_trusted(tmp_path: Path) -> None:
    fake = FleetFake(ignore="scheduler")
    runner, _ = _runner(fake, tmp_path / "clips")
    results, anchors = tmp_path / "results.csv", tmp_path / "anchors.csv"
    cell = next(cell for cell in BLOCKS["1"]() if cell.scheduler == "beta")
    await runner.session("s3", [cell], results, anchors)
    assert read_rows(results)[0]["engine_match"] == "no: scheduler simple != beta"


async def test_a_cold_cell_places_its_card_again_first(tmp_path: Path) -> None:
    fake = FleetFake()
    runner, said = _runner(fake, tmp_path / "clips")
    cold = next(cell for cell in BLOCKS["0"]() if cell.cold)
    await runner.render("s4", cold)
    assert fake.deleted == ["inst-0"] and fake.placements == [FL2VA_CARD]
    assert f"{FL2VA_CARD}: placed again and ready" in said
    warm = BLOCKS["0"]()[0]
    await runner.render("s4", warm)
    assert fake.placements == [FL2VA_CARD]


async def test_a_card_that_is_not_placed_stops_the_session_unless_a_swap_is_allowed(
    tmp_path: Path,
) -> None:
    fake = FleetFake()
    cell = BLOCKS["7"]()[0]
    runner, _ = _runner(fake, tmp_path / "clips")
    with pytest.raises(RuntimeError, match="pass --swap"):
        await runner.render("s5", cell)
    assert fake.created == [] and fake.deleted == []
    # With the swap allowed the keyframe card goes and the reference card comes.
    face = tmp_path / "face.png"
    face.write_bytes(b"\x89PNG\r\n\x1a\n")
    swapping, said = _runner(fake, tmp_path / "clips", allow_swap=True)
    swapping.media["face"] = face
    await swapping.render("s5", cell)
    assert fake.deleted == ["inst-0"] and fake.placements == [REF2VA_CARD]
    assert fake.created == [{"multipart": True}]
    assert any("swapping it in" in line for line in said)


async def test_a_cell_needing_a_reference_it_was_not_given_is_refused(
    tmp_path: Path,
) -> None:
    fake = FleetFake(placed=(REF2VA_CARD,))
    runner, _ = _runner(fake, tmp_path / "clips")
    with pytest.raises(ValueError, match="needs the face media"):
        await runner.render("s6", BLOCKS["7"]()[0])
    assert fake.created == []


# --- The schedules that ran -----------------------------------------------------


def _ran(scheduler: str, steps: str, video: str, audio: str) -> dict[str, str]:
    return {
        "ran_scheduler": scheduler,
        "ran_steps": steps,
        "ran_video_shift": video,
        "ran_audio_shift": audio,
    }


def test_the_schedules_are_the_ones_that_ran_each_once() -> None:
    rows = [
        _ran("beta", "4", "6", "3"),
        _ran("beta", "4", "6", "3"),
        _ran("simple", "8", "12", "3"),
        # A host that recorded nothing contributes nothing.
        _ran("", "", "", ""),
    ]
    assert qualify.schedules(rows) == [("beta", 4, 6.0, 3.0), ("simple", 8, 12.0, 3.0)]


def test_the_sigma_table_gains_each_schedule_once(tmp_path: Path) -> None:
    results, table = tmp_path / "results.csv", tmp_path / "sigmas.csv"
    columns = ("ran_scheduler", "ran_steps", "ran_video_shift", "ran_audio_shift")
    for row in (_ran("beta", "4", "6", "3"), _ran("simple", "8", "12", "3")):
        qualify.append_row(results, columns, row)
    asked: list[tuple[str, int]] = []

    def calculate(
        scheduler: str, steps: int, video: float, audio: float | None
    ) -> list[float]:
        asked.append((scheduler, steps))
        # beta de-duplicates at four steps: one stop short.
        count = steps if scheduler == "beta" else steps + 1
        return [1.0 - index / count for index in range(count)]

    added = qualify.fill_sigmas(results, table, calculate)
    assert [(row["scheduler"], row["count"], row["expected"]) for row in added] == [
        ("beta", "4", "5"),
        ("simple", "9", "9"),
    ]
    assert qualify.fill_sigmas(results, table, calculate) == []
    assert asked == [("beta", 4), ("simple", 8)]
    assert read_rows(table)[1]["sigmas"].split()[0] == "1.000000"


def test_the_sigmas_come_from_comfyuis_own_calculation(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    """The flow sampler is built from the shifts and asked as BasicScheduler asks."""
    package = tmp_path / "comfy"
    package.mkdir()
    (package / "__init__.py").write_text("")
    (package / "model_sampling.py").write_text(
        "class CONST:\n"
        "    pass\n"
        "class ModelSamplingAV:\n"
        "    def __init__(self, model_config=None):\n"
        "        self.model_config = model_config\n"
        "    def set_parameters(self, shift=1.0, audio_shift=None):\n"
        "        self.shift, self.audio_shift = shift, audio_shift\n"
    )
    (package / "samplers.py").write_text(
        "class Tensor(list):\n"
        "    def cpu(self):\n"
        "        return self\n"
        "calls = []\n"
        "def calculate_sigmas(model_sampling, scheduler_name, steps):\n"
        "    shifts = (model_sampling.shift, model_sampling.audio_shift)\n"
        "    calls.append((*shifts, scheduler_name, steps))\n"
        "    return Tensor([9.0] + [1.0 - i / steps for i in range(steps + 1)])\n"
    )
    monkeypatch.setattr("sys.path", list(__import__("sys").path))
    for name in ("comfy", "comfy.model_sampling", "comfy.samplers"):
        monkeypatch.delitem(__import__("sys").modules, name, raising=False)
    calculate = qualify.comfy_sigmas(tmp_path)
    sigmas = calculate("simple", 4, 6.0, 3.0)
    # The last steps + 1 values, as BasicScheduler keeps them.
    assert sigmas == [1.0, 0.75, 0.5, 0.25, 0.0]
    samplers = __import__("sys").modules["comfy.samplers"]
    assert samplers.calls == [(6.0, 3.0, "simple", 4)]


# --- Blocks 5 and 6: the ControlNet ----------------------------------------------


def test_block_five_sweeps_strength_window_and_source() -> None:
    cells = BLOCKS["5"]()
    assert {cell.control for cell in cells} == {"canny", "depth", "pose", "shapes"}
    assert {cell.control_strength for cell in cells} == {0.4, 0.7, 1.0}
    assert {(cell.control_start, cell.control_end) for cell in cells} == {
        (0.0, 1.0),
        (0.0, 0.5),
        (0.2, 0.8),
    }
    cell = cells[0]
    assert cell.parts() == [("control", "canny")]
    assert cell.control_inputs() == ("control",)
    body = cell.body("prompt")
    assert (body["control_strength"], body["control_start"], body["control_end"]) == (
        0.4,
        0.0,
        1.0,
    )


def test_block_six_masks_with_and_without_the_clip_behind() -> None:
    cells = BLOCKS["6"]()
    kept = next(cell for cell in cells if cell.source)
    assert kept.parts() == [("mask", kept.mask), ("source_video", "source")]
    assert kept.control_inputs() == ("mask", "source")
    empty = next(cell for cell in cells if not cell.source)
    assert empty.parts() == [("mask", empty.mask)]
    assert {cell.control_strength for cell in cells} == {1.0}


def test_a_controlnet_the_host_did_not_apply_is_named() -> None:
    cell = BLOCKS["5"]()[0]
    engine = _engine(
        cell,
        control_inputs=["control"],
        control_strength=0.4,
        control_start=0.0,
        control_end=1.0,
    )
    assert engine_mismatches(cell, engine) == []
    ignored = _engine(cell)
    assert engine_mismatches(cell, ignored)[0] == "control_inputs  != control"


async def test_a_block_six_cell_sends_its_mask_and_source(tmp_path: Path) -> None:
    fake = FleetFake()
    runner, _ = _runner(fake, tmp_path / "clips")
    for name in ("mask-small", "source"):
        path = tmp_path / f"{name}.mp4"
        path.write_bytes(b"\x00" + name.encode())
        runner.media[name] = path
    cell = next(
        cell for cell in BLOCKS["6"]() if cell.source and cell.mask == "mask-small"
    )
    await runner.render("s7", cell)
    sent = fake.multipart[-1]
    assert b'name="mask"' in sent and b'name="source_video"' in sent
    assert b'name="control_strength"' in sent


def _gradient(height: int, width: int, shift: float = 0.0) -> Any:
    import numpy as np

    y, x = np.mgrid[0:height, 0:width]
    return (np.sin((x + shift) / 3.0) + np.cos(y / 4.0) + 2.0) / 4.0


def test_the_canvas_fit_crops_the_centre_and_holds_the_last_frame() -> None:
    import numpy as np

    wide = np.zeros((10, 40))
    wide[:, 15:25] = 1.0
    fitted = qualify.fit_frames([wide, wide * 0.5], 3, 10, 10)
    assert len(fitted) == 3
    # The centre ten columns of the wide frame fill the square canvas.
    assert fitted[0].shape == (10, 10) and float(fitted[0].min()) == 1.0
    # A short input holds its last frame.
    assert float(fitted[2].max()) == 0.5


def test_ssim_outside_the_mask_ignores_what_was_regenerated() -> None:
    import numpy as np

    source = [_gradient(32, 48) for _ in range(3)]
    mask = np.zeros((32, 48))
    mask[8:24, 12:36] = 1.0
    changed = [frame.copy() for frame in source]
    for frame in changed:
        frame[8:24, 12:36] = 0.0
    score, unmasked = qualify.masked_ssim(changed, source, [mask])
    assert unmasked == pytest.approx(1 - (16 * 24) / (32 * 48))
    # Only pixels near the mask's edge see the change through the window.
    assert score > 0.9
    drifted = [_gradient(32, 48, shift=2.0) for _ in range(3)]
    drift, _ = qualify.masked_ssim(drifted, source, [mask])
    assert drift < score
    same, _ = qualify.masked_ssim(source, source, [mask])
    assert same == pytest.approx(1.0)


def test_the_ssim_table_measures_only_renders_that_kept_a_source(
    tmp_path: Path,
) -> None:
    import numpy as np

    results, table = tmp_path / "results.csv", tmp_path / "ssim.csv"
    columns = ("session", "block", "cell_id", "mask", "clip")
    rows = [
        # Another session rendered from its own media; it waits for its own run.
        {
            "session": "earlier",
            "block": "6",
            "cell_id": "kept",
            "mask": "mask-small+source",
            "clip": "earlier/kept.mp4",
        },
        {
            "session": "s",
            "block": "6",
            "cell_id": "kept",
            "mask": "mask-small+source",
            "clip": "s/kept.mp4",
        },
        {
            "session": "s",
            "block": "6",
            "cell_id": "empty",
            "mask": "mask-small",
            "clip": "s/empty.mp4",
        },
        {
            "session": "s",
            "block": "5",
            "cell_id": "other",
            "mask": "",
            "clip": "s/other.mp4",
        },
    ]
    for row in rows:
        qualify.append_row(results, columns, row)
    frame = _gradient(16, 16)
    whole = np.zeros((16, 16))
    read_paths: list[str] = []

    def read(path: Path) -> list[Any]:
        read_paths.append(path.name)
        return [whole] if path.name == "mask.png" else [frame]

    media: dict[qualify.MediaName, Path] = {
        "source": tmp_path / "source.mp4",
        "mask-small": tmp_path / "mask.png",
    }
    added = qualify.fill_ssim(results, table, tmp_path, "s", media, read)
    assert [(row["session"], row["cell_id"]) for row in added] == [("s", "kept")]
    assert added[0]["ssim_outside_mask"] == "1.0000"
    assert "kept.mp4" in read_paths and all(
        "earlier" not in name for name in read_paths
    )
    assert qualify.fill_ssim(results, table, tmp_path, "s", media, read) == []
    with pytest.raises(ValueError, match="needs --source"):
        qualify.fill_ssim(results, tmp_path / "other.csv", tmp_path, "s", {}, read)


# --- The command line -------------------------------------------------------------


def test_every_command_parses_as_the_readme_writes_it() -> None:
    """Each command documented in the qualification README parses as written."""
    parser = qualify.build_parser()
    common = ["--api", "http://api:52415", "--session", "s1", "--clips", "/tmp/clips"]
    run = parser.parse_args(
        [
            "run",
            *common,
            "--block",
            "5",
            "--block",
            "6",
            "--canny",
            "c.mp4",
            "--mask-small",
            "m.png",
            "--source",
            "a0.mp4",
            "--swap",
        ]
    )
    assert (
        run.command,
        run.block,
        run.canny,
        run.mask_small,
        run.source,
        run.swap,
    ) == (
        "run",
        ["5", "6"],
        "c.mp4",
        "m.png",
        "a0.mp4",
        True,
    )
    confirm = parser.parse_args(["confirm", *common, "--cell", "b1-beta-P1"])
    assert (confirm.command, confirm.cell) == ("confirm", ["b1-beta-P1"])
    with pytest.raises(SystemExit):
        parser.parse_args(["run", *common, "--cell", "b1-beta-P1"])
    ssim = parser.parse_args(
        [
            "ssim",
            "--clips",
            "/tmp/clips",
            "--session",
            "s1",
            "--source",
            "a0.mp4",
            "--mask-moving",
            "m.mp4",
        ]
    )
    assert (ssim.session, ssim.source, ssim.mask_moving) == ("s1", "a0.mp4", "m.mp4")
    assert parser.parse_args(["plan", "--block", "7"]).block == ["7"]
    assert parser.parse_args(["sigmas", "--comfy", "/c"]).comfy == "/c"
    assert parser.parse_args(["anchors"]).command == "anchors"


# --- ComfyUI's cache ----------------------------------------------------------------


def test_warm_renders_draw_their_own_seeds_so_they_sample() -> None:
    """A0 repeated exactly comes back from ComfyUI's cache; a new seed samples."""
    cells = BLOCKS["0"]()
    warm = [cell for cell in cells if not cell.cold]
    cold = [cell for cell in cells if cell.cold]
    assert [cell.seed for cell in warm] == [43, 44, 45, 46, 47]
    assert {cell.seed for cell in cold} == {42}


async def test_both_anchors_are_rendered_cold(tmp_path: Path) -> None:
    """An anchor in a process that already rendered A0 would be a cache hit."""
    fake = FleetFake()
    runner, _ = _runner(fake, tmp_path / "clips")
    await runner.session(
        "s8", BLOCKS["1"]()[:1], tmp_path / "results.csv", tmp_path / "anchors.csv"
    )
    # One re-place before each anchor; the cell between them stays warm.
    assert fake.placements == [FL2VA_CARD, FL2VA_CARD]


async def test_a_render_served_from_the_cache_is_not_a_measurement(
    tmp_path: Path,
) -> None:
    fake = FleetFake(cached=True)
    runner, said = _runner(fake, tmp_path / "clips")
    results, anchors = tmp_path / "results.csv", tmp_path / "anchors.csv"
    await runner.session("s9", BLOCKS["1"]()[:1], results, anchors)
    assert read_rows(results)[0]["engine_match"].startswith(
        "no: served from the engine's cache, not rendered"
    )
    assert (
        said[-1]
        == "s9: an anchor was served from the engine's cache; not a measurement"
    )


def test_a_cached_anchor_voids_the_session_verdict() -> None:
    rows = [
        {
            "session": "a",
            "position": "start",
            "output_sha256": "x",
            "seconds_per_step": "66.7",
        },
        {
            "session": "a",
            "position": "end",
            "output_sha256": "x",
            "seconds_per_step": "0",
        },
        {
            "session": "b",
            "position": "start",
            "output_sha256": "x",
            "seconds_per_step": "62.9",
        },
        {
            "session": "b",
            "position": "end",
            "output_sha256": "x",
            "seconds_per_step": "62.8",
        },
    ]
    assert anchors_verdict(rows) == [
        "a: an anchor was served from the engine's cache; not a measurement",
        "b: anchors agree; the reference session",
    ]


async def test_a_cold_anchor_swaps_the_reference_card_out_when_allowed(
    tmp_path: Path,
) -> None:
    """After Block 7 the reference card is placed; the anchor needs the other."""
    fake = FleetFake(placed=(REF2VA_CARD,))
    swapping, _ = _runner(fake, tmp_path / "clips", allow_swap=True)
    await swapping.render("s10", replace(A0, cell_id="a0-end", cold=True))
    assert fake.deleted == ["inst-0"] and fake.placements == [FL2VA_CARD]
    # Without --swap the operator's placement is left alone.
    kept = FleetFake(placed=(REF2VA_CARD, FL2VA_CARD))
    plain, _ = _runner(kept, tmp_path / "clips-plain")
    await plain.render("s11", replace(A0, cell_id="a0-end", cold=True))
    assert kept.deleted == ["inst-1"]
