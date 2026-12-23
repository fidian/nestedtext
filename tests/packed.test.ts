// Installs the package the way a user would and runs its commands.
import { spawnSync } from "node:child_process";
import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, before, test } from "node:test";
import * as assert from "node:assert";

const windows = process.platform === "win32";
const dir = mkdtempSync(join(tmpdir(), "nestedtext-packed-"));
const prefix = join(dir, "global");
const { version } = JSON.parse(readFileSync("package.json", "utf8"));
const nt = "name: Katheryn\nroles:\n    - president\n    -\n        > two\n        > lines\nünï: ✓\n";
const data = { name: "Katheryn", roles: ["president", "two\nlines"], ünï: "✓" };
let tarball: string;

// npm and the wrappers it makes are .cmd files on Windows, which need a shell.
function spawn(command: string, args: string[], input = "") {
    return spawnSync(command, args, {
        encoding: "utf8",
        env: { ...process.env, DEBUG: "", npm_config_cache: join(dir, "cache"), npm_config_offline: "true" },
        input,
        shell: windows
    });
}

function run(command: string, args: string[], input = "") {
    return spawn(windows ? join(prefix, `${command}.cmd`) : join(prefix, "bin", command), args, input);
}

function succeeds(result: ReturnType<typeof spawn>): string {
    assert.strictEqual(result.status, 0, result.stderr || String(result.error));

    return result.stdout;
}

function fails(result: ReturnType<typeof spawn>, message: RegExp) {
    assert.strictEqual(result.status, 1);
    assert.strictEqual(result.stdout, "");
    assert.match(result.stderr, message);
    assert.doesNotMatch(result.stderr, /\n +at /);
}

before(() => {
    succeeds(spawn("npm", ["pack", "--pack-destination", dir]));
    tarball = join(dir, readdirSync(dir).find((name) => name.endsWith(".tgz"))!);
    succeeds(spawn("npm", ["install", "--global", "--prefix", prefix, tarball]));
});
after(() => rmSync(dir, { recursive: true, force: true }));

test("converts standard input", () => {
    assert.strictEqual(succeeds(run("nt2json", [], nt)), JSON.stringify(data, null, 4) + "\n");
    assert.strictEqual(succeeds(run("json2nt", [], JSON.stringify(data))), nt);
});

test("round trips files", () => {
    const ntFile = join(dir, "in.nt");
    const jsonFile = join(dir, "in.json");
    writeFileSync(ntFile, nt);
    writeFileSync(jsonFile, succeeds(run("nt2json", [ntFile])));
    assert.strictEqual(succeeds(run("json2nt", [jsonFile])), nt);
});

test("reports bad input", () => {
    const missing = join(dir, "missing");
    fails(run("nt2json", [], "a"), /^Line 1, column 1: Expected ':'\n$/);
    fails(run("json2nt", [], "{"), /JSON/);
    fails(run("json2nt", [], '{"a":1}'), /^Invalid value\n$/);

    for (const command of ["nt2json", "json2nt"]) {
        fails(run(command, [missing]), /ENOENT.*missing/);
        fails(run(command, ["--unknown"]), /--unknown/);
        fails(run(command, ["one", "two"]), /one file/);
    }
});

test("shows help and the version", () => {
    for (const command of ["nt2json", "json2nt"]) {
        assert.match(succeeds(run(command, ["--help"])), new RegExp(`^Usage: ${command} `));
        assert.strictEqual(succeeds(run(command, ["--version"])), `${version}\n`);
    }
});

test("runs with npx", () => {
    const result = spawn("npx", ["--yes", "--package", tarball, "nt2json"], "a: b");
    assert.deepStrictEqual(JSON.parse(succeeds(result)), { a: "b" });
});
