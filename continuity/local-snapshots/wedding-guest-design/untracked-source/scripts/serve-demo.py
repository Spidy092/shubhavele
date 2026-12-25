"""Serve the built demo and store fictional RSVPs outside the public directory."""
import argparse
from contextlib import closing
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
import json
from pathlib import Path
import sqlite3
from urllib.parse import urlsplit
from uuid import UUID

MAX_REPLIES = 5_000


def valid_reply(data, events_by_invitation):
    if not isinstance(data, dict):
        return False
    invitation, token = data.get("invitation"), data.get("responseId")
    attending, guests = data.get("attending"), data.get("guests")
    events, wish = data.get("events"), data.get("wish")
    if not isinstance(invitation, str) or invitation not in events_by_invitation:
        return False
    try:
        if not isinstance(token, str) or str(UUID(token)) != token or UUID(token).version != 4:
            return False
    except ValueError:
        return False
    if type(attending) is not bool or type(guests) is not int:
        return False
    if not isinstance(wish, str) or len(wish) > 240 or "\x00" in wish:
        return False
    try:
        wish.encode("utf-8")
    except UnicodeEncodeError:
        return False
    available = events_by_invitation[invitation]
    if not isinstance(events, list) or len(events) > len(available):
        return False
    if any(not isinstance(event, str) or event not in available for event in events):
        return False
    if len(set(events)) != len(events):
        return False
    return (1 <= guests <= 6 and (bool(events) or not available)) if attending else (guests == 0 and not events)


class DemoHandler(SimpleHTTPRequestHandler):
    server_version = "ShubhaveleDemo"
    extensions_map = {**SimpleHTTPRequestHandler.extensions_map, ".ics": "text/calendar; charset=utf-8"}

    def list_directory(self, path):
        self.send_error(404)
        return None

    def reply(self, status, payload):
        body = json.dumps(payload, separators=(",", ":")).encode()
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Cache-Control", "no-store")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def do_POST(self):
        if self.path != "/api/rsvp":
            self.reply(404, {"error": "Not found"})
            return
        if self.headers.get("Origin") != self.server.public_origin:
            self.reply(403, {"error": "Invalid origin"})
            return
        length = self.headers.get("Content-Length", "")
        if not length.isascii() or not length.isdigit() or len(length) > 4 or not 0 < int(length) <= 4096:
            self.reply(413, {"error": "Invalid response length"})
            return
        if self.headers.get_content_type() != "application/json":
            self.reply(415, {"error": "JSON required"})
            return
        try:
            self.connection.settimeout(10)
            data = json.loads(self.rfile.read(int(length)))
        except (ValueError, TimeoutError, RecursionError):
            self.reply(400, {"error": "Invalid reply"})
            return
        if not valid_reply(data, self.server.events):
            self.reply(400, {"error": "Invalid reply"})
            return

        try:
            with closing(sqlite3.connect(self.server.database)) as db, db:
                db.execute("BEGIN IMMEDIATE")
                row = (data["invitation"], data["responseId"])
                existing = db.execute("SELECT 1 FROM replies WHERE invitation=? AND response_id=?", row).fetchone()
                full = not existing and db.execute("SELECT count(*) FROM replies").fetchone()[0] >= MAX_REPLIES
                if not full:
                    db.execute("""INSERT INTO replies
                        (invitation, response_id, attending, guests, events, wish)
                        VALUES (?, ?, ?, ?, ?, ?)
                        ON CONFLICT(invitation, response_id) DO UPDATE SET
                            attending=excluded.attending, guests=excluded.guests,
                            events=excluded.events, wish=excluded.wish,
                            updated_at=CURRENT_TIMESTAMP""",
                        (*row, int(data["attending"]), data["guests"], json.dumps(data["events"]), data["wish"]))
        except sqlite3.Error:
            self.reply(503, {"error": "Reply temporarily unavailable"})
            return
        self.reply(503 if full else 200, {"saved": not full})


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--site", default="dist", type=Path)
    parser.add_argument("--database", required=True, type=Path)
    parser.add_argument("--host", default="127.0.0.1")
    parser.add_argument("--port", default=4321, type=int)
    parser.add_argument("--origin")
    args = parser.parse_args()
    site = args.site.resolve(strict=True)
    database = args.database.resolve()
    if database.is_relative_to(site) or not (site / "index.html").is_file():
        parser.error("Use a built site and a database path outside it.")
    origin = args.origin or f"http://127.0.0.1:{args.port}"
    url = urlsplit(origin)
    if url.scheme not in {"http", "https"} or not url.netloc or url.path or url.query or url.fragment:
        parser.error("Use an origin with a scheme and host only.")
    events = json.loads((site / "rsvp-events.json").read_text())
    database.touch(mode=0o600, exist_ok=True)
    with closing(sqlite3.connect(database)) as db, db:
        db.execute("""CREATE TABLE IF NOT EXISTS replies (
            invitation TEXT NOT NULL, response_id TEXT NOT NULL, attending INTEGER NOT NULL,
            guests INTEGER NOT NULL, events TEXT NOT NULL, wish TEXT NOT NULL,
            updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
            PRIMARY KEY(invitation, response_id)
        )""")
    with ThreadingHTTPServer((args.host, args.port), partial(DemoHandler, directory=str(site))) as server:
        server.public_origin = origin
        server.events = events
        server.database = database
        server.serve_forever()


if __name__ == "__main__":
    main()
