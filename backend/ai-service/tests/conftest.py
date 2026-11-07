"""Test-session environment.

The sidecar treats an unset APP_ENV as production, and production refuses to
start without explicit GROQ_MODEL* values. The suite is the test environment,
so it says so before `app.config` is first imported; tests that need another
environment build their own Settings(...) or monkeypatch the env.
"""
import os

os.environ["APP_ENV"] = "test"
