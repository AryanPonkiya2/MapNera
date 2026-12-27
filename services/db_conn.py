import os
import socket
import sqlite3
import threading
import time
from contextlib import contextmanager
from pathlib import Path
from typing import Any, Generator, Iterable, Optional
from urllib.parse import urlparse

DB_PATH = Path(__file__).resolve().parent.parent / "instance" / "businesses.db"
_pg_local = threading.local()
_dns_cache: dict[str, tuple[float, str]] = {}
_dns_lock = threading.Lock()


def get_database_url() -> str:
    url = (os.getenv("DATABASE_URL") or "").strip()
    if url.startswith("postgres://"):
        url = "postgresql://" + url[len("postgres://") :]
    return url


def is_postgres() -> bool:
    return get_database_url().startswith("postgresql://")


def pk_col() -> str:
    return "SERIAL PRIMARY KEY" if is_postgres() else "INTEGER PRIMARY KEY AUTOINCREMENT"


def adapt_sql(sql: str) -> str:
    if is_postgres():
        return sql.replace("?", "%s")
    return sql


def _resolve_ipv4_cached(hostname: Optional[str]) -> Optional[str]:
    """Resolve and briefly cache IPv4 address to avoid transient Windows DNS hiccups."""
    if not hostname:
        return None
    now = time.monotonic()
    with _dns_lock:
        cached = _dns_cache.get(hostname)
        if cached and (now - cached[0]) < 300.0:
            return cached[1]
    try:
        infos = socket.getaddrinfo(hostname, 5432, socket.AF_INET, socket.SOCK_STREAM)
        if infos:
            ip = infos[0][4][0]
            with _dns_lock:
                _dns_cache[hostname] = (now, ip)
            return ip
    except OSError:
        with _dns_lock:
            cached = _dns_cache.get(hostname)
            if cached:
                return cached[1]
    return None


def _open_pg_connection(db_url: str) -> Any:
    import psycopg
    from psycopg.rows import dict_row

    host = urlparse(db_url).hostname
    last_exc: Optional[Exception] = None
    for attempt in range(3):
        kwargs: dict[str, Any] = {"row_factory": dict_row, "connect_timeout": 10}
        ip = _resolve_ipv4_cached(host)
        if ip:
            kwargs["hostaddr"] = ip
        try:
            return psycopg.connect(db_url, **kwargs)
        except psycopg.OperationalError as exc:
            last_exc = exc
            with _dns_lock:
                if host:
                    _dns_cache.pop(host, None)
            time.sleep(0.25 * (attempt + 1))
    raise last_exc  # type: ignore[misc]


def _get_thread_pg_conn(db_url: str) -> Any:
    conn = getattr(_pg_local, "conn", None)
    cached_url = getattr(_pg_local, "url", None)
    if conn is not None and cached_url == db_url and not conn.closed and not conn.broken:
        try:
            conn.execute("SELECT 1")
            conn.commit()
            return conn
        except Exception:
            try:
                conn.close()
            except Exception:
                pass
            _pg_local.conn = None

    conn = _open_pg_connection(db_url)
    _pg_local.conn = conn
    _pg_local.url = db_url
    return conn


class _CursorWrapper:
    def __init__(self, cur: Any, using_pg: bool) -> None:
        self._cur = cur
        self._using_pg = using_pg

    def fetchone(self) -> Optional[dict[str, Any]]:
        row = self._cur.fetchone()
        if row is None:
            return None
        return dict(row)

    def fetchall(self) -> list[dict[str, Any]]:
        rows = self._cur.fetchall()
        return [dict(r) for r in rows]


class DBSession:
    def __init__(self, conn: Any, using_pg: bool) -> None:
        self._conn = conn
        self._using_pg = using_pg

    def execute(self, sql: str, params: Iterable[Any] = ()) -> _CursorWrapper:
        query = adapt_sql(sql)
        param_tuple = tuple(params)
        if self._using_pg:
            cur = self._conn.cursor()
            cur.execute(query, param_tuple)
            return _CursorWrapper(cur, True)
        cur = self._conn.execute(query, param_tuple)
        return _CursorWrapper(cur, False)

    def insert_returning_id(self, sql: str, params: Iterable[Any] = ()) -> int:
        query = adapt_sql(sql.rstrip().rstrip(";"))
        param_tuple = tuple(params)
        if self._using_pg:
            cur = self._conn.cursor()
            cur.execute(f"{query} RETURNING id", param_tuple)
            row = cur.fetchone()
            return int(row["id"])
        cur = self._conn.execute(query, param_tuple)
        return int(cur.lastrowid)


@contextmanager
def get_db() -> Generator[DBSession, None, None]:
    """Yield a unified database session (PostgreSQL if DATABASE_URL is set, else local SQLite)."""
    db_url = get_database_url()
    if db_url.startswith("postgresql://"):
        conn = _get_thread_pg_conn(db_url)
        try:
            yield DBSession(conn, True)
            conn.commit()
        except Exception:
            try:
                conn.rollback()
            except Exception:
                try:
                    conn.close()
                except Exception:
                    pass
                _pg_local.conn = None
            raise
    else:
        DB_PATH.parent.mkdir(parents=True, exist_ok=True)
        conn = sqlite3.connect(DB_PATH)
        conn.row_factory = sqlite3.Row
        conn.execute("PRAGMA foreign_keys = ON")
        try:
            yield DBSession(conn, False)
            conn.commit()
        except Exception:
            conn.rollback()
            raise
        finally:
            conn.close()
