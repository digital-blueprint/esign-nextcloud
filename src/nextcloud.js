import {getCurrentUser, getRequestToken} from '@nextcloud/auth';
import {translate, translatePlural} from '@nextcloud/l10n';
import {generateRemoteUrl} from '@nextcloud/router';

export const APP_ID = 'esign';

/**
 * Translates a string of this app using the Nextcloud translations (l10n/*.js)
 *
 * @param {string} text
 * @param {Record<string, string | number>} [vars]
 * @returns {string}
 */
export function t(text, vars) {
    return translate(APP_ID, text, vars);
}

/**
 * Translates a plural string of this app using the Nextcloud translations (l10n/*.js)
 *
 * @param {string} singular
 * @param {string} plural
 * @param {number} count
 * @param {Record<string, string | number>} [vars]
 * @returns {string}
 */
export function n(singular, plural, count, vars) {
    return translatePlural(APP_ID, singular, plural, count, vars);
}

/**
 * @param {string} path
 * @returns {string}
 */
function encodePath(path) {
    return path
        .split('/')
        .map((segment) => encodeURIComponent(segment))
        .join('/');
}

/**
 * @param {...string} parts
 * @returns {string}
 */
export function joinPath(...parts) {
    const joined = parts.join('/').replace(/\/+/g, '/');
    return joined.startsWith('/') ? joined : `/${joined}`;
}

/**
 * @param {Record<string, string>} [extra]
 * @returns {Record<string, string>}
 */
function davHeaders(extra = {}) {
    return {requesttoken: getRequestToken() ?? '', ...extra};
}

/**
 * Returns the WebDAV URL of a path in the files of the current user
 *
 * @param {string} path - Path relative to the user root, e.g. "/Documents/file.pdf"
 * @returns {string}
 */
export function getUserFileUrl(path) {
    const user = getCurrentUser();
    if (user === null) {
        throw new Error('No Nextcloud user is logged in');
    }
    return generateRemoteUrl(`dav/files/${encodeURIComponent(user.uid)}`) + encodePath(path);
}

/**
 * Downloads a file node selected in the Nextcloud file picker with the session of the current user
 *
 * @param {{source: string, encodedSource?: string, basename: string, mime?: string, mtime?: Date}} node
 * @returns {Promise<File>}
 */
export async function downloadNode(node) {
    const response = await fetch(node.encodedSource ?? node.source, {
        headers: davHeaders(),
        credentials: 'same-origin',
    });
    if (!response.ok) {
        throw new Error(`Downloading "${node.basename}" failed: ${response.status}`);
    }
    const blob = await response.blob();
    return new File([blob], node.basename, {
        type: node.mime || blob.type,
        lastModified: node.mtime?.getTime() ?? Date.now(),
    });
}

/**
 * Returns the names of all files and folders in a folder of the current user
 *
 * @param {string} directory - Folder path relative to the user root
 * @returns {Promise<Set<string>>}
 */
async function listNames(directory) {
    const response = await fetch(getUserFileUrl(directory), {
        method: 'PROPFIND',
        headers: davHeaders({Depth: '1', 'Content-Type': 'application/xml'}),
        body: '<?xml version="1.0"?><d:propfind xmlns:d="DAV:"><d:prop><d:resourcetype/></d:prop></d:propfind>',
        credentials: 'same-origin',
    });
    if (!response.ok) {
        throw new Error(`Listing "${directory}" failed: ${response.status}`);
    }
    const xml = new DOMParser().parseFromString(await response.text(), 'application/xml');
    const names = new Set();
    for (const href of xml.getElementsByTagNameNS('DAV:', 'href')) {
        const name = decodeURIComponent(href.textContent ?? '')
            .replace(/\/+$/, '')
            .split('/')
            .pop();
        if (name) {
            names.add(name);
        }
    }
    return names;
}

/**
 * Splits "document.signed.pdf" into ["document.signed", ".pdf"]
 *
 * @param {string} name
 * @returns {[string, string]}
 */
export function splitExtension(name) {
    const index = name.lastIndexOf('.');
    if (index <= 0) {
        return [name, ''];
    }
    return [name.slice(0, index), name.slice(index)];
}

/**
 * Returns a file name that doesn't exist yet by adding a " (2)", " (3)", ... suffix
 *
 * @param {string} name
 * @param {Set<string>} existingNames
 * @returns {string}
 */
export function getUniqueName(name, existingNames) {
    const [base, extension] = splitExtension(name);
    let candidate = name;
    for (let counter = 2; existingNames.has(candidate); counter++) {
        candidate = `${base} (${counter})${extension}`;
    }
    return candidate;
}

/**
 * Uploads files into a folder of the current user. Existing files are never overwritten,
 * instead a " (2)", " (3)", ... suffix is added to the file name.
 *
 * @param {string} directory - Folder path relative to the user root
 * @param {File[]} files
 * @returns {Promise<string[]>} The paths of the uploaded files
 */
export async function uploadFiles(directory, files) {
    const existingNames = await listNames(directory);
    const paths = [];
    for (const file of files) {
        const name = getUniqueName(file.name, existingNames);
        existingNames.add(name);
        const path = joinPath(directory, name);
        const response = await fetch(getUserFileUrl(path), {
            method: 'PUT',
            headers: davHeaders({'Content-Type': file.type || 'application/octet-stream'}),
            body: file,
            credentials: 'same-origin',
        });
        if (!response.ok) {
            throw new Error(`Uploading "${name}" failed: ${response.status}`);
        }
        paths.push(path);
    }
    return paths;
}
