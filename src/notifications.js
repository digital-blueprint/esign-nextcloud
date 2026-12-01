import {
    showError,
    showInfo,
    showSuccess,
    showWarning,
    TOAST_PERMANENT_TIMEOUT,
} from '@nextcloud/dialogs/toast';

/**
 * Converts a possibly HTML formatted notification text into plain text
 *
 * @param {string | undefined} text
 * @returns {string}
 */
function toPlainText(text) {
    if (!text) {
        return '';
    }
    return new DOMParser().parseFromString(text, 'text/html').body.textContent?.trim() ?? '';
}

/**
 * Shows the global (non-targeted) dbp notifications of the eSign activities as Nextcloud toasts.
 * Notifications targeted to an inline <dbp-notification> are left alone.
 */
export function installNotificationBridge() {
    window.addEventListener('dbp-notification-send', (event) => {
        const detail = /** @type {CustomEvent} */ (event).detail ?? {};
        if (detail.targetNotificationId) {
            return;
        }
        event.preventDefault();

        const text = [toPlainText(detail.summary), toPlainText(detail.body)]
            .filter(Boolean)
            .join(': ');
        const options =
            detail.timeout === 0
                ? {timeout: TOAST_PERMANENT_TIMEOUT}
                : typeof detail.timeout === 'number'
                  ? {timeout: detail.timeout * 1000}
                  : {};

        switch (detail.type) {
            case 'danger':
                showError(text, options);
                break;
            case 'warning':
                showWarning(text, options);
                break;
            case 'success':
                showSuccess(text, options);
                break;
            default:
                showInfo(text, options);
        }
    });
}
