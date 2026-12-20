import { describe, expect, it } from "vitest";
import { shouldWait } from "../src/cli-options";

describe("go-live waiting", () => {
  it("waits only in an interactive terminal without --json", () => {
    expect(shouldWait({}, true)).toBe(true);
    expect(shouldWait({}, false)).toBe(false); // agent shell tools, pipes, CI
    expect(shouldWait({ json: true }, true)).toBe(false);
  });

  it("--wait opts in and --no-wait opts out", () => {
    expect(shouldWait({ wait: true }, false)).toBe(true);
    expect(shouldWait({ wait: true, json: true }, false)).toBe(true);
    expect(shouldWait({ "no-wait": true }, true)).toBe(false);
    expect(shouldWait({ "no-wait": true, wait: true }, true)).toBe(false);
  });
});
