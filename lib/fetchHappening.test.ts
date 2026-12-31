import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fetchHappeningWithRetry, HAPPENING_RETRY_MS, HappeningError } from "@/lib/fetchHappening";

const reply = (status: number, body: unknown) => new Response(JSON.stringify(body), { status });
const fetchMock = vi.fn();

beforeEach(() => {
  vi.useFakeTimers();
  vi.stubGlobal("fetch", fetchMock);
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  fetchMock.mockReset();
});

describe("fetchHappeningWithRetry", () => {
  it("doesn't retry an empty night that loaded fine", async () => {
    fetchMock.mockResolvedValue(reply(200, { items: [], live: [] }));
    await expect(fetchHappeningWithRetry({}, () => true, () => {})).resolves.toEqual({ items: [], live: [] });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("waits, then retries once and returns what the retry got", async () => {
    fetchMock.mockResolvedValueOnce(reply(503, { error: "x" })).mockResolvedValueOnce(reply(200, { items: [{ id: "a" }], live: [] }));
    const result = fetchHappeningWithRetry({}, () => true, () => {});
    await vi.advanceTimersByTimeAsync(HAPPENING_RETRY_MS - 1);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(1);
    expect((await result).items).toHaveLength(1);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("fails after the second failure, keeping the live reports", async () => {
    fetchMock.mockRejectedValueOnce(new TypeError("offline")).mockResolvedValueOnce(reply(503, { error: "x", live: [{ id: "v" }] }));
    const result = fetchHappeningWithRetry({}, () => true, () => {}).catch((e) => e);
    await vi.advanceTimersByTimeAsync(HAPPENING_RETRY_MS);
    const err = await result;
    expect(err).toBeInstanceOf(HappeningError);
    expect(err.live).toEqual([{ id: "v" }]);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("doesn't retry once the page has moved on", async () => {
    fetchMock.mockResolvedValue(reply(503, {}));
    let current = true;
    const result = fetchHappeningWithRetry({}, () => current, () => {}).catch((e) => e);
    await vi.advanceTimersByTimeAsync(HAPPENING_RETRY_MS / 2);
    current = false; // e.g. "Near me" started a fresh load during the wait
    await vi.advanceTimersByTimeAsync(HAPPENING_RETRY_MS);
    expect(await result).toBeInstanceOf(HappeningError);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});
