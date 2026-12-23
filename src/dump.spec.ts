import { test } from "node:test";
import * as assert from "node:assert";
import { dump } from "./dump.js";
import { load } from "./load.js";

const keys = [
    "", " ", "#x", "# x", "a ", "a\t", " a", "\u00a0a", "a\u00a0", "\ufeff",
    "-", "- a", ">", "> a", ":", ": a", "a:", "a: b", "a: ", "[", "{", "]",
    "a\nb", "a\n", "__proto__", "constructor", "hasOwnProperty"
];

for (const key of keys) {
    for (const value of ["v", "", " v ", "a\nb", [], {}, ["a", ["b"]], { a: "b" }]) {
        test(`round trip key ${JSON.stringify(key)}, value ${JSON.stringify(value)}`, () => {
            const data = JSON.parse(`{${JSON.stringify(key)}: ${JSON.stringify(value)}}`);
            assert.deepStrictEqual(load(dump(data)), data);
        });
    }
}

for (const value of ["", " ", "\n", "a\n\nb\n", "# a", "- a", "> a", "[a]", "\ufeffa"]) {
    test(`round trip string ${JSON.stringify(value)}`, () => {
        assert.strictEqual(load(dump(value)), value);
        assert.deepStrictEqual(load(dump([value, [value]])), [value, [value]]);
    });
}

test("options", () => {
    assert.strictEqual(
        dump({ a: ["b", "c\nd"] }, { indent: "  ", newline: "\r\n" }),
        "a:\r\n  - b\r\n  -\r\n    > c\r\n    > d\r\n"
    );
});

for (const value of [null, undefined, 1, true]) {
    test(`invalid value ${value}`, () => {
        assert.throws(() => dump({ key: value } as any), { message: "Invalid value", culprit: "key" });
    });
}
