// Real socket.io server and client: the server accepts the transport and then
// rejects in an async "connection" handler, exactly like the realtime gateway's
// handleConnection. Delays are scaled down (5 s -> 20 ms) so the test is fast.
import { createServer } from "node:http";
import { afterEach, expect, it } from "vitest";
import { Server } from "socket.io";
import { io } from "socket.io-client";
import { createServerRetry } from "@hatch/api/serverRetry";

const opened = [];
afterEach(async () => {
  for (const close of opened.splice(0)) await close();
});

function startServer(onConnection) {
  return new Promise((resolve) => {
    const http = createServer();
    const server = new Server(http);
    const stats = { handshakes: 0 };
    server.on("connection", async (socket) => {
      stats.handshakes += 1;
      await onConnection(socket, stats);
    });
    http.listen(0, () => {
      opened.push(() => new Promise((done) => server.close(() => done())));
      resolve({ url: `http://localhost:${http.address().port}`, stats });
    });
  });
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// The providers' wiring, minus React: retry on server disconnects, restore the
// budget only once a connection has stayed up for a "heartbeat".
function connectWithRetry(url, { heartbeatMs = 60 } = {}) {
  const retry = createServerRetry({ maxRetries: 5, baseDelayMs: 20, maxDelayMs: 80 });
  const client = io(url, { transports: ["websocket"], reconnection: false });
  const events = { connects: 0, refetches: 0 };
  let heartbeat;
  client.on("connect", () => {
    events.connects += 1;
    events.refetches += 1; // stands in for queryClient.invalidateQueries()
    clearInterval(heartbeat);
    heartbeat = setInterval(() => {
      if (client.connected) retry.markStable();
    }, heartbeatMs);
  });
  client.on("disconnect", (reason) => {
    clearInterval(heartbeat);
    retry.onDisconnect(reason, () => {
      if (!client.connected) client.connect();
    });
  });
  opened.push(async () => {
    retry.cancel();
    clearInterval(heartbeat);
    client.close();
  });
  return { client, retry, events };
}

it("stops after the original handshake plus 5 retries when every handshake is rejected after connect", async () => {
  const { url, stats } = await startServer(async (socket) => {
    await sleep(2); // async user lookup, then reject
    socket.disconnect(true);
  });
  const { events, retry } = connectWithRetry(url);
  await sleep(700); // far longer than 20+40+80+80+80 ms of backoff
  // Before the fix the client reset its budget on every "connect": ~26
  // handshakes in this window and still going.
  expect(stats.handshakes).toBe(6);
  expect(events.connects).toBe(6);
  expect(events.refetches).toBe(6);
  expect(retry.retries).toBe(5);
  const settled = stats.handshakes;
  await sleep(300);
  expect(stats.handshakes).toBe(settled); // really stopped
});

it("restores the budget after a stable connection, so a later server disconnect reconnects", async () => {
  let reject = 3; // reject the first three handshakes, then accept
  let accepted;
  const { url, stats } = await startServer(async (socket) => {
    await sleep(2);
    if (reject > 0) {
      reject -= 1;
      socket.disconnect(true);
      return;
    }
    accepted = socket;
  });
  const { client, retry } = connectWithRetry(url);
  await sleep(400);
  expect(stats.handshakes).toBe(4); // 3 rejected + 1 accepted
  expect(client.connected).toBe(true);
  expect(retry.retries).toBe(0); // restored by the heartbeat, not by "connect"

  // A later server-initiated disconnect of the healthy session (e.g. the
  // instance shutting down) reconnects from the first backoff step.
  accepted.disconnect(true);
  await sleep(150);
  expect(stats.handshakes).toBe(5);
  expect(client.connected).toBe(true);
});

it("does not restore the budget for a connection that is dropped before its heartbeat", async () => {
  const { url, stats } = await startServer(async (socket) => {
    await sleep(2);
    socket.disconnect(true);
  });
  // Heartbeat far longer than any connection lives: markStable never runs.
  const { retry } = connectWithRetry(url, { heartbeatMs: 10_000 });
  await sleep(700);
  expect(stats.handshakes).toBe(6);
  expect(retry.retries).toBe(5);
});
