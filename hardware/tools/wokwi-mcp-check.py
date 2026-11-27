"""Run the TALAN Wokwi circuit through Wokwi CLI's MCP server."""

import json
import os
import subprocess
import sys
import time
from pathlib import Path


PROJECT = Path(__file__).resolve().parents[1]
CLI = Path.home() / ".wokwi" / "bin" / "wokwi-cli.exe"


def send(process, message):
    process.stdin.write(json.dumps(message, separators=(",", ":")) + "\n")
    process.stdin.flush()


def receive(process, expected_id):
    while True:
        line = process.stdout.readline()
        if not line:
            raise RuntimeError("Wokwi MCP closed the connection")
        message = json.loads(line)
        if message.get("id") == expected_id:
            return message


def call(process, request_id, name, arguments):
    send(process, {
        "jsonrpc": "2.0",
        "id": request_id,
        "method": "tools/call",
        "params": {"name": name, "arguments": arguments},
    })
    result = receive(process, request_id)
    if "error" in result:
        raise RuntimeError(f"{name}: {result['error']}")
    payload = result["result"]
    print(f"{name}: {json.dumps(payload, ensure_ascii=False)}", flush=True)
    if payload.get("isError") or any(
        item.get("type") == "text" and item.get("text", "").startswith("Error:")
        for item in payload.get("content", [])
    ):
        raise RuntimeError(f"{name} failed")
    return payload


def content_text(payload):
    return "\n".join(item.get("text", "") for item in payload.get("content", []) if item.get("type") == "text")


def main():
    if not os.environ.get("WOKWI_CLI_TOKEN"):
        raise RuntimeError("WOKWI_CLI_TOKEN is not set in this process")
    with subprocess.Popen(
        [str(CLI), "mcp", "--quiet"],
        cwd=PROJECT,
        stdin=subprocess.PIPE,
        stdout=subprocess.PIPE,
        stderr=subprocess.DEVNULL,
        text=True,
        encoding="utf-8",
    ) as process:
        send(process, {
            "jsonrpc": "2.0", "id": 1, "method": "initialize",
            "params": {
                "protocolVersion": "2025-06-18", "capabilities": {},
                "clientInfo": {"name": "talan-wokwi-check", "version": "0.1"},
            },
        })
        init = receive(process, 1)
        if "error" in init:
            raise RuntimeError(init["error"])
        send(process, {"jsonrpc": "2.0", "method": "notifications/initialized"})
        try:
            call(process, 2, "wokwi_start_simulation", {"projectPath": str(PROJECT)})
            time.sleep(5)
            serial = content_text(call(process, 3, "wokwi_read_serial", {"clear": False}))
            if "E220 ready: 922.125 MHz, 10 dBm" not in serial:
                raise RuntimeError("ESP32 did not complete E220 configuration")
            for request_id, (pin, high) in enumerate(
                (("M0", False), ("M1", False), ("AUX", True), ("TXD", True), ("RXD", True)), 4
            ):
                observed = content_text(call(process, request_id, "wokwi_read_pin", {"partId": "e220", "pin": pin}))
                if f"Pin {pin} on e220: {str(high).lower()}" not in observed:
                    raise RuntimeError(f"E220 {pin} has the wrong level")
            call(process, 10, "wokwi_set_control", {"partId": "btn1", "control": "pressed", "value": 1})
            time.sleep(1)
            serial = content_text(call(process, 11, "wokwi_read_serial", {"clear": False}))
            if serial.count("LoRa TEST TX: T,1,") != 1:
                raise RuntimeError("TEST button did not send exactly one packet")
            time.sleep(1)
            serial = content_text(call(process, 12, "wokwi_read_serial", {"clear": False}))
            if serial.count("LoRa TEST TX: T,1,") != 1:
                raise RuntimeError("Holding TEST repeated the transmission")
            call(process, 13, "wokwi_set_control", {"partId": "btn1", "control": "pressed", "value": 0})
            time.sleep(0.2)
            call(process, 14, "wokwi_set_control", {"partId": "btn1", "control": "pressed", "value": 1})
            time.sleep(1)
            serial = content_text(call(process, 15, "wokwi_read_serial", {"clear": False}))
            if serial.count("LoRa TEST TX: T,1,") != 2:
                raise RuntimeError("A second TEST press did not send the next packet")
            call(process, 16, "wokwi_set_control", {"partId": "btn1", "control": "pressed", "value": 0})
        finally:
            try:
                call(process, 9, "wokwi_stop_simulation", {})
            except Exception as error:
                print(f"Stop warning: {error}", file=sys.stderr)
            process.terminate()


if __name__ == "__main__":
    try:
        main()
    except Exception as error:
        print(f"MCP check failed: {error}", file=sys.stderr)
        raise SystemExit(1)
