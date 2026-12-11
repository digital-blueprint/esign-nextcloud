const button = document.querySelector('button');
async function approve() {
    button.disabled = true;
    try {
        const response = await fetch(location.pathname, {
            method: 'POST',
            headers: {'X-Esign-Approval': button.dataset.csrf},
        });
        const result = await response.json();
        if (!response.ok) throw new Error(result.detail);
        parent.postMessage({type: 'pdf-as-callback', code: result.code}, location.origin);
    } catch {
        parent.postMessage(
            {type: 'pdf-as-error', error: 'Local test approval failed.'},
            location.origin,
        );
    }
}

button.addEventListener('click', () => void approve());
