import { NestedText, NestedTextParseError, NestedTextList, NestedTextDict } from "./types.js";
import {
    endOfLine,
    hasKey,
    isNewlineOrEnd,
    isWhitespace,
    setKey,
    stripByteOrderMark
} from "./util.js";

enum ParsedLineType {
    BLANK = "B",
    COMMENT = "C",
    DICTIONARY_ITEM = "D",
    INLINE = "I",
    LIST_ITEM = "L",
    STRING_ITEM = "S",
    KEY_ITEM = "K"
}

interface ParsedLine {
    column: number;
    key?: string; // For dictionary items only
    indent: number;
    line: number;
    nextIndex: number;
    startIndex: number; // Start of line
    type: ParsedLineType;
    value: NestedText;
}

export function load(input: string): NestedText | null {
    input = stripByteOrderMark(input);

    let parsed: ParsedLine = {
        column: 1,
        indent: 0,
        line: 0,
        nextIndex: 0,
        startIndex: 0,
        type: ParsedLineType.BLANK,
        value: ""
    };
    const parsedLines: ParsedLine[] = [];

    // Pass 1: parse lines into a data structure, skipping comments and blanks
    do {
        parsed = parseLine(
            input,
            parsed.nextIndex,
            parsed.line + 1,
            parsed.column
        );

        if (
            parsed.type !== ParsedLineType.BLANK &&
            parsed.type !== ParsedLineType.COMMENT
        ) {
            parsedLines.push(parsed);
        }
    } while (parsed.nextIndex < input.length);

    // Pass 2: combine multi-line tokens into one and detect indentation problems
    const lines: ParsedLine[] = [];

    for (const after of parsedLines) {
        const before = lines[lines.length - 1];
        let merge = false;

        if (!before) {
            lines.push(after);
            continue;
        }

        if (before.type === ParsedLineType.KEY_ITEM) {
            if (after.indent < before.indent) {
                throwError(
                    before.startIndex + before.indent,
                    before,
                    "Expected value"
                );
            }

            if (
                after.type === before.type &&
                before.indent === after.indent
            ) {
                merge = true;
            }
        }

        if (
            before.type === ParsedLineType.STRING_ITEM &&
            after.type === before.type
        ) {
            if (before.indent < after.indent) {
                throwError(
                    after.startIndex + before.indent,
                    after,
                    "Unexpected indentation"
                );
            }

            if (before.indent > after.indent) {
                throwError(after.startIndex, after, "Unexpected indentation");
            }

            merge = true;
        }

        if (
            before.type === ParsedLineType.DICTIONARY_ITEM &&
            before.indent < after.indent &&
            before.value
        ) {
            throwError(
                after.startIndex + before.indent,
                after,
                "Unexpected indentation"
            );
        }

        if (before.type === ParsedLineType.LIST_ITEM) {
            if (
                after.type === ParsedLineType.LIST_ITEM &&
                before.indent < after.indent &&
                before.value
            ) {
                throwError(
                    after.startIndex + before.indent,
                    after,
                    "Unexpected indentation"
                );
            }

            if (
                before.indent === after.indent &&
                after.type !== ParsedLineType.LIST_ITEM
            ) {
                throwError(
                    after.startIndex + after.indent,
                    after,
                    "Incorrect type embedded within a list"
                );
            }
        }

        if (merge) {
            before.value += "\n" + after.value;
        } else {
            lines.push(after);
        }
    }

    if (!lines.length) {
        return null;
    }

    if (lines[0].indent) {
        throwError(lines[0].startIndex, lines[0], "Unexpected indentation");
    }

    // Pass 3: build data structures

    if (lines[0].type === ParsedLineType.INLINE) {
        if (lines.length > 1) {
            throwError(null, lines[1], "Unexpected line after inline");
        }

        return lines[0].value;
    }

    if (lines[0].type === ParsedLineType.STRING_ITEM) {
        if (lines.length > 1) {
            throwError(lines[1].startIndex, lines[1], "Unexpected line after string");
        }

        return lines[0].value;
    }

    // The lines are consumed from the end because removing the first element of
    // a large array is slow.
    lines.reverse();
    const result = collect(lines, 0);

    if (lines.length) {
        throwError(
            null,
            peek(lines),
            "Unexpected line after dictionary or list"
        );
    }

    return result;
}

