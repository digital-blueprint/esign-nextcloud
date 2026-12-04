import {translate} from '@nextcloud/l10n';

export const APP_ID = 'esign';

/**
 * Translates an eSign-specific string using Nextcloud's app catalog.
 *
 * @param {string} text
 * @param {Record<string, string | number>} [vars]
 */
export function t(text, vars) {
    return translate(APP_ID, text, vars);
}
