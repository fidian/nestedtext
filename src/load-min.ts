import { NestedText, NestedTextList, NestedTextDict } from "./types.js";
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
    LIST_ITEM = "L",
    STRING_ITEM = "S"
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

export function loadMin(input: string): NestedText | null {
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

        if (
            before.type === ParsedLineType.STRING_ITEM &&
            after.type === before.type
        ) {
            if (before.indent < after.indent) {
                throwError(
                    after.startIndex + before.indent,
                    after
                );
            }

            if (before.indent > after.indent) {
                throwError(after.startIndex, after);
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
                after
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
                    after
                );
            }

            if (
                before.indent === after.indent &&
                after.type !== ParsedLineType.LIST_ITEM
            ) {
                throwError(
                    after.startIndex + after.indent,
                    after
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
        throwError(lines[0].startIndex, lines[0]);
    }

    // Pass 3: build data structures

    if (lines[0].type === ParsedLineType.STRING_ITEM) {
        if (lines.length > 1) {
            throwError(lines[1].startIndex, lines[1]);
        }

        return lines[0].value;
    }

    // The lines are consumed from the end because removing the first element of
    // a large array is slow.
    lines.reverse();
    const result = collect(lines, 0);

    if (lines.length) {
        throwError(null, peek(lines));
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
            result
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

    // Multiline keys and inline values are not part of Minimal NestedText
    if (
        input[index] === "[" ||
        input[index] === "{" ||
        (input[index] === ":" &&
            (input[index + 1] === " " || isNewlineOrEnd(input[index + 1])))
    ) {
        throwError(index, result);
    }

    return parseDictionaryItem(input, index, result);
}

function throwError(
    index: number | null,
    result: ParsedLine
): never {
    let message = `Line ${result.line}`;

    if (index !== null) {
        message += `, column ${result.column + index - result.startIndex}`;
    }

    throw new Error(message);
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
        throwError(result.startIndex + result.indent, result);
    }

    const end = endOfLine(input, index);
    result.value = input.slice(index + 2, end);

    return conclude(input, end, result);
}

function peek(lines: ParsedLine[]): ParsedLine {
    return lines[lines.length - 1];
}

function collect(lines: ParsedLine[], indentLevel: number): NestedText {
    let result: NestedText;

    if (peek(lines).type === ParsedLineType.LIST_ITEM) {
        result = collectIntoList(lines, indentLevel);
    } else if (
        peek(lines).type === ParsedLineType.DICTIONARY_ITEM
    ) {
        result = collectIntoDictionary(lines, indentLevel);
    } else if (
        peek(lines).type === ParsedLineType.STRING_ITEM
    ) {
        result = lines.pop()!.value;
    } else {
        throwError(
            peek(lines).startIndex,
            peek(lines)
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
            throwError(line.startIndex, line);
        }

        let v = lines.pop()!.value;

        if (!v && peek(lines) && peek(lines).indent > line.indent) {
            v = collect(lines, peek(lines).indent);

            if (peek(lines) && peek(lines).indent > indentLevel) {
                throwError(
                    peek(lines).startIndex,
                    peek(lines)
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
            } else {
                throwError(
                    peek(lines).startIndex,
                    peek(lines)
                );
            }

            if (!value && peek(lines) && peek(lines).indent > indentLevel) {
                value = collect(lines, peek(lines).indent);

                if (peek(lines) && peek(lines).indent > indentLevel) {
                    throwError(
                        peek(lines).startIndex,
                        peek(lines)
                    );
                }
            }

            if (hasKey(result, key)) {
                throwError(keyLine.startIndex + keyLine.indent, keyLine);
            }

            setKey(result, key, value);
        } else {
            throwError(peek(lines).startIndex, peek(lines));
        }
    }

    return result;
}
