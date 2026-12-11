import {activities} from './activities.js';
import {t} from './nextcloud.js';

/** @param {string} api @param {string} token */
export function standaloneActivities(api, token) {
    return activities.map((activity) => {
        const metadata = activity.metadata;
        if (metadata.routing_name === 'official-pdf-upload') {
            return {
                ...activity,
                metadata: {
                    ...metadata,
                    short_name: {
                        en: 'Local certificate signing',
                        de: 'Lokal mit Zertifikat signieren',
                    },
                    description: {
                        en: 'Sign a PDF with the certificate configured on this server.',
                        de: 'Ein PDF mit dem auf diesem Server konfigurierten Zertifikat signieren.',
                    },
                },
            };
        }
        if (metadata.routing_name === 'qualified-pdf-upload') {
            return {
                ...activity,
                metadata: {
                    ...metadata,
                    short_name: {
                        en: 'Personal signing (simulation)',
                        de: 'Persönlich signieren (Simulation)',
                    },
                    description: {
                        en: 'Test batch approval with a development key. This does not create qualified signatures.',
                        de: 'Stapel-Freigabe mit einem Entwicklungsschlüssel testen. Es werden keine qualifizierten Signaturen erstellt.',
                    },
                },
            };
        }
        if (metadata.routing_name !== 'signature-verification') {
            return activity;
        }
        const element = 'esign-local-verification';
        return {
            ...activity,
            metadata: {
                ...metadata,
                element,
                description: {
                    en: 'Check signature integrity locally. Certificate trust is not evaluated.',
                    de: 'Signaturintegrität lokal prüfen. Das Zertifikatsvertrauen wird nicht bewertet.',
                },
            },
            load: () => {
                if (customElements.get(element)) return Promise.resolve();
                customElements.define(
                    element,
                    class extends HTMLElement {
                        connectedCallback() {
                            const label = document.createElement('label');
                            label.textContent = t('Select a PDF to verify');
                            const input = document.createElement('input');
                            input.type = 'file';
                            input.accept = 'application/pdf';
                            label.append(input);
                            const result = document.createElement('pre');
                            result.setAttribute('aria-live', 'polite');
                            this.replaceChildren(label, result);
                            const verify = async () => {
                                if (!input.files?.[0]) return;
                                const body = new FormData();
                                body.append('file', input.files[0]);
                                input.disabled = true;
                                result.textContent = '';
                                try {
                                    const response = await fetch(`${api}/esign/verify`, {
                                        method: 'POST',
                                        headers: {Authorization: `Bearer ${token}`},
                                        body,
                                    });
                                    if (!response.ok) throw new Error(`HTTP ${response.status}`);
                                    result.textContent = (await response.json()).report;
                                } catch {
                                    result.textContent = t(
                                        'The PDF could not be verified. Reload the page and try again.',
                                    );
                                } finally {
                                    input.disabled = false;
                                }
                            };
                            input.addEventListener('change', () => void verify());
                        }
                    },
                );
                return Promise.resolve();
            },
        };
    });
}
