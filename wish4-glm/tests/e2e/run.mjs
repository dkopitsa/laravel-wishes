import { randomBytes } from 'node:crypto';
import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';

import { Tab } from './client.mjs';
import { OWNER, FRIEND, scenarios } from './scenarios.mjs';

const HOST = '127.0.0.1';
const KEY = 'e2e-key';

/**
 * Сквозная проверка на настоящих процессах: сервер, Reverb и файл SQLite поднимаются во временной
 * папке на свободных портах, а сценарии ходят в них по HTTP и WebSocket: `npm run test:e2e`.
 */
function freePort() {
    return new Promise((resolve, reject) => {
        const probe = createServer();

        probe.once('error', reject);
        probe.listen(0, HOST, () => {
            const { port } = probe.address();

            probe.close(() => resolve(port));
        });
    });
}

function start(command, env, log) {
    const child = spawn('cargo', ['run', '--quiet', '--', ...command], { env, stdio: ['ignore', 'pipe', 'pipe'] });

    for (const stream of [child.stdout, child.stderr]) {
        stream.on('data', (chunk) => log.push(chunk));
    }

    return child;
}

async function run(command, env, log) {
    const child = start(command, env, log);

    await new Promise((resolve, reject) => {
        child.once('error', reject);
        child.once('exit', (code) => (code === 0 ? resolve() : reject(new Error(`${command.join(' ')}: код ${code}`))));
    });
}

async function waitFor(check, message) {
    const deadline = Date.now() + 60_000;

    while (Date.now() < deadline) {
        if (await check()) {
            return;
        }

        await delay(200);
    }

    throw new Error(message);
}

async function main() {
    const [port, reverbPort] = await Promise.all([freePort(), freePort()]);
    const directory = mkdtempSync(join(tmpdir(), 'wishlist-e2e-'));
    const app = `http://${HOST}:${port}`;
    const reverb = `ws://${HOST}:${reverbPort}`;
    const env = {
        ...process.env,
        APP_DEBUG: 'false',
        APP_ENV: 'local',
        APP_KEY: `base64:${randomBytes(32).toString('base64')}`,
        APP_URL: app,
        BCRYPT_ROUNDS: '4',
        BROADCAST_CONNECTION: 'reverb',
        DATABASE_URL: `sqlite://${join(directory, 'e2e.sqlite')}?mode=rwc&journal_mode=wal&busy_timeout=10000`,
        QUEUE_CONNECTION: 'sync',
        REVERB_APP_ID: 'e2e-app',
        REVERB_APP_KEY: KEY,
        REVERB_APP_SECRET: 'e2e-secret',
        REVERB_HOST: HOST,
        REVERB_PORT: String(reverbPort),
        REVERB_SCHEME: 'http',
        REVERB_SERVER_HOST: HOST,
        REVERB_SERVER_PORT: String(reverbPort),
        SERVER_PORT: String(port),
    };
    const log = [];
    const children = [];
    let failed = null;

    try {
        await run(['migrate'], env, log);
        await run(['db:seed'], env, log);
        children.push(start([], env, log), start(['reverb:start'], env, log));
        await waitFor(
            async () => {
                try {
                    return (await fetch(`${app}/up`)).ok;
                } catch {
                    return false;
                }
            },
            'сервер не ответил на /up за 60 секунд',
        );

        const context = {
            app,
            reverb,
            key: KEY,
            owner: new Tab(app, reverb, KEY),
            friend: new Tab(app, reverb, KEY),
            pages: null,
        };

        await context.owner.login(OWNER);
        await context.friend.login(FRIEND);

        for (const scenario of scenarios) {
            const started = performance.now();

            await scenario.run(context);
            console.log(`  ok  ${scenario.name} (${Math.round(performance.now() - started)} мс)`);
        }

        context.owner.close();
        context.friend.close();
    } catch (error) {
        failed = error;
    } finally {
        for (const child of children) {
            child.kill('SIGTERM');
        }

        await delay(500);
        rmSync(directory, { recursive: true, force: true });
    }

    if (failed) {
        console.error(`  FAIL ${failed.message ?? failed}`);

        if (failed.scenario) {
            console.error(`  в сценарии «${failed.scenario}»`);
        }

        console.error('\nПоследние строки журнала процессов:\n' + Buffer.concat(log).toString().split('\n').slice(-30).join('\n'));
        process.exit(1);
    }

    console.log(`\n${scenarios.length} сценариев прошли`);
}

main();
