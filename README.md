# NestedText

Parse and write [NestedText], a human-friendly data format. It is similar to YAML and JSON, but without the ambiguity and quoting. All values are strings, lists, or dictionaries.

```
Katheryn McDaniel:
    position: president
    address:
        > 138 Almond Street
        > Topeka, Kansas 20697
    phone:
        cell: 1-210-555-5297
        home: 1-210-555-8470
            # Katheryn prefers that we always call her on her cell phone.
    email: KateMcD@aol.com
    additional roles:
        - board member
```

This is a native JavaScript implementation, under 10 KB minified. It is tested against the [official test suite](https://github.com/KenKundert/nestedtext_tests) for NestedText 3.8.


## Install

```sh
npm install nestedtext
```

```js
// Modules
import { dump, load } from 'nestedtext';

// CommonJS, Node.js 22.12 or newer
const { dump, load } = require('nestedtext');
```

```html
<!-- Browser, loaded as window.NestedText -->
<script src="https://unpkg.com/nestedtext"></script>

<!-- Browser, loaded as a module -->
<script type="module">
import { dump, load } from 'https://unpkg.com/nestedtext/dist/nestedtext.min.mjs';
</script>
```


## API

```js
load('name: Katheryn\nroles:\n    - president');
// { name: 'Katheryn', roles: ['president'] }

dump({ name: 'Katheryn', roles: ['president'] });
// 'name: Katheryn\nroles:\n    - president\n'
```


### `load(input: string)`

Converts [NestedText] to strings, arrays, and objects. Returns `null` when there is no data. Invalid input throws an `Error` with `lineno` and `colno` properties, which start at zero. `colno` can be `null`.


### `loadMin(input: string)`

The same for [Minimal NestedText](https://nestedtext.org/en/stable/minimal-nestedtext.html), which has no inline values and no multiline keys. The code is smaller because error messages have only the line and column.


### `dump(value, options?)`

Converts strings, arrays, and objects to NestedText. Any other type of value throws an `Error` whose `culprit` property is the key or value that failed. Newlines in strings are always read back as `\n`.

* `indent`: One or more spaces. Defaults to four spaces.
* `newline`: Defaults to `\n`.


## Commands

`nt2json` converts [NestedText] to JSON and `json2nt` converts JSON to [NestedText]. They read a file or standard input, and write to standard output.

```sh
npm install --global nestedtext

nt2json config.nt > config.json
json2nt config.json > config.nt
curl https://example.com/data.json | json2nt

# Without installing
npx --package nestedtext nt2json config.nt
```

JSON for `json2nt` can have only strings, arrays, and objects. Errors are written to standard error, with an exit status of 1. The Python package `nestedtextto` has commands with the same names.


## Development

```sh
git clone --recurse-submodules https://github.com/fidian/nestedtext.git
npm install
npm test
npm run build
```


## License

[MIT](LICENSE)


[NestedText]: https://nestedtext.org/
