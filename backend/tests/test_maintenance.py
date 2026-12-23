"""Pembersihan harian: memanggil fungsi purge di database dan bertahan dari galat. Pool di-mock."""
from __future__ import annotations

import asyncio
from unittest.mock import AsyncMock, MagicMock, patch

from services import maintenance
from tests.base import BaseTestCase


class TestPurge(BaseTestCase):
    def pool(self, *results):
        conn = AsyncMock()
        conn.fetchval = AsyncMock(side_effect=list(results))
        acquire = MagicMock()
        acquire.__aenter__ = AsyncMock(return_value=conn)
        acquire.__aexit__ = AsyncMock(return_value=False)
        return MagicMock(acquire=MagicMock(return_value=acquire)), conn

    def test_run_purge_calls_both_functions(self):
        pool, conn = self.pool(3, 5)
        self.assertEqual(self.run_async(maintenance.run_purge(pool)), (3, 5))
        queries = [call.args[0] for call in conn.fetchval.call_args_list]
        self.assertIn("purge_deleted_sessions", queries[0])
        self.assertIn("purge_old_refresh_tokens", queries[1])

    def test_loop_survives_a_failed_round(self):
        calls = []

        async def flaky(pool):
            calls.append(1)
            if len(calls) == 1:
                raise RuntimeError("db mati")
            return 0, 0

        async def go():
            with patch.object(maintenance, "run_purge", flaky):
                task = asyncio.create_task(maintenance.purge_loop(object(), interval_s=0))
                for _ in range(20):
                    await asyncio.sleep(0)
                task.cancel()

        asyncio.run(go())
        self.assertGreaterEqual(len(calls), 2)
