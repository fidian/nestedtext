import { spawnSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, test } from "node:test";
import * as assert from "node:assert";

const dir = mkdtempSync(join(tmpdir(), "nestedtext-"));
after(() => rmSync(dir, { recursive: true }));

function run(script: string, input: string, debug = "") {
    return spawnSync(process.execPath, ["--import", "tsx", `src/${script}.ts`], {
        encoding: "utf8",
        env: { ...process.env, DEBUG: debug },
        input
    });
}

function runFile(script: string, content: string) {
    const file = join(dir, script);
    writeFileSync(file, content);

    return spawnSync(process.execPath, ["--import", "tsx", `src/${script}.ts`, file], {
        encoding: "utf8"
    });
}

test("nt2json", () => {
    assert.deepStrictEqual(JSON.parse(run("nt2json", "a: b").stdout), { a: "b" });
    assert.deepStrictEqual(JSON.parse(runFile("nt2json", "a: b").stdout), { a: "b" });
    const result = run("nt2json", "a");
    assert.strictEqual(result.status, 1);
    assert.strictEqual(result.stderr, "Line 1, column 1: Expected ':'\n");
    assert.match(run("nt2json", "a", "1").stderr, /\n +at /);
});

test("json2nt", () => {
    assert.strictEqual(run("json2nt", '{"a":"b"}').stdout.trim(), "a: b");
    assert.strictEqual(runFile("json2nt", '{"a":"b"}').stdout.trim(), "a: b");
    assert.strictEqual(run("json2nt", '{"a":1}').status, 1);
    assert.match(run("json2nt", '{"a":1}', "1").stderr, /\n +at /);
});
