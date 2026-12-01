import {mdiCheckDecagramOutline, mdiDomain, mdiDraw} from '@mdi/js';
import qualifiedMetadata from '@digital-blueprint/esign-app/src/dbp-qualified-signature-pdf-upload.metadata.json';
import officialMetadata from '@digital-blueprint/esign-app/src/dbp-official-signature-pdf-upload.metadata.json';
import verificationMetadata from '@digital-blueprint/esign-app/src/dbp-signature-verification.metadata.json';

/**
 * @typedef {object} ActivityMetadata
 * @property {string} element - Custom element tag name of the activity
 * @property {string} routing_name - URL path segment of the activity
 * @property {Record<string, string>} name - Translated names
 * @property {Record<string, string>} short_name - Translated short names
 * @property {Record<string, string>} description - Translated descriptions
 * @property {string} [subscribe] - Provider properties the activity subscribes to
 */

/**
 * @typedef {object} Activity
 * @property {ActivityMetadata} metadata - Metadata shipped with the eSign app
 * @property {string} icon - SVG path of the navigation icon (Material Design Icons)
 * @property {() => Promise<unknown>} load - Loads and registers the custom element
 */

/**
 * All activities of the eSign app in the order they are shown in the navigation.
 *
 * @type {Activity[]}
 */
export const activities = [
    {
        metadata: qualifiedMetadata,
        icon: mdiDraw,
        load: () =>
            import('@digital-blueprint/esign-app/src/dbp-qualified-signature-pdf-upload.js'),
    },
    {
        metadata: officialMetadata,
        icon: mdiDomain,
        load: () => import('@digital-blueprint/esign-app/src/dbp-official-signature-pdf-upload.js'),
    },
    {
        metadata: verificationMetadata,
        icon: mdiCheckDecagramOutline,
        load: () => import('@digital-blueprint/esign-app/src/dbp-signature-verification.js'),
    },
];

/**
 * Returns the translated metadata text for the given language, falling back to English.
 *
 * @param {ActivityMetadata} metadata
 * @param {'name' | 'short_name' | 'description'} key
 * @param {string} lang
 * @returns {string}
 */
export function getMetadataText(metadata, key, lang) {
    const texts = metadata[key] ?? {};
    return texts[lang] ?? texts.en ?? '';
}
