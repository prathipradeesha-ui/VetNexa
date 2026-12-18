"""HTTP inference service used by the VetNexa API.

It is an internal service: only the Node API calls it, never the browser. The API checks who
the user is and stores the result; this service only turns a photo into a cautious assessment.

    GET  /health   whether a model is loaded, its version and whether it is a demo model
    POST /assess   multipart form: `image` (JPEG, PNG or WebP) and optional `answers` (JSON
                   questionnaire answers, see symptoms.py); a raw image body also works
    POST /chat     body = { "message": "..." }, returns the pet-care assistant's reply

Run it with:

    python -m vetnexa_ai.service            # http://127.0.0.1:8000

Settings (environment variables):

    VETNEXA_AI_MODEL   photo model checkpoint (default: the open-wound model trained on real
                       photos, models/open-wound-check/open-wound-classifier.pt; the older
                       wound-type model trained on drawings, models/wound-classifier.pt, is only
                       used if no open-wound model exists)
    VETNEXA_SKIN_MODEL optional skin-condition model (default models/skin/skin-classifier.pt);
                       when present, /assess also returns an advisory `skinCheck`, but only
                       when the owner reports a skin sign and no open wound
    VETNEXA_SKIN_ANOMALY_MODEL optional healthy-skin anomaly check (default
                       models/skin-anomaly/skin-anomaly.pt); adds a "see a vet" note to the skin
                       check when the photo looks unlike healthy skin
    VETNEXA_OPEN_WOUND_MODEL optional open-wound check trained on real photos (default
                       models/open-wound-check/open-wound-classifier.pt); when present, /assess
                       also returns an advisory `woundCheck` for every photo that passed
                       the quality checks. It never changes the triage and never reassures
    VETNEXA_SUITABILITY_MODEL optional ImageNet ResNet-18 weights for the "is this an animal?"
                       check (default models/suitability/resnet18-imagenet.pth)
    VETNEXA_AI_TOKEN   shared secret; when set, requests must send it in X-Service-Token
    VETNEXA_AI_HOST    default 127.0.0.1
    VETNEXA_AI_PORT    default 8000

If no checkpoint exists the service still starts, reports `modelLoaded: false` and answers
/assess with 503, so the rest of the platform keeps working.
"""

from __future__ import annotations

import hmac
import json
import logging
import os
from pathlib import Path

from fastapi import FastAPI, Request
from fastapi.concurrency import run_in_threadpool
from fastapi.responses import JSONResponse

from .anomaly_check import SkinAnomalyChecker, load_anomaly_checker
from .assessment import Assessor
from .chat import Assistant
from .open_wound_check import OpenWoundChecker
from .quality import InvalidImageError, decode_image
from .skin_check import SkinChecker
from .suitability import load_suitability_checker
from .symptoms import Answers, InvalidAnswersError, parse_answers

logger = logging.getLogger("vetnexa_ai.service")

#: Larger uploads are refused before decoding (the API already limits photos to 5 MB).
MAX_IMAGE_BYTES = 10 * 1024 * 1024
MAX_MESSAGE_CHARS = 500
MODELS_DIR = Path(__file__).resolve().parent.parent / "models"
#: The live photo model: open wound or not, trained on real dog and cat photos.
REAL_PHOTO_MODEL = MODELS_DIR / "open-wound-check" / "open-wound-classifier.pt"
#: The older wound-type model trained on drawn images; a fallback for demonstrations only.
DEMO_MODEL = MODELS_DIR / "wound-classifier.pt"
DEFAULT_MODEL = REAL_PHOTO_MODEL if REAL_PHOTO_MODEL.is_file() else DEMO_MODEL
DEFAULT_SKIN_MODEL = (
    Path(__file__).resolve().parent.parent / "models" / "skin" / "skin-classifier.pt"
)
DEFAULT_OPEN_WOUND_MODEL = (
    Path(__file__).resolve().parent.parent
    / "models"
    / "open-wound-check"
    / "open-wound-classifier.pt"
)
#: ImageNet ResNet-18 weights for the "is this an animal?" check (copied in, never downloaded).
DEFAULT_SUITABILITY_MODEL = (
    Path(__file__).resolve().parent.parent / "models" / "suitability" / "resnet18-imagenet.pth"
)
#: Healthy-skin anomaly check (anomaly_check.py) and its ImageNet feature extractor.
ANOMALY_DIR = Path(__file__).resolve().parent.parent / "models" / "skin-anomaly"
DEFAULT_ANOMALY_MODEL = ANOMALY_DIR / "skin-anomaly.pt"
DEFAULT_ANOMALY_BACKBONE = ANOMALY_DIR / "efficientnet_b0-imagenet-features.pth"


#: Signs that point to a skin problem; the skin check only runs when one is reported.
SKIN_SIGNS = frozenset({"hair_loss", "itching", "scabs", "red_hot"})

#: Answers that mean the owner sees an open wound, not a skin problem.
WOUND_SIGNS = frozenset({"open_wound"})
WOUND_RED_FLAGS = frozenset({"heavy_bleeding", "deep_or_penetrating"})


