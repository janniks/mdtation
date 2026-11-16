import assert from "node:assert/strict";
import { test } from "node:test";
import { token } from "./token.ts";

// Expected values from `printf <secret> | sha256sum | cut -c1-32`.
test("the token of the secret abc is the first 32 hex characters of its SHA-256", async () => {
  assert.equal(await token("abc"), "ba7816bf8f01cfea414140de5dae2223");
});

test("the token hashes a non-ASCII secret as UTF-8", async () => {
  assert.equal(await token("é"), "4a99557e4033c3539de2eb65472017ca");
});
