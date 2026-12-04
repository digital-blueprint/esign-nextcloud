import license from 'rollup-plugin-license';
import {assetPlugin, getResolveModules} from '@dbp-toolkit/dev-utils';
import {createRequire} from 'node:module';

const require = createRequire(import.meta.url);
const pkg = require('./package.json');
const appInfo = require('node:fs').readFileSync('./appinfo/info.xml', 'utf8');
const appVersion = appInfo.match(/<version>([^<]+)<\/version>/)?.[1] ?? '';

const watch = process.env.ROLLUP_WATCH === 'true';
const production = !watch;
// Nextcloud serves everything in "js/" of the app directory
const distDir = 'js';
const appId = 'esign';

const allowedLicenses = [
    '(MIT AND Zlib)',
    '(MIT OR GPL-3.0-or-later)',
    '(MPL-2.0 OR Apache-2.0)',
    '0BSD',
    'AGPL-3.0-or-later',
    'Apache-2.0',
    'BSD',
    'BSD-2-Clause',
    'BSD-3-Clause',
    'GPL-3.0-or-later',
    'ISC',
    'LGPL-2.1-or-later',
    'MIT',
    'MIT OR SEE LICENSE IN FEEL-FREE.md',
];

/**
 * Turns CSS imports (for example from @nextcloud/vue and @nextcloud/dialogs) into
 * JS modules that inject the styles into the document head when the module is loaded.
 * CSS files handled by the dbp url plugin (select2, tippy, ...) are resolved before this.
 *
 * @returns {import('rolldown').Plugin}
 */
function injectCssPlugin() {
    return {
        name: 'esign-inject-css',
        load: {
            filter: {id: /\.css$/},
            async handler(id) {
                const fs = await import('node:fs/promises');
                const css = await fs.readFile(id, 'utf8');
                return {
                    code: `const style = document.createElement('style');
style.dataset.esign = ${JSON.stringify(id.split('node_modules/').pop())};
style.textContent = ${JSON.stringify(css)};
document.head.append(style);
export default style;`,
                    moduleType: 'js',
                };
            },
        },
    };
}

export default (async () => {
    return {
        input: {
            'esign-main': 'src/esign-main.js',
            'esign-admin': 'src/esign-admin.js',
        },
        output: {
            dir: distDir,
            entryFileNames: '[name].mjs',
            chunkFileNames: 'shared/[name].[hash].mjs',
            format: 'esm',
            sourcemap: !production,
            minify: production,
            cleanDir: true,
        },
        resolve: {
            modules: getResolveModules(),
        },
        transform: {
            target: production ? ['chrome106', 'firefox110', 'safari16'] : 'esnext',
            define: {
                // Required by @nextcloud/vue (used by the Nextcloud file picker)
                appName: JSON.stringify(appId),
                appVersion: JSON.stringify(appVersion),
                'process.env.NODE_ENV': JSON.stringify(production ? 'production' : 'development'),
                __VUE_OPTIONS_API__: 'true',
                __VUE_PROD_DEVTOOLS__: 'false',
                __VUE_PROD_HYDRATION_MISMATCH_DETAILS__: 'false',
            },
        },
        treeshake: production,
        moduleTypes: {
            '.css': 'js', // work around rolldown handling the CSS import before the URL plugin can
        },
        onwarn: function (warning, warn) {
            if (
                warning.code === 'EVAL' &&
                (warning.id?.includes('pdf.js') || warning.id?.includes('pdfAnnotate.js'))
            ) {
                return;
            }
            warn(warning);
        },
        plugins: [
            await assetPlugin(pkg.name, distDir, {
                copyTargets: [
                    {
                        src: require.resolve('@dbp-toolkit/nextcloud/silent-check-sso.html'),
                        dest: distDir,
                    },
                ],
            }),
            injectCssPlugin(),
            production &&
                license({
                    thirdParty: {
                        output: `${distDir}/vendor.LICENSE.txt`,
                        allow(dependency) {
                            if (!allowedLicenses.includes(dependency.license)) {
                                throw new Error(
                                    `Unknown license for ${dependency.name}: ${dependency.license}`,
                                );
                            }
                            return true;
                        },
                    },
                }),
            watch && {
                name: 'log-rebuild',
                writeBundle() {
                    console.log(`\n[${new Date().toLocaleString()}] ${distDir} rebuilt\n`);
                },
            },
        ],
    };
})();
