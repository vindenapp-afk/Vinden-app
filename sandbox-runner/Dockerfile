# Sandbox runner (prototype). Holds the Docker socket at runtime: see
# docs/security/sandbox-threat-model.md. Never part of the default stack.
FROM node@sha256:4e5e4d771c83a7427bf92fa7706b43a3bb0e0374ff2583319a4af2e46e05e694
RUN apk add --no-cache docker-cli tar
WORKDIR /runner
COPY lib.mjs server.mjs ./
COPY fixtures ./fixtures
EXPOSE 8100
CMD ["node", "server.mjs"]
