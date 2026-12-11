import '@webcomponents/scoped-custom-element-registry';
import '@dbp-toolkit/nextcloud/style.css';
import {mountNextcloudApp} from '@dbp-toolkit/nextcloud';
import {loadState} from '@nextcloud/initial-state';
import {generateFilePath} from '@nextcloud/router';
import {mdiFileSign} from '@mdi/js';
import {activities} from './activities.js';
import {APP_ID, t} from './nextcloud.js';

/** @type {NonNullable<Parameters<typeof mountNextcloudApp>[0]['config']> & {enableAnnotations: boolean, standalone?: boolean, sessionAuth?: {'token': string}}} */
const config = loadState(APP_ID, 'config');
if (config.standalone && config.entryPointUrl) {
    config.entryPointUrl = new URL(config.entryPointUrl, location.origin).href;
}

await mountNextcloudApp({
    appId: APP_ID,
    shellTag: 'dbp-esign-nextcloud-shell',
    config,
    activities: config.standalone
        ? (await import('./standalone.js')).standaloneActivities(
              config.entryPointUrl ?? '',
              config.sessionAuth?.token ?? '',
          )
        : activities,
    fileDialogs: true,
    notifications: true,
    silentCheckSsoUrl: generateFilePath(APP_ID, 'js', 'silent-check-sso.html'),
    providerAttributes: config.enableAnnotations ? {'allow-annotating': ''} : {},
    labels: {
        activities: t('eSign activities'),
        loggedIn: t('Logged in to the eSign service'),
        login: t('Log in to the eSign service'),
        notConfigured: t('eSign is not configured yet'),
        setupInstructions: config.standalone
            ? t('An administrator needs to configure the standalone eSign backend.')
            : t(
                  'An administrator needs to configure the eSign API and the login (Keycloak) settings first.',
              ),
        openSettings: t('Open the eSign settings'),
    },
    icon: mdiFileSign,
});

if (config.sessionAuth) {
    const shell =
        /** @type {{sendSetPropertyEvent(name: string, value: object, sticky: boolean): void} | null} */ (
            /** @type {unknown} */ (document.querySelector('dbp-esign-nextcloud-shell'))
        );
    shell?.sendSetPropertyEvent('auth', config.sessionAuth, true);
}
