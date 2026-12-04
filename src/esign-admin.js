import '@nextcloud/dialogs/style.css';
import {getRequestToken} from '@nextcloud/auth';
import {showError, showSuccess} from '@nextcloud/dialogs/toast';
import {loadState} from '@nextcloud/initial-state';
import {getLanguage} from '@nextcloud/l10n';
import {generateUrl} from '@nextcloud/router';
import {getMetadataText} from '@dbp-toolkit/nextcloud';
import {activities} from './activities.js';
import {APP_ID, t} from './nextcloud.js';

/**
 * @typedef {object} AdminSettings
 * @property {string} entryPointUrl
 * @property {string} keycloakUrl
 * @property {string} keycloakRealm
 * @property {string} keycloakClientId
 * @property {string[]} frameOrigins
 * @property {boolean} enableAnnotations
 * @property {string[]} hiddenActivities
 */

const TEXT_FIELDS = /** @type {const} */ ([
    'entryPointUrl',
    'keycloakUrl',
    'keycloakRealm',
    'keycloakClientId',
]);

/**
 * @param {HTMLElement} container
 * @param {string[]} hiddenActivities
 */
function renderActivityCheckboxes(container, hiddenActivities) {
    const lang = getLanguage().toLowerCase().startsWith('de') ? 'de' : 'en';
    for (const activity of activities) {
        const routingName = activity.metadata.routing_name;
        const id = `esign-activity-${routingName}`;

        const wrapper = document.createElement('div');
        const checkbox = document.createElement('input');
        checkbox.type = 'checkbox';
        checkbox.className = 'checkbox';
        checkbox.id = id;
        checkbox.value = routingName;
        checkbox.checked = !hiddenActivities.includes(routingName);
        checkbox.dataset.activity = routingName;

        const label = document.createElement('label');
        label.htmlFor = id;
        label.textContent = getMetadataText(activity.metadata, 'short_name', lang);

        wrapper.append(checkbox, label);
        container.append(wrapper);
    }
}

/**
 * @param {HTMLFormElement} form
 * @returns {AdminSettings}
 */
function readForm(form) {
    const value = (/** @type {string} */ name) =>
        /** @type {HTMLInputElement} */ (form.elements.namedItem(name)).value.trim();

    return {
        entryPointUrl: value('entryPointUrl'),
        keycloakUrl: value('keycloakUrl'),
        keycloakRealm: value('keycloakRealm'),
        keycloakClientId: value('keycloakClientId'),
        frameOrigins: value('frameOrigins')
            .split(/[\s,]+/)
            .map((origin) => origin.trim())
            .filter(Boolean),
        enableAnnotations: /** @type {HTMLInputElement} */ (
            form.elements.namedItem('enableAnnotations')
        ).checked,
        hiddenActivities: [...form.querySelectorAll('input[data-activity]:not(:checked)')].map(
            (input) => /** @type {HTMLInputElement} */ (input).value,
        ),
    };
}

/**
 * @param {HTMLFormElement} form
 * @param {AdminSettings} settings
 */
function fillForm(form, settings) {
    for (const name of TEXT_FIELDS) {
        /** @type {HTMLInputElement} */ (form.elements.namedItem(name)).value = settings[name];
    }
    /** @type {HTMLTextAreaElement} */ (form.elements.namedItem('frameOrigins')).value =
        settings.frameOrigins.join('\n');
    /** @type {HTMLInputElement} */ (form.elements.namedItem('enableAnnotations')).checked =
        settings.enableAnnotations;
}

/**
 * @param {HTMLFormElement} form
 */
async function save(form) {
    const button = /** @type {HTMLButtonElement} */ (form.querySelector('button[type=submit]'));
    button.disabled = true;
    try {
        const response = await fetch(generateUrl(`/apps/${APP_ID}/admin`), {
            method: 'PUT',
            headers: {
                'Content-Type': 'application/json',
                requesttoken: getRequestToken() ?? '',
            },
            body: JSON.stringify(readForm(form)),
        });
        const data = await response.json().catch(() => ({}));
        if (!response.ok) {
            showError(data.message || t('The settings could not be saved'));
            return;
        }
        fillForm(form, data);
        showSuccess(t('Settings saved'));
    } catch (error) {
        console.error(error);
        showError(t('The settings could not be saved'));
    } finally {
        button.disabled = false;
    }
}

function init() {
    const form = /** @type {HTMLFormElement | null} */ (
        document.getElementById('esign-admin-form')
    );
    if (form === null) {
        return;
    }
    /** @type {AdminSettings} */
    const settings = loadState(APP_ID, 'admin-settings');
    renderActivityCheckboxes(
        /** @type {HTMLElement} */ (form.querySelector('#esign-activities')),
        settings.hiddenActivities,
    );
    fillForm(form, settings);
    form.addEventListener('submit', (event) => {
        event.preventDefault();
        void save(form);
    });
}

if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
} else {
    init();
}
