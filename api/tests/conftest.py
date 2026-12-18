def pytest_configure(config):
    config.addinivalue_line(
        "markers",
        "integration: requires an opt-in local PostgreSQL target",
    )
