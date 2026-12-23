import { NestedText, NestedTextDict } from "./types.js";

export function isNewlineOrEnd(char: string): boolean {
    return char === "\r" || char === "\n" || !char;
}

export function isWhitespace(char: string): boolean {
    return /\s/.test(char);
}

// Index of the newline that ends the current line, or the end of the input.
export function endOfLine(input: string, index: number): number {
    while (!isNewlineOrEnd(input[index])) {
        index += 1;
    }

    return index;
}

export function stripByteOrderMark(input: string): string {
    return input[0] === "\ufeff" ? input.slice(1) : input;
}

export function hasKey(dict: NestedTextDict, key: string): boolean {
    return Object.prototype.hasOwnProperty.call(dict, key);
}

// Plain assignment to `__proto__` changes the prototype instead of adding a
// key.
export function setKey(dict: NestedTextDict, key: string, value: NestedText) {
    if (key === "__proto__") {
        Object.defineProperty(dict, key, {
            configurable: true,
            enumerable: true,
            value,
            writable: true
        });
    } else {
        dict[key] = value;
    }
}
