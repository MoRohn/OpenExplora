"""Count raw sources separately from actual rendered reviewer requests."""
import json, sys
from muse_inference._glimmer_chat import SelectedTemplate
from muse_inference.glimmer import resource_path
from muse_inference._vendor.llm_server.protocol import ChatCompletionRequest

t = SelectedTemplate(str(resource_path("tokenizers/glimmer_1_5")))
def prompt(s):
    request = ChatCompletionRequest(model="glimmer_1_5",messages=[dict(role="user",content=s)])
    return t.count_tokens(t.render(request.messages,template_kwargs={"reasoning_effort":"low","reasoning_strength":"low"}))

print(json.dumps([dict(corpus=sum(t.count_tokens(s) for s in c["sources"]),
    retrieved=sum(t.count_tokens(s) for s in c["selected"]),
    prompt=prompt(c["instruction"])) for c in json.load(sys.stdin)]))
