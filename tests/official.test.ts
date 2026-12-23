import { join } from "node:path";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import * as assert from "node:assert";
import { dump, load, loadMin } from "../src/index.js";

interface OfficialTest {
    load_in: string;
    load_out: any;
    load_err: { lineno?: number | null; colno?: number | null };
    encoding: string;
    types: Record<string, number>;
}

// Contains bytes that are not valid UTF-8. This library is given strings, so
// decoding is the caller's responsibility.
const notApplicable = ["amendment"];
const path = join(process.cwd(), "tests/official_tests/tests.json");
const { load_tests: tests } = JSON.parse(await readFile(path, "utf8")) as {
    load_tests: Record<string, OfficialTest>;
};

for (const [name, item] of Object.entries(tests)) {
    if (notApplicable.includes(name)) {
        continue;
    }

    const input = Buffer.from(item.load_in, "base64").toString("utf8");
    const isMinimal = !["inline dict", "inline list", "key item"].some(
        (type) => item.types[type]
    );

    if (Object.keys(item.load_err).length) {
        test(`${name}: load produces error`, () => {
            assert.throws(() => load(input), (e: any) => {
                assert.strictEqual(e.lineno, item.load_err.lineno);

                if (typeof item.load_err.colno === "number") {
                    assert.strictEqual(e.colno, item.load_err.colno);
                }

                return true;
            });
        });
        test(`${name}: loadMin produces error`, () => {
            assert.throws(() => loadMin(input), /^Error: Line \d+/);
        });
    } else {
        test(`${name}: load`, () => {
            assert.deepStrictEqual(load(input), item.load_out);
        });

        if (item.load_out !== null) {
            test(`${name}: round trip`, () => {
                assert.deepStrictEqual(load(dump(item.load_out)), item.load_out);
            });
        }

        test(`${name}: loadMin`, () => {
            if (isMinimal) {
                assert.deepStrictEqual(loadMin(input), item.load_out);
            } else {
                assert.throws(() => loadMin(input), /^Error: Line \d+/);
            }
        });
    }
}