def reports_a_wound(answers: Answers | None) -> bool:
    """Whether the owner's answers report an open wound (then no skin check is shown)."""
    if answers is None:
        return False
    signs = set(answers.signs or ())
    return bool(signs & WOUND_SIGNS or set(answers.red_flags) & WOUND_RED_FLAGS)


def reports_skin_signs(answers: Answers | None) -> bool:
    """Whether the owner reported at least one skin sign (itching, hair loss, scabs, red skin)."""
    return answers is not None and bool(set(answers.signs or ()) & SKIN_SIGNS)


NOT_HEALTHY_ADVICE = (
    "The photo did not show a clear skin condition, but the signs you described still need "
    "attention. A vet can examine the skin and find the cause."
)


def skin_check_allowed(result: dict, answers: Answers | None) -> bool:
    """The advisory skin check runs only when it can help and cannot mislead.

    * the photo passed the quality and suitability checks;
    * the owner reported a skin sign (without answers the check would also read wound photos
      and whole-animal photos, and often call them "healthy skin");
    * the owner did not report an open wound (the skin model knows no wounds).
    """
    return (
        bool(result["quality"]["ok"])
        and reports_skin_signs(answers)
        and not reports_a_wound(answers)
    )


def never_reassure(skin: dict) -> dict:
    """A "healthy skin" suggestion is never shown: the owner reported skin signs, so it would
    contradict them and could delay a visit to the vet."""
    if skin["status"] == "SUGGESTED" and skin["condition"] == "healthy":
        return {
            **skin,
            "status": "UNSURE",
            "condition": None,
            "label": None,
            "advice": NOT_HEALTHY_ADVICE,
        }
    return skin


def skin_summary(label: str) -> str:
    """Headline when no open wound was seen but the skin check names a condition."""
    return (
        f"The photo check could not confirm an open wound. The skin looks most like: "
        f"{label.lower()}."
    )[:200]


def error(status: int, code: str, message: str) -> JSONResponse:
    """Same error shape as the Node API: { "error": { "code", "message" } }."""
    return JSONResponse({"error": {"code": code, "message": message}}, status_code=status)


def load_assessor(path: Path) -> Assessor | None:
    if not path.is_file():
        logger.warning("No model at %s; /assess will answer 503 until one is trained.", path)
        return None
    assessor = Assessor.from_checkpoint(path)
    logger.info("Loaded %s%s", assessor.version, " (DEMO model)" if assessor.demo else "")
    return assessor


def load_skin_checker(path: Path) -> SkinChecker | None:
    if not path.is_file():
        logger.info("No skin-condition model at %s; the skin check is switched off.", path)
        return None
    checker = SkinChecker.from_checkpoint(path)
    logger.info("Loaded skin-condition model %s", checker.version)
    return checker


def load_open_wound_checker(path: Path) -> OpenWoundChecker | None:
    if not path.is_file():
        logger.info("No open-wound model at %s; the open-wound check is switched off.", path)
        return None
    checker = OpenWoundChecker.from_checkpoint(path)
    logger.info("Loaded open-wound model %s", checker.version)
    return checker


