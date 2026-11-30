"""Entry point for qrenderdoc --python, whose replay runtime is already initialized."""
import os
import sys

def main():
    # RenderDoc provides an embedded interpreter; keep imports beside this entry.
    sys.dont_write_bytecode = True
    sys.path.insert(0, os.path.dirname(os.environ["DSH_RDC_EMBEDDED_SCRIPT"]))
    import renderdoc
    from worker import execute_request

    with open(os.environ["DSH_RDC_REQUEST_FILE"], "rb") as request:
        result, code = execute_request(request, renderdoc=renderdoc)
    with open(os.environ["DSH_RDC_RESULT_FILE"], "xb") as output:
        output.write(result)
    return code

try:
    code = main()
except Exception as exc:
    import json
    with open(os.environ["DSH_RDC_RESULT_FILE"], "xb") as output:
        output.write(json.dumps({"error": {"message": str(exc)[:500]}}).encode("utf-8"))
    code = 1
raise SystemExit(code)
