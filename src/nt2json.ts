#!/usr/bin/env node

import { run } from './cli.js';
import { load } from './load.js';

run({
    name: 'nt2json',
    from: 'NestedText',
    to: 'JSON',
    convert: (input) => JSON.stringify(load(input), null, 4)
});
