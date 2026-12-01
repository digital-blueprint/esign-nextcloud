import '@webcomponents/scoped-custom-element-registry';
import '@nextcloud/dialogs/style.css';
import {loadState} from '@nextcloud/initial-state';
import * as commonUtils from '@dbp-toolkit/common/utils';
import {AuthKeycloak} from '@dbp-toolkit/auth';
import {installNotificationBridge} from './notifications.js';
import {APP_ID} from './nextcloud.js';
import {EsignNextcloudShell} from './shell.js';

const SHELL_TAG = 'dbp-esign-nextcloud-shell';

/** @type {import('./shell.js').ShellConfig & {enableAnnotations: boolean}} */
const config = loadState(APP_ID, 'config');

installNotificationBridge();

const shell = document.querySelector(SHELL_TAG);
if (shell !== null) {
    // The provider root reads its initial values from its attributes when it gets connected,
    // so they need to be in place before the custom element gets defined.
    shell.setAttribute('lang', config.lang);
    shell.setAttribute('entry-point-url', config.entryPointUrl);
    // "nextcloud" (webapppassword based picker) is replaced by the native Nextcloud picker
    shell.setAttribute('file-handling-enabled-targets', 'local');
    if (config.enableAnnotations) {
        shell.setAttribute('allow-annotating', '');
    }
    /** @type {EsignNextcloudShell} */ (/** @type {unknown} */ (shell)).config = config;
}

commonUtils.defineCustomElement(
    'dbp-auth-keycloak',
    /** @type {CustomElementConstructor} */ (/** @type {unknown} */ (AuthKeycloak)),
);
commonUtils.defineCustomElement(SHELL_TAG, EsignNextcloudShell);
