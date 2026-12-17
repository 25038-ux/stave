import { defineConfig } from "vitest/config";

// Local verification config (Windows dev box): the suite has ~240 files and a
// handful of heavy interaction tests that exceed the 5 s default on a busy
// laptop; the mirror-latency test measures a real BroadcastChannel round trip
// and needs the event loop to itself. CI keeps running the same assertions.
export default defineConfig({
  test: {
    maxWorkers: 1,
    testTimeout: 20000,
    hookTimeout: 20000,
  },
});
