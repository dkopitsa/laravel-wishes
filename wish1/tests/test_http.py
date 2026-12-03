"""Black-box scenarios against a running application and a disposable PostgreSQL database."""

from concurrent.futures import ThreadPoolExecutor
from contextlib import contextmanager
from http.cookiejar import CookieJar
import json
import os
from queue import Empty, Queue
from threading import Barrier, Thread
from time import monotonic
import unittest
from urllib.error import HTTPError
from urllib.parse import unquote
from urllib.request import HTTPCookieProcessor, Request, build_opener
from uuid import uuid4


BASE = os.environ.get("WISHLIST_TEST_URL", "http://127.0.0.1:8000").rstrip("/")
PASSWORD = "a long test password"


class Client:
    def __init__(self):
        self.cookies = CookieJar()
        self.opener = build_opener(HTTPCookieProcessor(self.cookies))

    def call(self, path, status=200, *, method="GET", data=None, key=None, csrf=True):
        headers = {"Accept": "application/json"}
        if csrf and method != "GET":
            token = next((c.value for c in self.cookies if c.name == "XSRF-TOKEN"), "")
            headers["X-XSRF-TOKEN"] = unquote(token)
        if key is not None:
            headers["Idempotency-Key"] = str(key)
        body = None
        if data is not None:
            headers["Content-Type"] = "application/json"
            body = json.dumps(data).encode()
        request = Request(BASE + path, body, headers, method=method)
        try:
            response = self.opener.open(request, timeout=10)
        except HTTPError as error:
            response = error
        with response:
            payload = response.read()
            if response.status not in (status if isinstance(status, tuple) else (status,)):
                raise AssertionError(f"{method} {path}: expected {status}, got {response.status}: {payload[:300]}")
            data = json.loads(payload) if "application/json" in response.headers.get("Content-Type", "") else None
            return response.status, data

    def mutate(self, path, status=200, *, method="POST", data=None, key=None):
        return self.call(path, status, method=method, data=data, key=key or uuid4())

    @contextmanager
    def events(self, path):
        req = Request(BASE + path, headers={"Accept": "text/event-stream"})
        stream = self.opener.open(req, timeout=12)
        events = Queue()

        def read():
            try:
                for line in stream:
                    if line.startswith(b"event:"):
                        events.put(line.partition(b":")[2].strip().decode())
            except OSError:
                return

        reader = Thread(target=read, daemon=True)
        reader.start()
        try:
            yield events
        finally:
            # Close the socket before closing the buffered reader in the other thread.
            if stream.fp is not None:
                try:
                    stream.fp.raw._sock.shutdown(2)
                except OSError:
                    pass
            stream.close()
            reader.join(1)

    def register(self, name):
        self.call("/api/session")
        email = f"{uuid4().hex}@example.test"
        self.call("/api/register", 201, method="POST", data={"name": name, "email": email, "password": PASSWORD})
        return email


def next_change(events, timeout):
    deadline = monotonic() + timeout
    while True:
        remaining = deadline - monotonic()
        if remaining <= 0:
            raise Empty
        event = events.get(timeout=remaining)
        if event != "heartbeat":
            return event


