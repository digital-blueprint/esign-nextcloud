import {html, nothing} from 'lit';
import {classMap} from 'lit/directives/class-map.js';
import {mdiAccountCircleOutline, mdiCogOutline, mdiFileSign, mdiLogin, mdiMenu} from '@mdi/js';
import DBPLitElement from '@dbp-toolkit/common/dbp-lit-element';
import {LoginStatus} from '@dbp-toolkit/auth/src/util.js';
import {generateUrl} from '@nextcloud/router';
import {activities, getMetadataText} from './activities.js';
import {APP_ID, t} from './nextcloud.js';

/** @type {Promise<void> | null} */
let fileHandlingInstalled = null;

/**
 * Replaces the toolkit file dialogs with the Nextcloud file picker. This is loaded lazily together
 * with the first activity, because the toolkit file handling is only needed by the activities.
 *
 * @returns {Promise<void>}
 */
function installFileHandling() {
    fileHandlingInstalled ??= import('./file-handling.js').then((module) =>
        module.installNextcloudFileHandling(),
    );
    return fileHandlingInstalled;
}

/**
 * @typedef {object} KeycloakConfig
 * @property {string} url
 * @property {string} realm
 * @property {string} clientId
 */

/**
 * @typedef {object} ShellConfig
 * @property {string} lang - Language of the activities ("de" or "en")
 * @property {string} entryPointUrl - URL of the eSign API (Relay API server)
 * @property {KeycloakConfig | null} keycloak - Keycloak configuration, null if not configured
 * @property {string[]} hiddenActivities - Routing names of the activities to hide
 * @property {boolean} configured - Whether the app is fully configured
 * @property {string | null} adminSettingsUrl - URL of the admin settings (only set for admins)
 */

/**
 * @param {string} path
 * @param {string} [label]
 */
const icon = (path, label) => html`
    <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden=${label ? nothing : 'true'}>
        ${
            label
                ? html`
                      <title>${label}</title>
                  `
                : nothing
        }
        <path d=${path}></path>
    </svg>
`;

/**
 * The Nextcloud app shell for the eSign activities.
 *
 * It is the dbp provider root for the activities (lang, entry-point-url, auth, ...), handles the
 * Keycloak login, the navigation and the routing. It renders into the light DOM, so the Nextcloud
 * styles for #app-navigation and #app-content apply.
 */
export class EsignNextcloudShell extends DBPLitElement {
    constructor() {
        super();
        this.providerRoot = true;
        /** @type {ShellConfig} */
        this.config = {
            lang: 'en',
            entryPointUrl: '',
            keycloak: null,
            hiddenActivities: [],
            configured: false,
            adminSettingsUrl: null,
        };
        this.lang = 'en';
        /** @type {Record<string, unknown> | null} */
        this.auth = null;
        this._activeRoute = '';
        /** @type {HTMLElement | null} */
        this._activityElement = null;
        this._activityLoadFailed = false;
        this._navigationOpen = false;
        this._switchCounter = 0;
        this._originalTitle = document.title;
        this._onPopState = () => this._showRoute(this._getRouteFromLocation());
        this._onShowActivity = (/** @type {CustomEvent} */ event) => {
            if (event.detail?.name) {
                this._navigate(event.detail.name);
            }
        };
    }

    static get properties() {
        return {
            ...super.properties,
            config: {type: Object, attribute: false},
            lang: {type: String},
            auth: {type: Object},
            _activeRoute: {state: true},
            _activityElement: {state: true},
            _activityLoadFailed: {state: true},
            _navigationOpen: {state: true},
        };
    }

    createRenderRoot() {
        // Render into the light DOM, so the Nextcloud app layout styles apply.
        // Remove the server rendered loading placeholder first.
        this.replaceChildren();
        return this;
    }

    connectedCallback() {
        super.connectedCallback();
        window.addEventListener('popstate', this._onPopState);
        this.addEventListener('dbp-show-activity', this._onShowActivity);
        this._showRoute(this._getRouteFromLocation(), true);
    }

    disconnectedCallback() {
        window.removeEventListener('popstate', this._onPopState);
        this.removeEventListener('dbp-show-activity', this._onShowActivity);
        super.disconnectedCallback();
    }

