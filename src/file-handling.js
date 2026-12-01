import {FileSink, FileSource} from '@dbp-toolkit/file-handling';
import {showError, showLoading, showSuccess} from '@nextcloud/dialogs/toast';
import {downloadNode, n, t, uploadFiles} from './nextcloud.js';

const LAST_SAVE_DIRECTORY_KEY = 'esign-last-save-directory';

/**
 * Sends the event the toolkit components send when their dialog gets closed without a result
 *
 * @param {FileSource | FileSink} element
 * @param {string} eventName
 */
function dispatchDialogClosed(element, eventName) {
    /** @type {HTMLElement} */ (/** @type {unknown} */ (element)).dispatchEvent(
        new CustomEvent(eventName, {detail: {}, bubbles: true, composed: true}),
    );
}

/**
 * @param {unknown} error
 * @returns {Promise<boolean>}
 */
async function isPickerClosedError(error) {
    const {FilePickerClosed} = await import('@nextcloud/dialogs');
    return error instanceof FilePickerClosed;
}

/**
 * Lets the user pick files from the files of the current Nextcloud user with the native
 * Nextcloud file picker. "Upload from device" falls back to the original toolkit dialog.
 *
 * @param {FileSource} source
 * @param {() => void} openOriginalDialog
 */
async function pickFromNextcloud(source, openOriginalDialog) {
    const result = {
        /** @type {'cancel' | 'device' | 'pick'} */
        action: 'cancel',
        /** @type {import('@nextcloud/files').INode[]} */
        nodes: [],
    };

    try {
        const {getFilePickerBuilder} = await import('@nextcloud/dialogs');
        const mimeTypes = (source.allowedMimeTypes || '')
            .split(',')
            .map((mimeType) => mimeType.trim())
            .filter(Boolean);
        if (mimeTypes.length > 0 && source.decompressZip) {
            mimeTypes.push('application/zip');
        }

        const builder = getFilePickerBuilder(source.context || t('Choose files'))
            .setMultiSelect(source.multipleFiles > 1)
            .setButtonFactory((selectedNodes) => [
                {
                    label: t('Upload from device'),
                    variant: 'tertiary',
                    callback: () => {
                        result.action = 'device';
                    },
                },
                {
                    label:
                        selectedNodes.length > 0
                            ? n('Choose %n file', 'Choose %n files', selectedNodes.length)
                            : t('Choose'),
                    variant: 'primary',
                    disabled: selectedNodes.length === 0,
                    callback: (nodes) => {
                        result.action = 'pick';
                        result.nodes = nodes;
                    },
                },
            ]);
        if (mimeTypes.length > 0) {
            builder.setMimeTypeFilter(mimeTypes);
        }
        await builder.build().pickNodes();
    } catch (error) {
        if (!(await isPickerClosedError(error))) {
            console.error(error);
            showError(t('The Nextcloud file picker could not be opened'));
        }
    } finally {
        source.isDialogOpen = false;
    }

    if (result.action === 'device') {
        openOriginalDialog();
        return;
    }

    const pickedNodes = result.nodes;
    if (result.action !== 'pick' || pickedNodes.length === 0) {
        dispatchDialogClosed(source, 'dbp-file-source-dialog-closed');
        return;
    }

    const loadingToast = showLoading(
        n(
            'Loading %n file from Nextcloud …',
            'Loading %n files from Nextcloud …',
            pickedNodes.length,
        ),
    );
    try {
        const files = await Promise.all(pickedNodes.map((node) => downloadNode(node)));
        await source.handleFiles(files);
    } catch (error) {
        console.error(error);
        showError(t('The selected files could not be loaded from Nextcloud'));
    } finally {
        loadingToast.hideToast();
    }
}

/**
 * Lets the user choose a folder of the current Nextcloud user with the native Nextcloud
 * file picker and stores the files there. "Download" falls back to the original toolkit dialog.
 *
 * @param {FileSink} sink
 * @param {() => void} openOriginalDialog
 */
async function saveToNextcloud(sink, openOriginalDialog) {
    /** @type {File[]} */
    const files = [...(sink.files ?? [])];
    if (files.length === 0) {
        return;
    }

    const result = {
        /** @type {'cancel' | 'download' | 'save'} */
        action: 'cancel',
        directory: '/',
    };

    try {
        const {getFilePickerBuilder} = await import('@nextcloud/dialogs');
        await getFilePickerBuilder(sink.context || n('Save %n file', 'Save %n files', files.length))
            .allowDirectories(true)
            .setMultiSelect(false)
            .setFilter((node) => node.type === 'folder')
            .startAt(sessionStorage.getItem(LAST_SAVE_DIRECTORY_KEY) ?? '/')
            .setButtonFactory((selectedNodes, currentPath) => [
                {
                    label: t('Download instead'),
                    variant: 'tertiary',
                    callback: () => {
                        result.action = 'download';
                    },
                },
                {
                    label: t('Save in {folder}', {
                        folder:
                            selectedNodes[0]?.basename || currentPath.split('/').pop() || t('Home'),
                    }),
                    variant: 'primary',
                    callback: (nodes) => {
                        result.action = 'save';
                        result.directory = nodes[0]?.path ?? currentPath;
                    },
                },
            ])
            .build()
            .pickNodes();
    } catch (error) {
        if (!(await isPickerClosedError(error))) {
            console.error(error);
            showError(t('The Nextcloud file picker could not be opened'));
        }
    }

    if (result.action === 'download') {
        openOriginalDialog();
        return;
    }

    if (result.action !== 'save') {
        dispatchDialogClosed(sink, 'dbp-file-sink-dialog-closed');
        return;
    }

    const directory = result.directory;
    sessionStorage.setItem(LAST_SAVE_DIRECTORY_KEY, directory);
    const loadingToast = showLoading(
        n('Saving %n file to Nextcloud …', 'Saving %n files to Nextcloud …', files.length),
    );
    try {
        await uploadFiles(directory, files);
        showSuccess(
            n('Saved %n file in {folder}', 'Saved %n files in {folder}', files.length, {
                folder: directory,
            }),
        );
    } catch (error) {
        console.error(error);
        showError(t('The files could not be saved to Nextcloud'));
    } finally {
        loadingToast.hideToast();
    }
}

/**
 * Replaces the file dialogs of the dbp toolkit with the native Nextcloud file picker.
 * The eSign activities use the toolkit classes, so patching their prototypes changes the
 * behavior of all activities without modifying the eSign app itself.
 */
export function installNextcloudFileHandling() {
    const originalSourceOpenDialog = FileSource.prototype.openDialog;
    FileSource.prototype.openDialog = function () {
        void pickFromNextcloud(this, () => originalSourceOpenDialog.call(this));
    };

    const originalSinkOpenDialog = FileSink.prototype.openDialog;
    FileSink.prototype.openDialog = function () {
        void saveToNextcloud(this, () => originalSinkOpenDialog.call(this));
    };
}
