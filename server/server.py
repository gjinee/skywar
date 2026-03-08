#!/usr/bin/env python3
"""
CITYRIDE Driving Simulator — Multiplayer WebSocket Server

Handles real-time multiplayer state synchronization for the
CITYRIDE browser driving simulator.

Usage:
    python server.py [--host HOST] [--port PORT] [--tick-rate HZ]

Default: ws://localhost:8765, broadcasting at 10 Hz.
"""

import asyncio
import json
import logging
import random
import string
import time
from argparse import ArgumentParser
from typing import Any

import websockets
from websockets.server import ServerConnection

logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s [%(levelname)s] %(message)s",
)
log = logging.getLogger("cityride")

# ---------------------------------------------------------------------------
# Player state
# ---------------------------------------------------------------------------

players: dict[str, dict[str, Any]] = {}
connections: dict[str, ServerConnection] = {}
ws_to_id: dict[ServerConnection, str] = {}


def generate_player_id() -> str:
    """Return a unique callsign like DRIVER-A3F7."""
    while True:
        suffix = "".join(random.choices(string.ascii_uppercase + string.digits, k=4))
        pid = f"DRIVER-{suffix}"
        if pid not in players:
            return pid


def make_player(player_id: str) -> dict[str, Any]:
    """Create a fresh player record with default values."""
    return {
        "lat": 0.0,
        "lon": 0.0,
        "alt": 0.0,
        "heading": 0.0,
        "pitch": 0.0,
        "roll": 0.0,
        "speed": 0.0,
        "throttle": 0.0,
        "name": player_id,
        "lastUpdate": time.time(),
    }


# ---------------------------------------------------------------------------
# Broadcasting helpers
# ---------------------------------------------------------------------------

async def broadcast(message: dict) -> None:
    """Send a JSON message to every connected client."""
    if not connections:
        return
    payload = json.dumps(message)
    stale: list[str] = []
    for pid, ws in connections.items():
        try:
            await ws.send(payload)
        except websockets.ConnectionClosed:
            stale.append(pid)
    for pid in stale:
        remove_player(pid)


async def send_to(ws: ServerConnection, message: dict) -> None:
    """Send a JSON message to a single client."""
    try:
        await ws.send(json.dumps(message))
    except websockets.ConnectionClosed:
        pass


def remove_player(player_id: str) -> None:
    """Remove a player from all tracking structures."""
    players.pop(player_id, None)
    ws = connections.pop(player_id, None)
    if ws is not None:
        ws_to_id.pop(ws, None)


# ---------------------------------------------------------------------------
# Message handlers
# ---------------------------------------------------------------------------

STATE_FIELDS = ("lat", "lon", "alt", "heading", "pitch", "roll", "speed", "throttle")


def handle_state(player_id: str, data: dict) -> None:
    """Update a player's positional state."""
    if player_id not in players:
        return
    player = players[player_id]
    for field in STATE_FIELDS:
        if field in data:
            player[field] = float(data[field])
    player["lastUpdate"] = time.time()


# ---------------------------------------------------------------------------
# Connection lifecycle
# ---------------------------------------------------------------------------

async def handler(ws: ServerConnection) -> None:
    """Handle a single WebSocket client for its entire lifetime."""
    player_id = generate_player_id()
    players[player_id] = make_player(player_id)
    connections[player_id] = ws
    ws_to_id[ws] = player_id

    log.info("Player connected: %s  (online: %d)", player_id, len(players))

    await send_to(ws, {
        "type": "welcome",
        "id": player_id,
        "playerCount": len(players),
    })

    try:
        async for raw in ws:
            try:
                data = json.loads(raw)
            except json.JSONDecodeError:
                continue

            msg_type = data.get("type")

            if msg_type == "state":
                handle_state(player_id, data)
            else:
                log.warning("Unknown message type %r from %s", msg_type, player_id)
    except websockets.ConnectionClosed:
        pass
    finally:
        log.info("Player disconnected: %s  (online: %d)", player_id, len(players) - 1)
        remove_player(player_id)
        await broadcast({
            "type": "playerLeft",
            "id": player_id,
        })


# ---------------------------------------------------------------------------
# Tick loop — broadcast world state at a fixed rate
# ---------------------------------------------------------------------------

async def tick_loop(hz: int = 10) -> None:
    """Broadcast the full player state table at *hz* times per second."""
    interval = 1.0 / hz
    while True:
        if players:
            snapshot: dict[str, dict[str, Any]] = {}
            for pid, p in players.items():
                snapshot[pid] = {
                    "lat": p["lat"],
                    "lon": p["lon"],
                    "alt": p["alt"],
                    "heading": p["heading"],
                    "pitch": p["pitch"],
                    "roll": p["roll"],
                    "speed": p["speed"],
                    "throttle": p["throttle"],
                    "name": p["name"],
                }
            await broadcast({"type": "players", "players": snapshot})
        await asyncio.sleep(interval)


# ---------------------------------------------------------------------------
# Stale-player reaper
# ---------------------------------------------------------------------------

STALE_TIMEOUT = 30

async def reaper_loop(interval: float = 5.0) -> None:
    """Periodically remove players that stopped sending updates."""
    while True:
        await asyncio.sleep(interval)
        now = time.time()
        stale = [
            pid for pid, p in players.items()
            if now - p["lastUpdate"] > STALE_TIMEOUT
        ]
        for pid in stale:
            log.info("Reaping stale player: %s", pid)
            ws = connections.get(pid)
            remove_player(pid)
            if ws is not None:
                try:
                    await ws.close()
                except Exception:
                    pass
            await broadcast({"type": "playerLeft", "id": pid})


# ---------------------------------------------------------------------------
# Entry point
# ---------------------------------------------------------------------------

async def main(host: str, port: int, tick_rate: int) -> None:
    log.info("CITYRIDE server starting on ws://%s:%d  (tick rate: %d Hz)", host, port, tick_rate)
    async with websockets.serve(handler, host, port):
        await asyncio.gather(
            tick_loop(tick_rate),
            reaper_loop(),
        )


if __name__ == "__main__":
    parser = ArgumentParser(description="CITYRIDE multiplayer server")
    parser.add_argument("--host", default="localhost", help="Bind address (default: localhost)")
    parser.add_argument("--port", type=int, default=8765, help="Listen port (default: 8765)")
    parser.add_argument("--tick-rate", type=int, default=10, help="Broadcast Hz (default: 10)")
    args = parser.parse_args()

    try:
        asyncio.run(main(args.host, args.port, args.tick_rate))
    except KeyboardInterrupt:
        log.info("Server shut down.")
