import { test } from "node:test";
import * as assert from "node:assert";
import { load, loadMin } from "../src/index.js";

for (const [name, loader] of Object.entries({ load, loadMin })) {
    test(`${name}: __proto__ is an ordinary key`, () => {
        const result = loader("__proto__:\n    polluted: yes\nb: c") as any;
        assert.deepStrictEqual(Object.keys(result), ["__proto__", "b"]);
        assert.strictEqual(Object.getPrototypeOf(result), Object.prototype);
        assert.strictEqual(result.polluted, undefined);
        assert.strictEqual(({} as any).polluted, undefined);
        assert.throws(() => loader("__proto__: a\n__proto__: b"), /Line 2/);
    });

    test(`${name}: hasOwnProperty is an ordinary key`, () => {
        assert.deepStrictEqual(loader("hasOwnProperty: a\nb: c"), { hasOwnProperty: "a", b: "c" });
    });

    test(`${name}: byte order mark is ignored`, () => {
        assert.deepStrictEqual(loader("\ufeffa: b"), { a: "b" });
    });

    test(`${name}: value may be on the next line after a trailing space`, () => {
        assert.deepStrictEqual(loader("a: \n  > b"), { a: "b" });
    });

    const errors: Record<string, [string, RegExp]> = {
        "content after a string": ["> a\n- b", /Line 2, column 1/],
        "duplicate key": ["a: b\na: c", /Line 2, column 1/],
        "first line is indented": [" a: b", /Line 1, column 1/],
        "tab indentation": ["a:\n\tb: c", /Line 2, column 1/],
        "no colon": ["a", /Line 1, column 1/],
        "string is indented more": ["> a\n > b", /Line 2, column 1/],
        "string is indented less": ["a:\n  > a\n > b", /Line 3, column 1/],
        "list is indented more": ["- a\n - b", /Line 2, column 1/],
        "list contains other types": ["- a\nb: c", /Line 2, column 1/],
        "string below a list value": ["- a\n  > b", /Line 2, column 1/],
        "list has extra indentation": ["-\n    - a\n  - b", /Line 3, column 1/],
        "dictionary has extra indentation": ["a:\n    b: c\n  d: e", /Line 3, column 1/],
        "value and nested value": ["a: b\n  > c", /Line 2, column 1/],
        "list in dictionary": ["a: b\n- c", /Line 2, column 1/],
        "nested dictionary then list": ["-\n  a: b\nc: d", /Line 3, column 1/]
    };

    for (const [title, [input, message]] of Object.entries(errors)) {
        test(`${name}: error: ${title}`, () => {
            const log = console.log;
            let logged = false;
            console.log = () => { logged = true; };

            try {
                assert.throws(() => loader(input), { message });
            } finally {
                console.log = log;
            }

            assert.strictEqual(logged, false);
        });
    }

    // These took from 3 to over 60 seconds when the time was quadratic.
    for (const [type, line] of Object.entries({ comment: "# a\n", list: "- a\n", string: "> a\n" })) {
        test(`${name}: many ${type} lines`, { timeout: 20000 }, () => {
            const start = performance.now();
            loader(line.repeat(200000));
            assert.ok(performance.now() - start < 2500);
        });
    }
}

test("loadMin: multiline keys and inline values are errors", () => {
    for (const input of [": a\n  > b", ":\n  > b", "a: b\n: c", "[]", "{}"]) {
        assert.throws(() => loadMin(input), /Line \d, column 1/);
    }

    assert.deepStrictEqual(loadMin(":a: b"), { ":a": "b" });
});

test("multiline key requires a value", () => {
    for (const input of [":", ": a", ": a\nb: c", "a:\n    : b\nc: d"]) {
        assert.throws(() => load(input), /Expected value/);
    }
});

test("inline: whitespace after nested and empty containers", () => {
    assert.deepStrictEqual(load("[] "), []);
    assert.deepStrictEqual(load("{} "), {});
    assert.deepStrictEqual(load("[[] , {} , [a] ]"), [[], {}, ["a"]]);
    assert.deepStrictEqual(load("{a: {} , b: [] }"), { a: {}, b: [] });
});

test("inline: keys", () => {
    assert.throws(() => load("{a: 1, a: 2}"), { lineno: 0, colno: 6 });
    const result = load("{__proto__: {polluted: yes}}") as any;
    assert.deepStrictEqual(Object.keys(result), ["__proto__"]);
    assert.strictEqual(result.polluted, undefined);
});

test("inline: deep nesting does not overflow the stack", () => {
    const depth = 100000;
    let list = load("[".repeat(depth) + "]".repeat(depth)) as any;
    let count = 0;

    while (list) {
        list = list[0];
        count += 1;
    }

    assert.strictEqual(count, depth);
    assert.throws(() => load("[{a:".repeat(depth)), /Line 1, column 400001/);
});
