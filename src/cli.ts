import { readFile } from 'node:fs/promises';
import { text } from 'node:stream/consumers';
import { parseArgs } from 'node:util';

export interface Command {
    name: string;
    from: string;
    to: string;
    convert: (input: string) => string;
}

async function main(command: Command): Promise<string> {
    const { positionals, values } = parseArgs({
        allowPositionals: true,
        options: {
            help: { type: 'boolean', short: 'h' },
            version: { type: 'boolean' }
        }
    });

    if (values.help) {
        return `Usage: ${command.name} [file]

Converts ${command.from} to ${command.to} and writes it to standard output. Reads from
standard input when there is no file.

  -h, --help  Show this help
  --version   Show the version`;
    }

    if (values.version) {
        const url = new URL('../package.json', import.meta.url);

        return JSON.parse(await readFile(url, 'utf8')).version;
    }

    if (positionals.length > 1) {
        throw new Error('Only one file can be converted at a time');
    }

    return command.convert(
        positionals.length
            ? await readFile(positionals[0], 'utf8')
            : await text(process.stdin)
    );
}

export async function run(command: Command): Promise<void> {
    try {
        // Unlike process.stdout.write(), this ignores a closed pipe, such as
        // when piping to `head`.
        console.log(await main(command));
    } catch (err) {
        const error = err as Error;
        console.error(error.message);

        if (process.env.DEBUG) {
            console.error(error.stack);
        }

        process.exitCode = 1;
    }
}
