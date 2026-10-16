FROM python:3.12-slim

WORKDIR /app

# git: the repository sampler shallow-clones public GitHub repos at runtime.
# The --only-upgrade packages have Debian security updates newer than the base
# image (libcurl3t64-gnutls comes in with git). Named packages only, not a
# blanket upgrade; drop each once python:3.12-slim ships it. The remaining HIGH
# OS findings have no Debian fix yet (checked 16 Oct 2026, Debian 13.7).
RUN apt-get update \
    && apt-get install -y --no-install-recommends git ca-certificates \
    && apt-get install -y --no-install-recommends --only-upgrade liblzma5 libcurl3t64-gnutls \
    && rm -rf /var/lib/apt/lists/*

COPY requirements.txt ./
RUN pip install --no-cache-dir -r requirements.txt

COPY app ./app

RUN useradd --create-home --uid 10001 appuser
USER appuser

EXPOSE 8000
CMD ["uvicorn", "app.main:app", "--host", "0.0.0.0", "--port", "8000"]
