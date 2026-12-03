"""Run schema and view checks in a disposable, socket-free PostgreSQL instance."""

from pathlib import Path
import os
import re
import subprocess
from tempfile import TemporaryDirectory
import unittest

SQL = Path(__file__).resolve().parents[1] / "database" / "sql"

CHECKS = """
DO $checks$
DECLARE
    list_id uuid := gen_random_uuid();
    token uuid := gen_random_uuid();
    gift_id uuid := gen_random_uuid();
    owner bigint;
    friend bigint;
    other bigint;
    before_booking jsonb;
    affected integer;
BEGIN
    INSERT INTO users (name, email, password)
    VALUES ('Owner', 'owner@example.test', 'fixture') RETURNING id INTO owner;
    INSERT INTO users (name, email, password)
    VALUES ('Friend', 'friend@example.test', 'fixture') RETURNING id INTO friend;
    INSERT INTO users (name, email, password)
    VALUES ('Other', 'other@example.test', 'fixture') RETURNING id INTO other;
    INSERT INTO wishlists (id, owner_id, share_token, title, description)
    VALUES (list_id, owner, token, 'Wishlist', '');
    INSERT INTO gifts (id, wishlist_id, owner_id, title, description, price_kopecks)
    SELECT gift_id, id, owner_id, 'Book', '', 12345
    FROM wishlists WHERE id = list_id AND owner_id = owner FOR KEY SHARE;

    before_booking := wishlist_view(list_id, owner, false);
    IF before_booking #>> '{gifts,0,title}' IS DISTINCT FROM 'Book'
      OR dashboard_view(owner) #>> '{lists,0,gift_count}' IS DISTINCT FROM '1'
      OR dashboard_view(friend)->'lists' IS DISTINCT FROM '[]'::jsonb
      OR wishlist_view(list_id, friend, false) IS NOT NULL
      OR wishlist_view(token, friend, true) #>> '{gifts,0,reservation}' IS DISTINCT FROM 'available'
    THEN RAISE EXCEPTION 'Unexpected list projection'; END IF;

    BEGIN
        INSERT INTO reservations (gift_id, owner_id, booked_by) VALUES (gift_id, owner, owner);
        RAISE EXCEPTION 'PostgreSQL accepted a self-booking';
    EXCEPTION WHEN check_violation THEN NULL;
    END;
    INSERT INTO reservations (gift_id, owner_id, booked_by)
    VALUES (gift_id, owner, friend);
    INSERT INTO reservations (gift_id, owner_id, booked_by)
    VALUES (gift_id, owner, other) ON CONFLICT DO NOTHING;
    GET DIAGNOSTICS affected = ROW_COUNT;
    IF affected <> 0 THEN RAISE EXCEPTION 'A second booking was inserted'; END IF;

    IF wishlist_view(list_id, owner, false) IS DISTINCT FROM before_booking
      OR wishlist_view(token, owner, true) IS DISTINCT FROM before_booking
      OR (wishlist_view(token, NULL, true) #> '{gifts,0}') ? 'reservation'
      OR wishlist_view(token, friend, true) #>> '{gifts,0,reservation}' IS DISTINCT FROM 'mine'
      OR wishlist_view(token, other, true) #>> '{gifts,0,reservation}' IS DISTINCT FROM 'taken'
      OR wishlist_view(token, other, true) ? 'share_token'
    THEN RAISE EXCEPTION 'Booking visibility is incorrect'; END IF;

    DELETE FROM wishlists WHERE id = list_id;
    IF EXISTS (SELECT 1 FROM gifts) OR EXISTS (SELECT 1 FROM reservations)
      OR wishlist_view(token, friend, true) IS NOT NULL
    THEN RAISE EXCEPTION 'List removal did not cascade'; END IF;
END;
$checks$;
"""


class PostgresScenario(unittest.TestCase):
    def test_storage_constraints_and_view_projections(self):
        if "WISHLIST_TEST_PG_BIN" in os.environ:
            executable_dir = Path(os.environ["WISHLIST_TEST_PG_BIN"])
        else:
            executable_dir = Path(subprocess.check_output(["pg_config", "--bindir"], text=True).strip())
        dashboard = (SQL / "dashboard.sql").read_text().strip()
        wishlist = (SQL / "list_view.sql").read_text().strip()
        script = "\n\n".join([
            (SQL / "schema.sql").read_text().strip(),
            f"CREATE FUNCTION dashboard_view(bigint) RETURNS jsonb LANGUAGE sql AS $$ {dashboard} $$;",
            f"CREATE FUNCTION wishlist_view(uuid, bigint, boolean) RETURNS jsonb LANGUAGE sql AS $$ {wishlist} $$;",
            CHECKS.strip().replace("\n\n", "\n"),
            "SELECT 'pg_checks_passed';",
        ]) + "\n\n"
        with TemporaryDirectory(prefix="wishlist-pg-") as directory:
            data = str(Path(directory) / "data")
            result = subprocess.run(
                [executable_dir / "initdb", "-D", data, "--no-locale", "-E", "UTF8", "-A", "trust"],
                capture_output=True, text=True, timeout=45,
            )
            self.assertEqual(result.returncode, 0, result.stdout + result.stderr)
            result = subprocess.run(
                [executable_dir / "postgres", "--single", "-D", data, "-j", "postgres"],
                input=script, capture_output=True, text=True, timeout=45,
            )
            output = result.stdout + result.stderr
            self.assertEqual(result.returncode, 0, output)
            self.assertIsNone(re.search(r"\b(ERROR|FATAL|PANIC):", output), output)
            self.assertIn("pg_checks_passed", output)


if __name__ == "__main__":
    unittest.main()
