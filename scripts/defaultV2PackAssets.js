import { strFromU8, strToU8, unzipSync } from 'fflate';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';

const root = new URL('../src/v2/data/', import.meta.url);
const prefix = 'v2-pack/';
const imagePath = /^images\/[a-zA-Z0-9_-]+\.(png|jpe?g|webp)$/;
const mimeTypes = {
    png: 'image/png',
    jpg: 'image/jpeg',
    jpeg: 'image/jpeg',
    webp: 'image/webp',
    json: 'application/json',
};

function readAssets() {
    const archive = Buffer.concat(
        [1, 2].map((part) =>
            readFileSync(new URL(`default-map-pack.zip.${part}`, root)),
        ),
    );
    const metadata = unzipSync(archive, {
        filter: (file) => file.name === 'pack.json',
    });
    const pack = JSON.parse(strFromU8(metadata['pack.json']));
    const paths = new Set(pack.maps.map((map) => map.image));
    const images = unzipSync(archive, {
        filter: (file) => paths.has(file.name),
    });
    const assets = new Map();
    const urls = {};
    for (const path of paths) {
        if (typeof path !== 'string' || !imagePath.test(path) || !images[path])
            throw new Error(`Invalid bundled map image: ${path}`);
        const bytes = images[path];
        const hash = createHash('sha256').update(bytes).digest('hex');
        const name = `images/${hash}.${path.split('.').at(-1)}`;
        assets.set(name, bytes);
        urls[path] = name;
    }
    assets.set('pack.json', strToU8(JSON.stringify({ pack, images: urls })));
    return assets;
}

export default function defaultV2PackAssets() {
    return {
        name: 'default-v2-pack-assets',
        generateBundle() {
            for (const [name, source] of readAssets()) {
                this.emitFile({
                    type: 'asset',
                    fileName: prefix + name,
                    source,
                });
            }
        },
        configureServer(server) {
            let assets;
            server.middlewares.use('/' + prefix, (request, response, next) => {
                const name = request.url?.split('?')[0].replace(/^\//, '');
                if (!name || (name !== 'pack.json' && !imagePath.test(name)))
                    return next();
                assets ??= readAssets();
                const bytes = assets.get(name);
                if (!bytes) {
                    response.statusCode = 404;
                    response.end();
                    return;
                }
                response.setHeader(
                    'Content-Type',
                    mimeTypes[name.split('.').at(-1)],
                );
                response.setHeader(
                    'Cache-Control',
                    name === 'pack.json'
                        ? 'no-cache'
                        : 'public, max-age=31536000, immutable',
                );
                response.end(bytes);
            });
        },
    };
}
