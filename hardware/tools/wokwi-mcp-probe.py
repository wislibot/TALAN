"""List tools exposed by the locally configured Wokwi MCP server."""

import json
import os
import subprocess
import sys
import time


def send(process, message):
    process.stdin.write(json.dumps(message, separators=(",", ":")) + "\n")
    process.stdin.flush()


def receive(process, expected_id, timeout=15):
    deadline = time.monotonic() + timeout
    while time.monotonic() < deadline:
        line = process.stdout.readline()
        if not line:
            raise RuntimeError("Wokwi MCP closed the connection")
        message = json.loads(line)
        if message.get("id") == expected_id:
            return message
    raise TimeoutError("Wokwi MCP did not respond")


def main():
    executable = os.path.expandvars(
        r"%USERPROFILE%\.wokwi\bin\wokwi-cli.exe"
    )
    with subprocess.Popen(
        [executable, "mcp", "--quiet"],
        stdin=subprocess.PIPE,
        stdout=subprocess.PIPE,
        stderr=subprocess.PIPE,
        text=True,
        encoding="utf-8",
    ) as process:
        send(process, {
            "jsonrpc": "2.0", "id": 1, "method": "initialize",
            "params": {
                "protocolVersion": "2025-06-18", "capabilities": {},
                "clientInfo": {"name": "codex-local-probe", "version": "0.1"},
            },
        })
        init = receive(process, 1)
        if "error" in init:
            raise RuntimeError(init["error"])
        send(process, {"jsonrpc": "2.0", "method": "notifications/initialized"})
        send(process, {"jsonrpc": "2.0", "id": 2, "method": "tools/list", "params": {}})
        listing = receive(process, 2)
        if "error" in listing:
            raise RuntimeError(listing["error"])
        for tool in listing.get("result", {}).get("tools", []):
            print(json.dumps({
                "name": tool.get("name"),
                "description": tool.get("description"),
                "inputSchema": tool.get("inputSchema"),
            }))


if __name__ == "__main__":
    try:
        main()
    except Exception as exc:
        print(f"MCP probe failed: {exc}", file=sys.stderr)
        raise SystemExit(1)
