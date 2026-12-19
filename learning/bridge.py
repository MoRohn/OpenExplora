"""Single-user Glimmer. Use the pinned runtime's ASGI app in-process without opening a listener."""

import asyncio, base64, contextlib, hashlib, importlib.metadata, io, json, os, sys
from pathlib import Path

os.environ.update(
    HF_HUB_OFFLINE="1", HF_HUB_DISABLE_TELEMETRY="1", TOKENIZERS_PARALLELISM="false"
)
import httpx
from PIL import Image

SPEC = json.loads(Path(__file__).with_name("bases.json").read_text())


def sha(path):
    with path.open("rb") as f:
        return hashlib.file_digest(f, "sha256").hexdigest()


def verify(root):
    if importlib.metadata.version("muse-inference") != SPEC["runtime"].split("==")[1]:
        raise ValueError("Unexpected runtime")
    for name, expected in SPEC["files"].items():
        if sha(root / name) != expected:
            raise ValueError("Checksum mismatch: " + name)


def pixels(case):
    if not case.get("image"):
        return None
    raw = base64.b64decode(case["image"], validate=True)
    if len(raw) != 128 * 128:
        raise ValueError("Expected one 128 by 128 luminance plane")
    return Image.frombytes("L", (128, 128), raw).convert("RGB")


class Session:
    def __init__(self, root):
        from muse_inference import glimmer
        from muse_inference.config import load_settings
        from muse_inference.runtime import check_platform

        check_platform()
        verify(root)
        model = root / SPEC["file"]
        if not glimmer.supports_images(model):
            raise ValueError("Missing vision encoder")
        settings = load_settings(
            dict(
                model=str(model),
                context=SPEC["context"],
                concurrency=1,
                prefix_cache_entries=0,
                dflash=True,
            )
        )
        self.app = glimmer.build_app(
            model, settings, api_dialect="openai", evict_idle_sessions=True
        )
        self.loop = asyncio.Runner()
        self.stack = contextlib.AsyncExitStack()
        self.loop.run(
            self.stack.enter_async_context(self.app.router.lifespan_context(self.app))
        )
        self.client = self.loop.run(
            self.stack.enter_async_context(
                httpx.AsyncClient(
                    transport=httpx.ASGITransport(app=self.app),
                    base_url="http://localhost",
                    trust_env=False,
                )
            )
        )

    def close(self):
        self.loop.run(self.stack.aclose())
        self.loop.close()

    def ask(self, text, image=None, limit=512):
        content = text
        if image:
            buf = io.BytesIO()
            pixels({"image": image}).save(buf, format="PNG")
            url = "data:image/png;base64," + base64.b64encode(buf.getvalue()).decode()
            content = [
                dict(type="image_url", image_url=dict(url=url)),
                dict(type="text", text=text),
            ]
        body = dict(
            model="glimmer_1_5",
            messages=[dict(role="user", content=content)],
            reasoning_effort=SPEC["reasoning"],
            temperature=SPEC["temperature"],
            max_tokens=limit,
        )
        r = self.loop.run(self.client.post("/v1/chat/completions", json=body))
        if r.status_code != 200:
            raise ValueError("Glimmer HTTP " + str(r.status_code))
        payload = r.json()
        choice = payload["choices"][0]
        answer = choice["message"].get("content")
        if not answer or choice["finish_reason"] != "stop":
            raise ValueError("No final answer")
        usage = payload["usage"]
        return dict(
            text=answer.strip(),
            inputTokens=usage["prompt_tokens"],
            outputTokens=usage["completion_tokens"],
        )


if __name__ == "__main__":
    out = sys.stdout
    with contextlib.redirect_stdout(sys.stderr):
        engine = Session(Path(sys.argv[1]))
        try:
            for line in sys.stdin:
                try:
                    data = json.loads(line)
                    if "case" in data:
                        from policy import decide

                        result = decide(engine, data["case"], data.get("trial", False))
                    else:
                        result = engine.ask(data["text"], limit=data["limit"])
                except Exception as exc:
                    result = {"error": type(exc).__name__}
                    if os.environ.get("OE_FIXTURE_DEBUG"):
                        import traceback

                        traceback.print_exc()
                print(json.dumps(result, allow_nan=False), file=out, flush=True)
        finally:
            engine.close()