function parseLine(
    input: string,
    index: number,
    line: number,
    column: number
): ParsedLine {
    let result: ParsedLine = {
        column: column,
        indent: 0,
        line: line,
        nextIndex: index,
        startIndex: index,
        type: ParsedLineType.BLANK,
        value: ""
    };

    while (input[index] === " ") {
        index += 1;
        result.indent += 1;
    }

    if (isWhitespace(input[index]) && !isNewlineOrEnd(input[index])) {
        throwError(
            index,
            result,
            `Only ASCII spaces are allowed as indentation, not ${JSON.stringify(input[index])}`
        );
    }

    if (isNewlineOrEnd(input[index])) {
        return conclude(input, index, result);
    }

    if (input[index] === "#") {
        return parseComment(input, index, result);
    }

    if (input[index] === ">" && (input[index + 1] === " " || isNewlineOrEnd(input[index + 1]))) {
        return parseSymbolItem(input, index, result, ParsedLineType.STRING_ITEM);
    }

    if (
        input[index] === "-" &&
        (input[index + 1] === " " || isNewlineOrEnd(input[index + 1]))
    ) {
        return parseSymbolItem(input, index, result, ParsedLineType.LIST_ITEM);
    }

    if (
        input[index] === ":" &&
        (input[index + 1] === " " || isNewlineOrEnd(input[index + 1]))
    ) {
        return parseSymbolItem(input, index, result, ParsedLineType.KEY_ITEM);
    }

    if (input[index] === "[" || input[index] === "{") {
        return parseInline(input, index, result);
    }

    return parseDictionaryItem(input, index, result);
}

function throwError(
    index: number | null,
    result: ParsedLine,
    message: string
): never {
    const line = result.line;
    let error: NestedTextParseError;

    if (index !== null) {
        const column = result.column + index - result.startIndex;
        error = new Error(`Line ${line}, column ${column}: ${message}`) as NestedTextParseError;
        error.lineno = line - 1; // Odd zero-based indexing for tests
        error.colno = column - 1; // Odd zero-based indexing for tests
    } else {
        error = new Error(`Line ${line}: ${message}`) as NestedTextParseError;
        error.lineno = line - 1; // Odd zero-based indexing for tests
        error.colno = null;
    }

    throw error;
}

function conclude(
    input: string,
    index: number,
    result: ParsedLine
): ParsedLine {
    if (input[index] === "\r" && input[index + 1] === "\n") {
        result.nextIndex = index + 2;
    } else {
        result.nextIndex = index + 1;
    }

    return result;
}

function parseComment(
    input: string,
    index: number,
    result: ParsedLine
): ParsedLine {
    result.type = ParsedLineType.COMMENT;

    return conclude(input, endOfLine(input, index), result);
}

// List, string, and multiline key items. The index is at the leading symbol,
// which is known to be followed by a space or the end of the line.
function parseSymbolItem(
    input: string,
    index: number,
    result: ParsedLine,
    type: ParsedLineType
): ParsedLine {
    const end = endOfLine(input, index);
    result.type = type;
    result.value = input.slice(index + 2, end);

    return conclude(input, end, result);
}

function isDictionaryKeyChar(char: string, next: string): boolean {
    if (isNewlineOrEnd(char)) {
        return false;
    }

    if (char === ':') {
        if (next === ' ' || isNewlineOrEnd(next)) {
            return false;
        }
    }

    return true;
}

function parseDictionaryItem(
    input: string,
    index: number,
    result: ParsedLine
): ParsedLine {
    result.type = ParsedLineType.DICTIONARY_ITEM;
    const start = index;

    while (isDictionaryKeyChar(input[index], input[index + 1])) {
        index += 1;
    }

    result.key = input.slice(start, index).trim();

    if (input[index] !== ":") {
        throwError(result.startIndex + result.indent, result, "Expected ':'");
    }

    const end = endOfLine(input, index);
    result.value = input.slice(index + 2, end);

    return conclude(input, end, result);
}

interface InlineContainer {
    close: string;
    key: string; // For dictionaries only
    value: NestedTextList | NestedTextDict;
}

function openInline(char: string): InlineContainer {
    return char === "["
        ? { close: "]", key: "", value: [] }
        : { close: "}", key: "", value: {} };
}

// Uses its own stack instead of recursion so that deeply nested input can not
// overflow the call stack.
function parseInline(
    input: string,
    index: number,
    result: ParsedLine
): ParsedLine {
    const parents: InlineContainer[] = [];
    let current = openInline(input[index]);
    let isDone = false;
    result.type = ParsedLineType.INLINE;
    result.value = current.value;
    index += 1;

    if (input[index] === current.close) {
        index = skipInlineWhitespace(input, index + 1);
        isDone = true;
    }

    while (!isDone) {
        const isList = Array.isArray(current.value);

        if (!isList) {
            const { str, nextIndex } = parseInlineString(input, index, ",[]{}:");

            if (input[nextIndex] !== ":") {
                throwError(nextIndex, result, "Expected ':'");
            }

            if (hasKey(current.value as NestedTextDict, str)) {
                throwError(index, result, `Duplicate key '${str}'`);
            }

            current.key = str;
            index = nextIndex + 1;
        }

        const { str, nextIndex } = parseInlineString(
            input,
            index,
            isList ? ",[]{}" : ",[]{}:"
        );
        let value: NestedText = str;
        index = nextIndex;

        if (!str && (input[index] === "[" || input[index] === "{")) {
            const child = openInline(input[index]);
            index += 1;

            if (input[index] !== child.close) {
                parents.push(current);
                current = child;
                continue;
            }

            index = skipInlineWhitespace(input, index + 1);
            value = child.value;
        } else if (
            input[index] !== current.close &&
            "[]{}".includes(input[index])
        ) {
            throwError(index, result, `Unexpected '${input[index]}'`);
        }

        addInlineValue(current, value);

        // Several containers may close in a row.
        while (!isDone && input[index] === current.close) {
            index = skipInlineWhitespace(input, index + 1);
            const parent = parents.pop();

            if (parent) {
                addInlineValue(parent, current.value);
                current = parent;
            } else {
                isDone = true;
            }
        }

        if (!isDone) {
            if (input[index] !== ",") {
                throwError(
                    index,
                    result,
                    `Expected ',' or '${current.close}'`
                );
            }

            index += 1;
        }
    }

    if (!isNewlineOrEnd(input[index])) {
        throwError(index, result, "Expected newline or end of file");
    }

    return conclude(input, index, result);
}

