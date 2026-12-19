"""Single-user Glimmer. Use the pinned runtime's ASGI app in-process without opening a listener."""

import time
import asyncio, base64, contextlib, hashlib, importlib.metadata, io, json, os, sys
from pathlib import Path

os.environ.update(
    HF_HUB_OFFLINE="1", HF_HUB_DISABLE_TELEMETRY="1", TOKENIZERS_PARALLELISM="false"
)
import httpx
from PIL import Image

SPEC = json.loads(Path(__file__).with_name("bases.json").read_text())


# Smaller eligible Macs use a shorter KV cache, with the same request checks.
if sys.platform == "darwin" and os.sysconf("SC_PHYS_PAGES") * os.sysconf("SC_PAGE_SIZE") < 48 * 2**30:
    SPEC["context"] = min(SPEC["context"], 8192)


def sha(path):
    with path.open("rb") as f:
        return hashlib.file_digest(f, "sha256").hexdigest()


def verify(root):
    if importlib.metadata.version("muse-inference") != SPEC["runtime"].split("==")[1]:
        raise ValueError("Unexpected runtime")
    wheel = importlib.metadata.distribution("muse-inference")
    for name, expected in SPEC["templateFiles"].items():
        path = wheel.locate_file("muse_inference/tokenizers/glimmer_1_5/" + name)
        if sha(path) != expected:
            raise ValueError("Unexpected serving template or tokenizer")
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


class ReviewFailure(Exception):
    pass


def now():
    return time.monotonic_ns() // 1_000_000


class Session:
    def __init__(self, root):
        from muse_inference import glimmer
        from muse_inference.config import load_settings
        from muse_inference.runtime import check_platform

        check_platform()
        start = now()
        verify(root)
        self.startup = {"verifyMs": now() - start}
        self.metrics = []
        self.region = None
        start = now()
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
        from muse_inference._glimmer_chat import SelectedTemplate

        self.processor = SelectedTemplate(
            str(glimmer.resource_path(settings.tokenizer))
        )
        self.app = glimmer.build_app(
            model, settings, api_dialect="openai", evict_idle_sessions=True
        )
        # Register the same counters as the package CLI without a listener or HUD.
        from muse_inference.timings import RequestMetrics, TimingHeaders
        from muse_inference._vendor.llm_server.hud.metrics import Metrics

        self.app.state.telemetry = RequestMetrics(Metrics(), False)
        self.app.add_middleware(TimingHeaders)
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

        self.startup["setupMs"] = now() - start

    def close(self):
        self.loop.run(self.stack.aclose())
        self.loop.close()

    def ask(self, text, image=None, limit=512):
        from muse_inference.constants import TIMINGS_HEADER

        start = now()
        stat = {
            "effort": SPEC["reasoning"],
            "limit": limit,
            "context": SPEC["context"],
            "temperature": SPEC["temperature"],
            "dflashRequested": True,
            "prefixEntries": 0,
            **self.startup,
        }
        self.startup = {}
        self.metrics.append(stat)
        content = text
        if image:
            buf = io.BytesIO()
            frame = pixels({"image": image})
            if self.region:
                # A bounded RGB rendering of the same reviewed crop. Never decode
                # user-supplied image containers or train helpers on this channel.
                rgb = base64.b64decode(self.region, validate=True)
                if len(rgb) != 384 * 384 * 3:
                    raise ReviewFailure("invalid")
                frame = Image.frombytes("RGB", (384, 384), rgb)
                stat["regionHash"] = hashlib.sha256(rgb).hexdigest()
            stat["width"] = frame.width
            frame.save(buf, format="PNG")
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
        # Use the same Jinja template and reasoning profile as the pinned server.
        # For vision, reserve space for a bounded crop and let
        # the serving processor count its expanded positions in the returned usage.
        from muse_inference._vendor.llm_server.protocol import ChatCompletionRequest

        request = ChatCompletionRequest(
            model=body["model"], messages=[dict(role="user", content=text)]
        )
        prompt = self.processor.render(
            request.messages,
            template_kwargs=dict(
                reasoning_effort=SPEC["reasoning"], reasoning_strength=SPEC["reasoning"]
            ),
        )
        count = self.processor.count_tokens(prompt)
        if count is None or count + limit + (4096 if image else 0) > SPEC["context"]:
            raise ReviewFailure("context")
        stat["textTokens"] = count
        stat["serializationMs"] = now() - start
        start = now()
        totals = self.app.state.telemetry.totals
        before = (totals.prefill_ms, totals.decode_ms, totals.reused_tokens)
        r = self.loop.run(
            self.client.post(
                "/v1/chat/completions", json=body, headers={TIMINGS_HEADER: "1"}
            )
        )
        stat["requestMs"] = now() - start
        stat["http"] = r.status_code
        stat["prefillMs"] = round(totals.prefill_ms - before[0], 3)
        stat["decodeMs"] = round(totals.decode_ms - before[1], 3)
        stat["cachedTokens"] = totals.reused_tokens - before[2]
        timing = json.loads(r.headers.get(TIMINGS_HEADER, "{}"))
        for key in ("ttft_ms", "prefill_tok_s", "decode_tok_s"):
            if isinstance(timing.get(key), (int, float)):
                stat[key] = round(timing[key], 3)
        if r.status_code != 200:
            raise ReviewFailure("unsupported" if r.status_code == 400 else "runtime")
        payload = r.json()
        choice = payload["choices"][0]
        answer = choice["message"].get("content")
        usage = payload["usage"]
        stat.update(
            finish=choice["finish_reason"],
            inputTokens=usage["prompt_tokens"],
            outputTokens=usage["completion_tokens"],
        )
        stat["reasoningTokens"] = (usage.get("completion_tokens_details") or {}).get(
            "reasoning_tokens"
        )
        if image:
            stat["imageExpansion"] = usage["prompt_tokens"] - count
        if choice["finish_reason"] != "stop":
            raise ReviewFailure("incomplete")
        if not answer or choice["message"].get("tool_calls"):
            raise ReviewFailure("invalid")
        if usage["prompt_tokens"] + limit > SPEC["context"]:
            raise ReviewFailure("context")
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
                    engine.metrics = []
                    data = json.loads(line)
                    engine.region = data.get("region")
                    if "case" in data:
                        from policy import decide

                        result = decide(engine, data["case"], data.get("trial", False))
                    else:
                        result = engine.ask(data["text"], limit=data["limit"])
                except ReviewFailure as exc:
                    result = {"error": str(exc)}
                except Exception as exc:
                    result = {
                        "error": "invalid" if isinstance(exc, ValueError) else "runtime"
                    }
                    if os.environ.get("OE_FIXTURE_DEBUG"):
                        import traceback

                        traceback.print_exc()
                engine.region = None
                result["metrics"] = engine.metrics
                print(json.dumps(result, allow_nan=False), file=out, flush=True)
        finally:
            engine.close()
