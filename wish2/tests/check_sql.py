"""Run the PostgreSQL reservation and privacy checks without opening a socket."""
from pathlib import Path
import subprocess
import tempfile

ROOT = Path(__file__).resolve().parents[1]
SQL = ROOT / "database" / "sql"
TOKEN = "10000000-0000-4000-8000-000000000001"
LIST = "20000000-0000-4000-8000-000000000001"
GIFT = "30000000-0000-4000-8000-000000000001"


def prepare(name, filename, types=None):
    source = (SQL / filename).read_text().strip().removesuffix(";")
    signature = f"{name} ({types})" if types else name
    return f"PREPARE {signature} AS {source};"


def main():
    binary_dir = Path(subprocess.check_output(["pg_config", "--bindir"], text=True).strip())
    statements = [
        (SQL / "schema.sql").read_text(),
        """INSERT INTO users (id, name, email, password) VALUES
            (1, 'Owner', 'owner@example.test', 'fixture'),
            (2, 'First', 'first@example.test', 'fixture'),
            (3, 'Second', 'second@example.test', 'fixture');""",
        f"INSERT INTO wishlists (id, share_token, owner_id, title, description) VALUES ('{LIST}', '{TOKEN}', 1, 'List', '');",
        f"INSERT INTO gifts (id, wishlist_id, owner_id, title, description) VALUES ('{GIFT}', '{LIST}', 1, 'Gift', '');",
        prepare("show_wishlist", "show_list.sql", "uuid, bigint"),
        prepare("wishlist_revision", "wishlist_revision.sql", "uuid, bigint"),
        prepare("reserve_gift", "reserve.sql", "uuid, uuid, bigint"),
        prepare("cancel_reservation", "cancel.sql", "uuid, uuid, bigint, uuid"),
        prepare("update_wishlist", "update_list.sql"),
        prepare("update_gift", "update_gift.sql"),
        f"CREATE TEMP TABLE revision_original AS EXECUTE wishlist_revision('{TOKEN}', 1);",
        f"EXECUTE update_wishlist('{TOKEN}', 2, 'Modified by someone else', '');",
        f"EXECUTE update_gift('{TOKEN}', 2, '{GIFT}', 'Modified by someone else', '', NULL, NULL, NULL);",
        f"CREATE TEMP TABLE revision_unchanged AS EXECUTE wishlist_revision('{TOKEN}', 1);",
        f"EXECUTE update_wishlist('{TOKEN}', 1, 'Updated list', '');",
        f"EXECUTE update_gift('{TOKEN}', 1, '{GIFT}', 'Updated gift', '', 50000, NULL, NULL);",
        f"CREATE TEMP TABLE revision_edited AS EXECUTE wishlist_revision('{TOKEN}', 1);",
        f"EXECUTE update_wishlist('{TOKEN}', 1, 'Updated list', '');",
        f"EXECUTE update_gift('{TOKEN}', 1, '{GIFT}', 'Updated gift', '', 50000, NULL, NULL);",
        f"CREATE TEMP TABLE revision_repeated AS EXECUTE wishlist_revision('{TOKEN}', 1);",
        """DO $$ BEGIN
            IF (SELECT revision FROM revision_original) IS DISTINCT FROM (SELECT revision FROM revision_unchanged) OR
               (SELECT revision FROM revision_original) IS NOT DISTINCT FROM (SELECT revision FROM revision_edited) OR
               (SELECT revision FROM revision_edited) IS DISTINCT FROM (SELECT revision FROM revision_repeated) THEN
                RAISE EXCEPTION 'Editing permissions or revision behavior failed';
            END IF;
        END $$;""",
        f"CREATE TEMP TABLE owner_before AS EXECUTE show_wishlist('{TOKEN}', 1);",
        f"CREATE TEMP TABLE guest_before AS EXECUTE show_wishlist('{TOKEN}', NULL);",
        f"CREATE TEMP TABLE owner_revision_before AS EXECUTE wishlist_revision('{TOKEN}', 1);",
        f"CREATE TEMP TABLE guest_revision_before AS EXECUTE wishlist_revision('{TOKEN}', NULL);",
        f"CREATE TEMP TABLE peer_revision_before AS EXECUTE wishlist_revision('{TOKEN}', 2);",
        f"EXECUTE reserve_gift('{TOKEN}', '{GIFT}', 1);",
        """DO $$ BEGIN
            IF (SELECT reserved_by IS NOT NULL FROM gifts) THEN
                RAISE EXCEPTION 'The owner obtained a reservation';
            END IF;
            BEGIN
                UPDATE gifts SET reserved_by = 1, reservation_id = gen_random_uuid();
                RAISE EXCEPTION 'The database accepted a reservation by the owner';
            EXCEPTION WHEN check_violation THEN NULL;
            END;
            BEGIN
                UPDATE gifts SET reserved_by = 2;
                RAISE EXCEPTION 'The database accepted a holder without a reservation ID';
            EXCEPTION WHEN check_violation THEN NULL;
            END;
        END $$;""",
        f"EXECUTE reserve_gift('{TOKEN}', '{GIFT}', 2);",
        "CREATE TEMP TABLE first_reservation AS SELECT reservation_id FROM gifts;",
        f"EXECUTE reserve_gift('{TOKEN}', '{GIFT}', 3);",
        f"EXECUTE reserve_gift('{TOKEN}', '{GIFT}', 2);",
        f"CREATE TEMP TABLE owner_after AS EXECUTE show_wishlist('{TOKEN}', 1);",
        f"CREATE TEMP TABLE guest_after AS EXECUTE show_wishlist('{TOKEN}', NULL);",
        f"CREATE TEMP TABLE winner AS EXECUTE show_wishlist('{TOKEN}', 2);",
        f"CREATE TEMP TABLE other_peer AS EXECUTE show_wishlist('{TOKEN}', 3);",
        f"CREATE TEMP TABLE owner_revision_after AS EXECUTE wishlist_revision('{TOKEN}', 1);",
        f"CREATE TEMP TABLE guest_revision_after AS EXECUTE wishlist_revision('{TOKEN}', NULL);",
        f"CREATE TEMP TABLE peer_revision_after AS EXECUTE wishlist_revision('{TOKEN}', 2);",
        """DO $$ BEGIN
            IF (SELECT reserved_by FROM gifts) IS DISTINCT FROM 2 OR
               (SELECT reservation_id FROM gifts) IS DISTINCT FROM (SELECT reservation_id FROM first_reservation) THEN
                RAISE EXCEPTION 'A competing or repeated reservation changed the holder or ID';
            END IF;
            IF (SELECT wishlist FROM owner_before) IS DISTINCT FROM (SELECT wishlist FROM owner_after) OR
               (SELECT wishlist FROM guest_before) IS DISTINCT FROM (SELECT wishlist FROM guest_after) OR
               (SELECT revision FROM owner_revision_before) IS DISTINCT FROM (SELECT revision FROM owner_revision_after) OR
               (SELECT revision FROM guest_revision_before) IS DISTINCT FROM (SELECT revision FROM guest_revision_after) THEN
                RAISE EXCEPTION 'A reservation reached the owner or signed-out guest';
            END IF;
            IF (SELECT wishlist #>> '{gifts,0,availability}' FROM winner) IS DISTINCT FROM 'mine' OR
               (SELECT wishlist #>> '{gifts,0,availability}' FROM other_peer) IS DISTINCT FROM 'taken' OR
               (SELECT wishlist #>> '{gifts,0,reservation_id}' FROM other_peer) IS NOT NULL OR
               (SELECT revision FROM peer_revision_before) IS NOT DISTINCT FROM (SELECT revision FROM peer_revision_after) THEN
                RAISE EXCEPTION 'Incorrect participant projection or change signal';
            END IF;
        END $$;""",
    ]
    statements.append(f"""DO $$ DECLARE booking uuid := (SELECT reservation_id FROM first_reservation); BEGIN
        EXECUTE format('EXECUTE cancel_reservation(%L, %L, 3, %L)', '{TOKEN}', '{GIFT}', booking);
        IF (SELECT reservation_id FROM gifts) IS DISTINCT FROM booking THEN
            RAISE EXCEPTION 'Another participant canceled the reservation';
        END IF;
        EXECUTE format('EXECUTE cancel_reservation(%L, %L, 2, %L)', '{TOKEN}', '{GIFT}', booking);
        IF (SELECT reserved_by IS NOT NULL FROM gifts) THEN
            RAISE EXCEPTION 'Cancellation did not clear the reservation';
        END IF;
        EXECUTE 'EXECUTE reserve_gift(''{TOKEN}'', ''{GIFT}'', 2)';
        EXECUTE format('EXECUTE cancel_reservation(%L, %L, 2, %L)', '{TOKEN}', '{GIFT}', booking);
        IF (SELECT reservation_id FROM gifts) IS NULL OR
           (SELECT reservation_id FROM gifts) IS NOT DISTINCT FROM booking THEN
            RAISE EXCEPTION 'A stale cancellation affected the replacement reservation';
        END IF;
    END $$;""")

    with tempfile.TemporaryDirectory(prefix="wishlist-sql-") as directory:
        subprocess.run(
            [binary_dir / "initdb", "-D", directory, "-A", "trust", "--no-locale", "-E", "UTF8"],
            check=True, capture_output=True, text=True,
        )
        result = subprocess.run(
            [binary_dir / "postgres", "--single", "-j", "-D", directory, "postgres"],
            input="\n\n".join(statement.strip() for statement in statements) + "\n\n",
            capture_output=True, text=True, check=True,
        )
    if any(f"{level}:" in result.stderr for level in ("ERROR", "FATAL", "PANIC")):
        raise SystemExit(result.stderr)
    print("PostgreSQL: ограничения, повторное бронирование, отмена и приватность проверены.")


if __name__ == "__main__":
    main()