    get visibleActivities() {
        return activities.filter(
            (activity) => !this.config.hiddenActivities.includes(activity.metadata.routing_name),
        );
    }

    /**
     * @param {string} routingName
     * @returns {string}
     */
    _getRouteUrl(routingName) {
        return generateUrl(`/apps/${APP_ID}/{activity}`, {activity: routingName});
    }

    /**
     * @returns {string}
     */
    _getRouteFromLocation() {
        const match = window.location.pathname.match(new RegExp(`/apps/${APP_ID}/([^/]+)`));
        return match ? decodeURIComponent(match[1]) : '';
    }

    /**
     * @param {string} routingName
     */
    _navigate(routingName) {
        this._navigationOpen = false;
        if (routingName === this._activeRoute) {
            return;
        }
        window.history.pushState({}, '', this._getRouteUrl(routingName));
        this._showRoute(routingName);
    }

    /**
     * @param {string} routingName
     * @param {boolean} [initial]
     */
    _showRoute(routingName, initial = false) {
        const visible = this.visibleActivities;
        let activity = visible.find((entry) => entry.metadata.routing_name === routingName);
        if (activity === undefined) {
            activity = visible[0];
            if (activity === undefined) {
                return;
            }
            // Keep the Keycloak login callback parameters in the URL, keycloak-js still needs them
            window.history.replaceState(
                window.history.state,
                '',
                this._getRouteUrl(activity.metadata.routing_name) +
                    (initial ? window.location.search + window.location.hash : ''),
            );
        }
        void this._activate(activity);
    }

    /**
     * @param {import('./activities.js').Activity} activity
     */
    async _activate(activity) {
        const metadata = activity.metadata;
        if (this._activeRoute === metadata.routing_name && this._activityElement !== null) {
            return;
        }
        const switchId = ++this._switchCounter;
        this._activeRoute = metadata.routing_name;
        this._activityElement = null;
        this._activityLoadFailed = false;
        document.title = `${getMetadataText(metadata, 'short_name', this.lang)} - ${this._originalTitle}`;

        try {
            await Promise.all([activity.load(), installFileHandling()]);
            await customElements.whenDefined(metadata.element);
        } catch (error) {
            console.error(`Loading activity "${metadata.element}" failed`, error);
            if (switchId === this._switchCounter) {
                this._activityLoadFailed = true;
            }
            return;
        }

        if (switchId !== this._switchCounter) {
            return;
        }

        const element = document.createElement(metadata.element);
        if (metadata.subscribe) {
            element.setAttribute('subscribe', metadata.subscribe);
        }
        this._activityElement = element;
    }

    _requestLogin() {
        this.sendSetPropertyEvent('requested-login-status', LoginStatus.LOGGED_IN, true);
    }

    _renderAuth() {
        const keycloak = this.config.keycloak;
        if (!keycloak) {
            return nothing;
        }
        return html`
            <dbp-auth-keycloak
                subscribe="requested-login-status"
                lang=${this.lang}
                entry-point-url=${this.config.entryPointUrl}
                url=${keycloak.url}
                realm=${keycloak.realm}
                client-id=${keycloak.clientId}
                silent-check-sso-redirect-uri=${
                    new URL('silent-check-sso.html', import.meta.url).href
                }
                try-login></dbp-auth-keycloak>
        `;
    }

    _renderLoginStatus() {
        if (!this.config.keycloak) {
            return nothing;
        }
        const status = this.auth?.['login-status'];
        if (status === LoginStatus.LOGGED_IN) {
            const fullName = this.auth?.['user-full-name'];
            const name = typeof fullName === 'string' ? fullName : '';
            return html`
                <div class="esign-login-status" title=${t('Logged in to the eSign service')}>
                    <span class="esign-navigation__icon">${icon(mdiAccountCircleOutline)}</span>
                    <span class="esign-navigation__name">${name || t('Logged in')}</span>
                </div>
            `;
        }
        if (status === LoginStatus.LOGGED_OUT) {
            return html`
                <button type="button" class="esign-login-button" @click=${this._requestLogin}>
                    <span class="esign-navigation__icon">${icon(mdiLogin)}</span>
                    <span class="esign-navigation__name">${t('Log in to the eSign service')}</span>
                </button>
            `;
        }
        return html`
            <div class="esign-login-status esign-login-status--pending">
                <span class="esign-navigation__icon">
                    <span class="icon-loading-small"></span>
                </span>
                <span class="esign-navigation__name">${t('Checking login …')}</span>
            </div>
        `;
    }