function addInlineValue(container: InlineContainer, value: NestedText) {
    if (Array.isArray(container.value)) {
        container.value.push(value);
    } else {
        setKey(container.value, container.key, value);
    }
}

function skipInlineWhitespace(input: string, index: number): number {
    while (isWhitespace(input[index]) && !isNewlineOrEnd(input[index])) {
        index += 1;
    }

    return index;
}

function parseInlineString(
    input: string,
    index: number,
    prohibited: string
): { str: string; nextIndex: number } {
    const start = index;

    while (
        !isNewlineOrEnd(input[index]) &&
        !prohibited.includes(input[index])
    ) {
        index += 1;
    }

    return { str: input.slice(start, index).trim(), nextIndex: index };
}

function peek(lines: ParsedLine[]): ParsedLine {
    return lines[lines.length - 1];
}

function collect(lines: ParsedLine[], indentLevel: number): NestedText {
    let result: NestedText;

    if (peek(lines).type === ParsedLineType.LIST_ITEM) {
        result = collectIntoList(lines, indentLevel);
    } else if (
        peek(lines).type === ParsedLineType.DICTIONARY_ITEM ||
        peek(lines).type === ParsedLineType.KEY_ITEM
    ) {
        result = collectIntoDictionary(lines, indentLevel);
    } else if (
        peek(lines).type === ParsedLineType.STRING_ITEM ||
        peek(lines).type === ParsedLineType.INLINE
    ) {
        result = lines.pop()!.value;
    } else {
        throwError(
            peek(lines).startIndex,
            peek(lines),
            "Expected dictionary, list, string, or inline"
        );
    }

    return result;
}

function collectIntoList(
    lines: ParsedLine[],
    indentLevel: number
): NestedTextList {
    const result: NestedTextList = [];

    while (lines.length) {
        const line = peek(lines);

        if (line.indent < indentLevel) {
            return result;
        }

        if (line.type !== ParsedLineType.LIST_ITEM) {
            throwError(line.startIndex, line, "Expected list item");
        }

        let v = lines.pop()!.value;

        if (!v && peek(lines) && peek(lines).indent > line.indent) {
            v = collect(lines, peek(lines).indent);

            if (peek(lines) && peek(lines).indent > indentLevel) {
                throwError(
                    peek(lines).startIndex,
                    peek(lines),
                    "Unexpected indentation"
                );
            }
        }

        result.push(v);
    }

    return result;
}

function collectIntoDictionary(
    lines: ParsedLine[],
    indentLevel: number
): NestedTextDict {
    const result: NestedTextDict = {};

    while (lines.length) {
        if (peek(lines).indent < indentLevel) {
            return result;
        }

        if (peek(lines).indent === indentLevel) {
            let keyLine = peek(lines);
            let key: string;
            let value: NestedText = "";

            if (peek(lines).type === ParsedLineType.DICTIONARY_ITEM) {
                lines.pop();
                key = keyLine.key!;
                value = keyLine.value;
            } else if (peek(lines).type === ParsedLineType.KEY_ITEM) {
                lines.pop();
                key = keyLine.value as string;

                if (!peek(lines) || peek(lines).indent <= indentLevel) {
                    throwError(
                        keyLine.startIndex + keyLine.indent,
                        keyLine,
                        "Expected value"
                    );
                }
            } else {
                throwError(
                    peek(lines).startIndex,
                    peek(lines),
                    "Expected dictionary key"
                );
            }

            if (!value && peek(lines) && peek(lines).indent > indentLevel) {
                value = collect(lines, peek(lines).indent);

                if (peek(lines) && peek(lines).indent > indentLevel) {
                    throwError(
                        peek(lines).startIndex,
                        peek(lines),
                        "Unexpected indentation"
                    );
                }
            }

            if (hasKey(result, key)) {
                throwError(keyLine.startIndex + keyLine.indent, keyLine, `Duplicate key '${key}'`);
            }

            setKey(result, key, value);
        } else {
            throwError(peek(lines).startIndex, peek(lines), "Unexpected indentation");
        }
    }

    return result;
}
