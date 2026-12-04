import {mdiCheckDecagramOutline, mdiDomain, mdiDraw} from '@mdi/js';
import qualifiedMetadata from '@digital-blueprint/esign-app/src/dbp-qualified-signature-pdf-upload.metadata.json';
import officialMetadata from '@digital-blueprint/esign-app/src/dbp-official-signature-pdf-upload.metadata.json';
import verificationMetadata from '@digital-blueprint/esign-app/src/dbp-signature-verification.metadata.json';

// The activities of the eSign app in navigation order.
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