class WishlistScenario(unittest.TestCase):
    def test_accounts_lists_reservations_and_live_visibility(self):
        owner, friend, other, guest = (Client() for _ in range(4))
        email = owner.register("Владелец")
        friend.register("Даритель 1")
        other.register("Даритель 2")
        guest.call("/api/session")
        self.assertEqual(owner.call("/api/session")[1]["user"]["name"], "Владелец")
        self.assertIsNone(guest.call("/api/session")[1]["user"])

        list_data = {"title": "День рождения", "description": "Для друзей"}
        owner.call("/api/lists", 419, method="POST", data=list_data, csrf=False)
        owner.mutate("/api/lists", 422, data={"title": " "})
        guest.mutate("/api/lists", 401, data=list_data)

        create_key = uuid4()
        _, created = owner.mutate("/api/lists", 201, data=list_data, key=create_key)
        self.assertEqual(owner.mutate("/api/lists", 201, data=list_data, key=create_key)[1], created)
        owner.mutate("/api/lists", 409, data={"title": "Другой список"}, key=create_key)
        self.assertEqual(len(owner.call("/api/lists")[1]["lists"]), 1)

        owned = f"/api/lists/{created['id']}"
        detail = owner.call(owned)[1]
        shared = f"/api/shared/{detail['share_token']}"
        friend.call(owned, 404)
        friend.mutate(owned, 404, method="PATCH", data=list_data)
        guest.call(shared)

        owner.mutate(owned + "/gifts", 422, data={"title": "Неверная ссылка", "image_url": "javascript:alert(1)"})
        gift_data = {"title": "Книга", "description": "С иллюстрациями", "price_kopecks": 150_099,
                     "product_url": "https://example.test/book", "image_url": "https://example.test/book.png"}
        _, gift = owner.mutate(owned + "/gifts", 201, data=gift_data)
        gift_path = f"{owned}/gifts/{gift['id']}"
        reserve = f"{shared}/gifts/{gift['id']}/reservation"
        guest.mutate(reserve, 401, method="PUT")
        owner.mutate(reserve, 403, method="PUT")
        self.assertNotIn("reservation", guest.call(shared)[1]["gifts"][0])
        self.assertEqual(friend.call(shared)[1]["gifts"][0]["reservation"], "available")

        barrier = Barrier(2)
        keys = [uuid4(), uuid4()]

        def book(client, key):
            barrier.wait(timeout=5)
            return client.mutate(reserve, (200, 409), method="PUT", key=key)[0]

        before = owner.call(owned)[1]
        with owner.events(owned + "/events") as owner_events, friend.events(shared + "/events") as friend_events:
            self.assertEqual(next_change(owner_events, 5), "refresh")
            self.assertEqual(next_change(friend_events, 5), "refresh")
            with ThreadPoolExecutor(max_workers=2) as pool:
                results = list(pool.map(book, [friend, other], keys))
            self.assertCountEqual(results, [200, 409])
            self.assertEqual(next_change(friend_events, 5), "refresh")
            with self.assertRaises(Empty):
                next_change(owner_events, 3)
            self.assertEqual(owner.call(owned)[1], before)
            self.assertNotIn("reservation", owner.call(shared)[1]["gifts"][0])

            winner_index = results.index(200)
            winner, loser = (friend, other) if winner_index == 0 else (other, friend)
            self.assertEqual(winner.call(shared)[1]["gifts"][0]["reservation"], "mine")
            self.assertEqual(loser.call(shared)[1]["gifts"][0]["reservation"], "taken")
            loser.mutate(reserve, 403, method="DELETE")
            winner.mutate(reserve, method="DELETE")
            winner.mutate(reserve, method="PUT", key=keys[winner_index])
            self.assertEqual(loser.call(shared)[1]["gifts"][0]["reservation"], "available")

            owner.mutate(gift_path, method="PATCH", data={**gift_data, "title": "Новая книга"})
            self.assertEqual(next_change(owner_events, 5), "refresh")
            self.assertEqual(guest.call(shared)[1]["gifts"][0]["title"], "Новая книга")

        owner.mutate(owned, method="PATCH", data={**list_data, "title": "Новый заголовок"})
        self.assertEqual(guest.call(shared)[1]["title"], "Новый заголовок")
        owner.mutate(gift_path, method="DELETE")
        self.assertEqual(guest.call(shared)[1]["gifts"], [])
        owner.mutate(owned, method="DELETE")
        guest.call(shared, 404)

        owner.call("/api/logout", method="POST")
        owner.call("/api/lists", 401)
        owner.call("/api/login", 401, method="POST", data={"email": email, "password": "wrong password here"})
        owner.call("/api/login", method="POST", data={"email": email.upper(), "password": PASSWORD})
        self.assertEqual(owner.call("/api/session")[1]["user"]["name"], "Владелец")


if __name__ == "__main__":
    unittest.main()