def create_app(
    assessor: Assessor | None,
    token: str | None = None,
    assistant: Assistant | None = None,
    skin: SkinChecker | None = None,
    anomaly: SkinAnomalyChecker | None = None,
    wound: OpenWoundChecker | None = None,
) -> FastAPI:
    """Builds the app. Model and assistant are passed in so tests can use small versions."""
    app = FastAPI(title="VetNexa AI service", docs_url=None, redoc_url=None, openapi_url=None)

    @app.middleware("http")
    async def require_token(request: Request, call_next):
        if token and request.url.path != "/health":
            sent = request.headers.get("x-service-token", "")
            if not hmac.compare_digest(sent.encode(), token.encode()):
                return error(401, "UNAUTHORIZED", "Missing or wrong service token")
        return await call_next(request)

    @app.get("/health")
    async def health():
        return {
            "status": "ok",
            "modelLoaded": assessor is not None,
            "modelVersion": assessor.version if assessor else None,
            "demoModel": assessor.demo if assessor else None,
            "chatArticles": len(assistant.articles) if assistant else 0,
            "skinModelVersion": skin.version if skin else None,
            "skinModelValidated": skin.validated if skin else None,
            "suitabilityCheck": bool(assessor and assessor.suitability),
            "skinAnomalyCheck": anomaly is not None,
            "openWoundModelVersion": wound.version if wound else None,
            "openWoundModelValidated": wound.validated if wound else None,
        }

    @app.post("/chat")
    async def chat(request: Request):
        if assistant is None:
            return error(503, "CHAT_UNAVAILABLE", "The pet-care assistant is not available.")
        try:
            body = await request.json()
        except ValueError:
            return error(422, "INVALID_MESSAGE", "Send JSON with a message.")
        message = body.get("message") if isinstance(body, dict) else None
        if not isinstance(message, str) or not message.strip():
            return error(422, "INVALID_MESSAGE", "Please type a question.")
        if len(message) > MAX_MESSAGE_CHARS:
            return error(422, "INVALID_MESSAGE", "Please keep questions under 500 characters.")
        return assistant.reply(message)

    def assess_photo(data: bytes, answers: Answers | None) -> dict:
        result = assessor.assess(data, answers)
        # The advisory skin check only runs on photos that passed the quality checks. The status
        # is not enough: a poor photo with answers that point to a vet gets an answers-only result
        # with status ASSESSED, and that photo must not be read by the skin model either.
        # It is also left out when the owner reports an open wound: the skin model only knows
        # skin conditions, so its label next to a wound would be misleading.
        if skin is not None and skin_check_allowed(result, answers):
            image = decode_image(data)
            check = never_reassure(skin.check(image))
            # The healthy-skin comparison only adds a "see a vet" note; it never reassures and
            # never changes the triage.
            check["abnormal"] = anomaly.check(image) if anomaly is not None else None
            result["skinCheck"] = check
            # The photo model saw no open wound, but the skin check found a likely condition: say
            # so in the headline instead of "the photo was not used". The urgency is unchanged.
            # An emergency or urgent result keeps its own headline: a skin label must never be
            # the first thing an owner reads when the pet needs a vet now.
            emergency = bool((result.get("symptoms") or {}).get("redFlags"))
            urgent = (result.get("triage") or {}).get("outcome") == "URGENT"
            if (
                result.get("predictedClass") == "no_open_wound"
                and check["status"] == "SUGGESTED"
                and not emergency
                and not urgent
            ):
                result["summary"] = skin_summary(check["label"])
        else:
            result["skinCheck"] = None
        # The advisory open-wound check reads every photo that passed the quality checks. It
        # never changes the triage, and when it sees no wound it says this does not rule one out.
        if wound is not None and result["quality"]["ok"]:
            result["woundCheck"] = wound.check(decode_image(data))
        else:
            result["woundCheck"] = None
        return result

    @app.post("/assess")
    async def assess(request: Request):
        if assessor is None:
            return error(
                503, "MODEL_UNAVAILABLE", "The wound assessment model is not available yet."
            )
        length = request.headers.get("content-length")
        if length and length.isdigit() and int(length) > MAX_IMAGE_BYTES + 64 * 1024:
            return error(413, "TOO_LARGE", "The image is too large.")

        answers: Answers | None = None
        if request.headers.get("content-type", "").startswith("multipart/form-data"):
            form = await request.form(max_files=1, max_fields=4, max_part_size=MAX_IMAGE_BYTES)
            upload = form.get("image")
            data = await upload.read() if upload is not None and hasattr(upload, "read") else b""
            raw_answers = form.get("answers")
            if isinstance(raw_answers, str) and raw_answers.strip():
                try:
                    answers = parse_answers(json.loads(raw_answers))
                except (ValueError, InvalidAnswersError) as exc:
                    return error(422, "INVALID_ANSWERS", f"Invalid questionnaire answers: {exc}")
        else:
            data = await request.body()

        if not data:
            return error(422, "INVALID_IMAGE", "No image was sent.")
        if len(data) > MAX_IMAGE_BYTES:
            return error(413, "TOO_LARGE", "The image is too large.")
        try:
            # Inference is CPU-bound, so it runs in a worker thread and does not block others.
            return await run_in_threadpool(assess_photo, data, answers)
        except InvalidImageError:
            return error(422, "INVALID_IMAGE", "The file is not a valid image.")

    return app


def main() -> None:
    import uvicorn

    logging.basicConfig(level=logging.INFO, format="%(levelname)s %(name)s: %(message)s")
    model_path = Path(os.environ.get("VETNEXA_AI_MODEL", DEFAULT_MODEL))
    assistant = Assistant()
    logger.info("Pet-care assistant ready with %d articles", len(assistant.articles))
    skin_path = Path(os.environ.get("VETNEXA_SKIN_MODEL", DEFAULT_SKIN_MODEL))
    assessor = load_assessor(model_path)
    if assessor is not None:
        assessor.suitability = load_suitability_checker(
            Path(os.environ.get("VETNEXA_SUITABILITY_MODEL", DEFAULT_SUITABILITY_MODEL))
        )
    app = create_app(
        assessor,
        os.environ.get("VETNEXA_AI_TOKEN") or None,
        assistant,
        load_skin_checker(skin_path),
        load_anomaly_checker(
            Path(os.environ.get("VETNEXA_SKIN_ANOMALY_MODEL", DEFAULT_ANOMALY_MODEL)),
            Path(os.environ.get("VETNEXA_SKIN_ANOMALY_BACKBONE", DEFAULT_ANOMALY_BACKBONE)),
        ),
        load_open_wound_checker(
            Path(os.environ.get("VETNEXA_OPEN_WOUND_MODEL", DEFAULT_OPEN_WOUND_MODEL))
        ),
    )
    uvicorn.run(
        app,
        host=os.environ.get("VETNEXA_AI_HOST", "127.0.0.1"),
        port=int(os.environ.get("VETNEXA_AI_PORT", "8000")),
    )


if __name__ == "__main__":
    main()
