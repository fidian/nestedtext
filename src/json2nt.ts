#!/usr/bin/env node

import { run } from './cli.js';
import { dump } from './dump.js';
import { stripByteOrderMark } from './util.js';

run({
    name: 'json2nt',
    from: 'JSON',
    to: 'NestedText',
    // The final newline is added when the result is written.
    convert: (input) => dump(JSON.parse(stripByteOrderMark(input))).replace(/\n$/, '')
});
