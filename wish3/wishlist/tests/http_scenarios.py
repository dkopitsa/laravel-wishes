"""Integration test against a running instance backed by a disposable database."""
import os
import unittest
from concurrent.futures import ThreadPoolExecutor
from threading import Barrier
from urllib.parse import unquote
from uuid import uuid4

import requests

BASE = os.environ.get("TEST_URL", "http://localhost:8000")


def call(session, method, path, status=200, **payload):
    response = session.request(method, BASE + path, json=payload, timeout=8, headers={
        "Accept": "application/json",
        "X-XSRF-TOKEN": unquote(session.cookies.get("XSRF-TOKEN", "")),
    })
    if status is not None:
        assert response.status_code == status, (path, response.status_code, response.text[:1000])
    return response


def account():
    session = requests.Session()
    call(session, "GET", "/me")
    credentials = dict(email=f"{uuid4()}@example.org", password="twelve-letters-please")
    call(session, "POST", "/register", **credentials)
    call(session, "POST", "/logout")
    assert call(session, "GET", "/me").json()["email"] is None
    call(session, "POST", "/login", **credentials)
    return session


class WishlistScenario(unittest.TestCase):
    def test_reservation_race_and_visibility(self):
        owner, friend, visitor = (account() for _ in range(3))
        path = f"/lists/{uuid4()}"
        gift = f"{path}/gifts/{uuid4()}"
        reserve = gift + "/reservation"
        call(owner, "PUT", path, title="Праздник")
        call(visitor, "PATCH", path, 404, title="Чужой")
        call(owner, "PATCH", path, title="День рождения")
        data = dict(title="Книга", description="С иллюстрациями", price=12500, link="", image="")
        call(owner, "PUT", gift, 422, **(data | {"link": "javascript:alert(1)"}))
        call(owner, "PUT", gift, **data)
        call(owner, "PUT", gift, **data)
        before = call(owner, "GET", path).json()
        self.assertEqual(len(before["gifts"]), 1)
        self.assertNotIn("status", before["gifts"][0])
        call(owner, "PUT", reserve, 409)
        barrier = Barrier(2)

        def compete(client):
            barrier.wait(timeout=5)
            return call(client, "PUT", reserve, None).status_code

        with ThreadPoolExecutor(2) as pool:
            codes = list(pool.map(compete, [friend, visitor]))
        self.assertCountEqual(codes, [200, 409])
        winner, loser = (friend, visitor) if codes[0] == 200 else (visitor, friend)
        self.assertEqual(call(owner, "GET", path).json(), before)
        call(loser, "DELETE", reserve, 409)
        self.assertEqual(call(winner, "GET", path).json()["gifts"][0]["status"], "mine")
        call(winner, "PUT", reserve)
        call(winner, "DELETE", reserve)
        call(loser, "PUT", reserve)
        call(owner, "DELETE", path)
        call(loser, "GET", path, 404)


if __name__ == "__main__":
    unittest.main()