    _renderNavigation() {
        return html`
            <div
                id="app-navigation"
                class=${classMap({
                    'esign-navigation': true,
                    'esign-navigation--open': this._navigationOpen,
                })}>
                <nav aria-label=${t('eSign activities')}>
                    <ul class="esign-navigation__list">
                        ${this.visibleActivities.map((activity) => {
                            const metadata = activity.metadata;
                            const active = metadata.routing_name === this._activeRoute;
                            return html`
                                <li>
                                    <a
                                        href=${this._getRouteUrl(metadata.routing_name)}
                                        class=${classMap({active})}
                                        aria-current=${active ? 'page' : nothing}
                                        title=${getMetadataText(metadata, 'description', this.lang)}
                                        @click=${(/** @type {MouseEvent} */ event) => {
                                            if (event.ctrlKey || event.metaKey || event.shiftKey) {
                                                return;
                                            }
                                            event.preventDefault();
                                            this._navigate(metadata.routing_name);
                                        }}>
                                        <span class="esign-navigation__icon">
                                            ${icon(activity.icon)}
                                        </span>
                                        <span class="esign-navigation__name">
                                            ${getMetadataText(metadata, 'short_name', this.lang)}
                                        </span>
                                    </a>
                                </li>
                            `;
                        })}
                    </ul>
                </nav>
                <div class="esign-navigation__footer">${this._renderLoginStatus()}</div>
            </div>
        `;
    }

    _renderNotConfigured() {
        return html`
            <div class="esign-empty-content">
                <span class="esign-empty-content__icon">${icon(mdiFileSign)}</span>
                <h2>${t('eSign is not configured yet')}</h2>
                <p>
                    ${t(
                        'An administrator needs to configure the eSign API and the login (Keycloak) settings first.',
                    )}
                </p>
                ${
                    this.config.adminSettingsUrl
                        ? html`
                              <a class="button primary" href=${this.config.adminSettingsUrl}>
                                  ${icon(mdiCogOutline)} ${t('Open the eSign settings')}
                              </a>
                          `
                        : nothing
                }
            </div>
        `;
    }

    _renderActivity() {
        if (this._activityLoadFailed) {
            return html`
                <div class="esign-empty-content">
                    <span class="esign-empty-content__icon">${icon(mdiFileSign)}</span>
                    <h2>${t('The activity could not be loaded')}</h2>
                    <p>${t('Please reload the page. The app might have been updated.')}</p>
                </div>
            `;
        }
        if (this._activityElement === null) {
            return html`
                <div class="esign-loading"><span class="icon-loading"></span></div>
            `;
        }
        return html`
            <div class="esign-activity">${this._activityElement}</div>
        `;
    }

    render() {
        const active = activities.find(
            (activity) => activity.metadata.routing_name === this._activeRoute,
        );
        return html`
            ${this._renderAuth()} ${this._renderNavigation()}
            <main id="app-content" class="esign-content">
                <div class="esign-content__header">
                    <button
                        type="button"
                        class="esign-navigation-toggle"
                        aria-label=${t('Open navigation')}
                        aria-expanded=${String(this._navigationOpen)}
                        aria-controls="app-navigation"
                        @click=${() => {
                            this._navigationOpen = !this._navigationOpen;
                        }}>
                        ${icon(mdiMenu)}
                    </button>
                    ${
                        active
                            ? html`
                                  <div>
                                      <h2 class="esign-content__title">
                                          ${getMetadataText(active.metadata, 'short_name', this.lang)}
                                      </h2>
                                      <p class="esign-content__description">
                                          ${getMetadataText(active.metadata, 'description', this.lang)}
                                      </p>
                                  </div>
                              `
                            : nothing
                    }
                </div>
                ${this.config.configured ? this._renderActivity() : this._renderNotConfigured()}
            </main>
        `;
    }
}
