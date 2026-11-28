"""RC10 pH retries: one request means one durable sample and audit entry."""
from tempfile import TemporaryDirectory
from test_archive import dbmod
import pytest


def test_ph_create_retries_are_atomic_and_audited_once():
    with TemporaryDirectory() as t:
        archive = dbmod.Archive(f"{t}/water.sqlite3")
        archive.initialize()
        values = {"sampled": 1728849600.0, "location": "treated", "ph": 7.3, "notes": "first entry"}
        first = archive.mutate_record("ph_tests", "create", values, None, "admin", "single-entry-1")
        second = archive.mutate_record("ph_tests", "create", values, None, "admin", "single-entry-1")
        assert second == {"ok": True, "id": first["id"], "replayed": True}
        assert len(archive.list_records("ph_tests")) == 1
        assert len([x for x in archive.list_records("audit_log") if x["table_name"] == "ph_tests"]) == 1
        assert archive.metadata()["ph_submit:admin:single-entry-1"]
        # Persisted receipts survive archive re-instantiation and HA restart.
        archive2 = dbmod.Archive(f"{t}/water.sqlite3")
        assert archive2.mutate_record("ph_tests", "create", values, None, "admin", "single-entry-1")["id"] == first["id"]
        # Distinct deliberate measurement is permitted, even if value/time match.
        third = archive2.mutate_record("ph_tests", "create", values, None, "admin", "single-entry-2")
        assert third["id"] != first["id"]
        assert len(archive.list_records("ph_tests")) == 2


def test_ph_token_reuse_with_changed_content_fails_without_writes():
    with TemporaryDirectory() as t:
        a = dbmod.Archive(f"{t}/data.sqlite3")
        a.initialize()
        x = {"sampled": 1728849600.0, "location": "treated", "ph": 7.3, "notes": "first entry"}
        a.mutate_record("ph_tests", "create", x, None, "admin", "request-1")
        with pytest.raises(ValueError, match="already saved with different values"):
            a.mutate_record("ph_tests", "create", {**x, "ph": 7.4}, None, "admin", "request-1")
        assert len(a.list_records("ph_tests")) == 1
        assert len(a.list_records("audit_log")) == 1


def test_legacy_ph_records_and_audit_survive_new_receipts():
    with TemporaryDirectory() as t:
        a = dbmod.Archive(f"{t}/data.sqlite3")
        a.initialize()
        values = {"sampled": 1728849600, "location": "treated", "ph": 7.3, "notes": "first entry"}
        for i in range(7):
            a.mutate_record("ph_tests", "create", values, None, "admin")
        a.initialize()
        assert len(a.list_records("ph_tests")) == 7  # no silent deduplication
        assert len(a.list_records("audit_log")) == 7
        a.mutate_record("ph_tests", "create", values, None, "admin", "new-request")
        assert len(a.list_records("ph_tests")) == 8
        assert len(a.list_records("audit_log")) == 8
        assert a.integrity()["ok"]
