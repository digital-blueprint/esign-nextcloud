import '@webcomponents/scoped-custom-element-registry';
import '@nextcloud/dialogs/style.css';
import '@dbp-toolkit/nextcloud/style.css';
import {mountNextcloudApp} from '@dbp-toolkit/nextcloud';
import {loadState} from '@nextcloud/initial-state';
import {generateFilePath} from '@nextcloud/router';
import {mdiFileSign} from '@mdi/js';
import {activities} from './activities.js';
import {APP_ID, t} from './nextcloud.js';

/** @type {Parameters<typeof mountNextcloudApp>[0]['config'] & {enableAnnotations: boolean}} */
const config = loadState(APP_ID, 'config');

void mountNextcloudApp({
    appId: APP_ID,
    shellTag: 'dbp-esign-nextcloud-shell',
    config,
    activities,
    fileDialogs: true,
    notifications: true,
    silentCheckSsoUrl: generateFilePath(APP_ID, 'js', 'silent-check-sso.html'),
    providerAttributes: config.enableAnnotations ? {'allow-annotating': ''} : {},
    labels: {
        activities: t('eSign activities'),
        loggedIn: t('Logged in to the eSign service'),
        login: t('Log in to the eSign service'),
        notConfigured: t('eSign is not configured yet'),
        setupInstructions: t(
            'An administrator needs to configure the eSign API and the login (Keycloak) settings first.',
        ),
        openSettings: t('Open the eSign settings'),
    },
    icon: mdiFileSign,
});
