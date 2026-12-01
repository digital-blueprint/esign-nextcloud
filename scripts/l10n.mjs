#!/usr/bin/env node
/**
 * Maintains the Nextcloud translations of the app.
 *
 * l10n/de.json is the only file that is edited by hand. This script
 * - checks that every string used with t()/n() in src/ and $l->t() in PHP is translated
 * - generates l10n/de.js and the l10n/de_DE.{js,json} copies for the formal German language
 *
 * Usage: node scripts/l10n.mjs [--check]
 */
import fs from 'node:fs';
import path from 'node:path';

const ROOT = path.resolve(import.meta.dirname, '..');
const APP_ID = 'esign';
const SOURCE = 'de';
const COPIES = ['de_DE'];
const check = process.argv.includes('--check');

/**
 * @param {string} dir
 * @param {RegExp} pattern
 * @returns {string[]}
 */
function listFiles(dir, pattern) {
    return fs
        .readdirSync(path.join(ROOT, dir), {recursive: true, withFileTypes: true})
        .filter((entry) => entry.isFile() && pattern.test(entry.name))
        .map((entry) => path.join(entry.parentPath, entry.name));
}

/**
 * @param {string} quoted
 * @returns {string}
 */
function unquote(quoted) {
    return quoted.slice(1, -1).replace(/\\(['"\\])/g, '$1');
}

const string = String.raw`('(?:[^'\\]|\\.)*'|"(?:[^"\\]|\\.)*")`;
const ws = String.raw`\s*`;

/** @returns {Set<string>} */
function collectKeys() {
    const keys = new Set();
    for (const file of listFiles('src', /\.js$/)) {
        const code = fs.readFileSync(file, 'utf8');
        for (const match of code.matchAll(new RegExp(String.raw`\bt\(${ws}${string}`, 'g'))) {
            keys.add(unquote(match[1]));
        }
        for (const match of code.matchAll(
            new RegExp(String.raw`\bn\(${ws}${string}${ws},${ws}${string}`, 'g'),
        )) {
            keys.add(`_${unquote(match[1])}_::_${unquote(match[2])}_`);
        }
    }
    for (const file of [...listFiles('lib', /\.php$/), ...listFiles('templates', /\.php$/)]) {
        const code = fs.readFileSync(file, 'utf8');
        for (const match of code.matchAll(new RegExp(String.raw`->t\(${ws}${string}`, 'g'))) {
            keys.add(unquote(match[1]));
        }
    }
    return keys;
}

const sourceFile = path.join(ROOT, 'l10n', `${SOURCE}.json`);
const {translations, pluralForm} = JSON.parse(fs.readFileSync(sourceFile, 'utf8'));

const used = collectKeys();
const missing = [...used].filter((key) => !(key in translations));
const unused = Object.keys(translations).filter((key) => !used.has(key));

for (const key of missing) {
    console.error(`Missing translation in l10n/${SOURCE}.json: ${JSON.stringify(key)}`);
}
for (const key of unused) {
    console.error(`Unused translation in l10n/${SOURCE}.json: ${JSON.stringify(key)}`);
}

const json = JSON.stringify({translations, pluralForm}, null, 4) + '\n';
const js =
    `OC.L10N.register(\n    ${JSON.stringify(APP_ID)},\n    ` +
    JSON.stringify(translations, null, 4).replace(/\n/g, '\n    ') +
    `,\n    ${JSON.stringify(pluralForm)}\n);\n`;

/** @type {Record<string, string>} */
const outputs = {[`${SOURCE}.js`]: js};
for (const language of COPIES) {
    outputs[`${language}.json`] = json;
    outputs[`${language}.js`] = js;
}

let outdated = false;
for (const [name, content] of Object.entries(outputs)) {
    const file = path.join(ROOT, 'l10n', name);
    const current = fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : null;
    if (current === content) {
        continue;
    }
    if (check) {
        console.error(`l10n/${name} is outdated, run "just l10n"`);
        outdated = true;
    } else {
        fs.writeFileSync(file, content);
        console.log(`Generated l10n/${name}`);
    }
}

if (missing.length > 0 || unused.length > 0 || outdated) {
    process.exit(1);
}
