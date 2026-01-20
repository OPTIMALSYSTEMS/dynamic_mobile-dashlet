// Below is only for demo purposes. Github Pages only supports static site hosting.
// In a production environment, import from the npm library as explained here https://www.npmjs.com/package/@enaio-client/communication-library
import * as lib from './module.mjs';

let currentSelectedObjects = [];
let dashletName = "Dashlet";
const SPIKE_URL = "https://enaiodevelop.atlassian.net/wiki/spaces/WEB/pages/21274811/5.+Dashlet+API";
const POPUP_READY_TYPE = "dashlet-spike-popup-ready";
const POPUP_TIMEOUT_MS = 1500;
// Track popups awaiting confirmation from the popup window.
const pendingPopups = new Map();
const sandboxInfo = { tokens: new Set(), source: "unknown", raw: "" };

/**
 * Initialize the dashlet by feeding it incoming enaio® webclient data. The method has no return value.
 * @param data an object which contains enaio® webclient properties that the dashlet can use to enrich itself.
 */
function initDashlet(data) {
    // Initialize UI state, render config, and update sandbox tracking.
    console.log("🚀 ~ DashletInfo ~ data:", data)
    dashletName = data.activeCustomDashlet["title_" + data.sessionInfo.language.toUpperCase()] || "Dashlet";
    currentSelectedObjects = data.selectedEntries.map((dmsInfo) => ({
      objectId: dmsInfo.osid,
      objectTypeId: dmsInfo.objectTypeId,
	  objectType: dmsInfo.objectType,
	  mainType: dmsInfo.mainType
    }));

    const configTarget = document.getElementById("dashletConfig");
    if (configTarget) {
        configTarget.textContent = JSON.stringify(data.activeCustomDashlet || {}, null, 2);
    }
    updateSandboxInfo(data.activeCustomDashlet);

    // display selected objects
    const selectedObjects = document.getElementById("selectedObjects");
    selectedObjects.innerHTML = JSON.stringify(currentSelectedObjects);

    const objectIds = document.getElementById("objectIds");
    objectIds.innerHTML = "";

    const openLocationContainer = document.getElementById("openLocationContainer");
    openLocationContainer.style = data.context == "hitlist.internalTray" ? "display: none;" : "";
    const openHitListByIdsContainer = document.getElementById("openHitListByIdsContainer");
    openHitListByIdsContainer.style = data.context == "hitlist.internalTray" ? "display: none;" : "";
    const openIndexDataContainer = document.getElementById("openIndexDataContainer");
    openIndexDataContainer.style = data.lastSelectedEntry.objectTypeId == "-1" ? "display: none;" : "";
}

/**
 * Register onInit and onUpdate events callbacks.
 * OnInit event runs if you open the dashlet.
 * OnUpdate event runs if you change your object selection.
 *
 * It is recommended but optional to use origin for source and target messages.
 * You can read more information about origin security concerns here:
 * https://developer.mozilla.org/en-US/docs/Web/API/Window/postMessage#security_concerns
 */
lib.registerOnInitCallback(initDashlet, "*");
lib.registerOnUpdateCallback(initDashlet, "*");

// Listen for popup ready signals to confirm that new windows loaded.
window.addEventListener("message", (event) => {
    const data = event?.data;
    if (!data || data.type !== POPUP_READY_TYPE || !data.id) {
        return;
    }

    const pending = pendingPopups.get(data.id);
    if (!pending || pending.confirmed) {
        return;
    }

    pending.confirmed = true;
    logSpike(`${pending.label} loaded and confirmed.`);
});

/**
 * Writes a message to the spike log area and console.
 * @param {string} message - Status message to display.
 */
function logSpike(message) {
    // Write the message to the UI log and console for visibility.
    const output = document.getElementById("spikeLog");
    if (output) {
        output.textContent = message;
    }
    console.log(`[SPIKE] ${message}`);
}

/**
 * Normalizes a sandbox config value into lowercase tokens.
 * @param {string|string[]|null|undefined} value - Raw sandbox value.
 * @returns {string[]} Normalized sandbox flags.
 */
function normalizeSandboxTokens(value) {
    // Convert any sandbox input into a normalized token list.
    if (!value) {
        return [];
    }
    if (Array.isArray(value)) {
        return value.map((token) => String(token).trim().toLowerCase()).filter(Boolean);
    }
    return String(value).split(/\s+/).map((token) => token.trim().toLowerCase()).filter(Boolean);
}

/**
 * Reads the iframe sandbox attribute if accessible.
 * @returns {string|null} Sandbox attribute value or null when unavailable.
 */
function readSandboxFromFrame() {
    // Safely read the sandbox attribute from the hosting iframe.
    try {
        if (!window.frameElement) {
            return null;
        }
        return window.frameElement.getAttribute("sandbox");
    } catch (error) {
        return null;
    }
}

/**
 * Updates cached sandbox info from the iframe or dashlet config.
 * @param {Object} activeCustomDashlet - Dashlet config payload.
 */
function updateSandboxInfo(activeCustomDashlet) {
    // Choose sandbox tokens from iframe first, then fallback to config.
    const configured = normalizeSandboxTokens(activeCustomDashlet?.sandbox);
    const configuredRaw = Array.isArray(activeCustomDashlet?.sandbox)
        ? activeCustomDashlet.sandbox.join(" ")
        : (activeCustomDashlet?.sandbox || "");

    const frameSandbox = readSandboxFromFrame();
    if (frameSandbox !== null) {
        sandboxInfo.tokens = new Set(normalizeSandboxTokens(frameSandbox));
        sandboxInfo.source = "iframe";
        sandboxInfo.raw = frameSandbox;
        return;
    }

    sandboxInfo.tokens = new Set(configured);
    sandboxInfo.source = "dashlet-config";
    sandboxInfo.raw = configuredRaw;
}

/**
 * Ensures all required sandbox flags are present before running an action.
 * @param {string[]} flags - Required sandbox flags.
 * @param {string} label - Human-readable action label.
 * @returns {boolean} True when all flags exist.
 */
function requireSandboxFlags(flags, label) {
    // Stop the action when required sandbox flags are missing.
    const missing = flags.filter((flag) => !sandboxInfo.tokens.has(flag));
    if (missing.length === 0) {
        return true;
    }
    logSpike(`Sandbox missing for ${label}: ${missing.join(", ")}. Update dashlets.json sandbox.`);
    return false;
}

/**
 * Ensures at least one of the sandbox flags exists before running an action.
 * @param {string[]} flags - Alternative sandbox flags.
 * @param {string} label - Human-readable action label.
 * @returns {boolean} True when any flag exists.
 */
function requireSandboxAny(flags, label) {
    // Stop the action when no acceptable sandbox flag is present.
    const allowed = flags.some((flag) => sandboxInfo.tokens.has(flag));
    if (allowed) {
        return true;
    }
    logSpike(`Sandbox missing for ${label}: ${flags.join(" or ")}. Update dashlets.json sandbox.`);
    return false;
}

/**
 * Tracks a popup window and marks it blocked if it never confirms load.
 * @param {string} id - Popup identifier.
 * @param {string} label - Label shown in logs.
 */
function registerPopup(id, label) {
    // Record the popup and mark as blocked if it never responds.
    pendingPopups.set(id, {label, confirmed: false});

    // Mark the popup as blocked if it never confirms within the timeout.
    setTimeout(() => {
        const pending = pendingPopups.get(id);
        if (!pending || pending.confirmed) {
            return;
        }
        pending.confirmed = true;
        logSpike(`${pending.label} did not confirm load (blocked or cross-origin).`);
    }, POPUP_TIMEOUT_MS);
}

/**
 * Opens a blank popup and writes a simple HTML payload for testing.
 */
function openPopupTest() {
    // Open a blank popup and inject HTML for basic visibility checks.
    if (!requireSandboxFlags(["allow-popups"], "popup")) {
        return;
    }
    if (!sandboxInfo.tokens.has("allow-popups-to-escape-sandbox")) {
        logSpike("Popup will be sandboxed; add allow-popups-to-escape-sandbox for full access.");
    }
    const popup = window.open("", "_blank");
    if (!popup) {
        logSpike("Popup blocked by browser.");
        return;
    }

    const html = `
        <!doctype html>
        <html lang="en">
          <head>
            <meta charset="utf-8" />
            <title>Popup Test</title>
          </head>
          <body>
            <h1>Popup Test</h1>
            <p>window.opener: ${popup.opener ? "yes" : "no"}</p>
            <p>URL: ${popup.location.href}</p>
          </body>
        </html>
    `;
    popup.document.open();
    popup.document.write(html);
    popup.document.close();
    logSpike("Popup opened.");
}

/**
 * Opens a data: URL popup and waits for a postMessage confirmation.
 */
function openPopupData() {
    // Open a data URL popup and confirm readiness via postMessage.
    if (!requireSandboxFlags(["allow-popups"], "popup (data URL)")) {
        return;
    }
    if (!sandboxInfo.tokens.has("allow-popups-to-escape-sandbox")) {
        logSpike("Popup will be sandboxed; add allow-popups-to-escape-sandbox for full access.");
    }
    const popupId = `data-${Date.now()}`;
    registerPopup(popupId, "Data URL popup");
    const html = `
        <!doctype html>
        <html lang="en">
          <head>
            <meta charset="utf-8" />
            <title>Popup Test (Data URL)</title>
          </head>
          <body>
            <h1>Popup Test (Data URL)</h1>
            <p id="openerState">window.opener: unknown</p>
            <script>
              document.getElementById("openerState").textContent =
                "window.opener: " + (window.opener ? "yes" : "no");
              if (window.opener) {
                window.opener.postMessage({type: "${POPUP_READY_TYPE}", id: "${popupId}"}, "*");
              }
            </script>
          </body>
        </html>
    `;
    const url = `data:text/html;charset=utf-8,${encodeURIComponent(html)}`;
    const popup = window.open(url, "_blank");
    if (!popup) {
        logSpike("Popup blocked by browser.");
        return;
    }
    logSpike("Popup opened via data URL.");
}

/**
 * Opens a blob: URL popup and waits for a postMessage confirmation.
 */
function openPopupBlob() {
    // Open a blob URL popup and confirm readiness via postMessage.
    if (!requireSandboxFlags(["allow-popups"], "popup (blob URL)")) {
        return;
    }
    if (!sandboxInfo.tokens.has("allow-popups-to-escape-sandbox")) {
        logSpike("Popup will be sandboxed; add allow-popups-to-escape-sandbox for full access.");
    }
    const popupId = `blob-${Date.now()}`;
    registerPopup(popupId, "Blob URL popup");
    const html = `
        <!doctype html>
        <html lang="en">
          <head>
            <meta charset="utf-8" />
            <title>Popup Test (Blob URL)</title>
          </head>
          <body>
            <h1>Popup Test (Blob URL)</h1>
            <p id="openerState">window.opener: unknown</p>
            <script>
              document.getElementById("openerState").textContent =
                "window.opener: " + (window.opener ? "yes" : "no");
              if (window.opener) {
                window.opener.postMessage({type: "${POPUP_READY_TYPE}", id: "${popupId}"}, "*");
              }
            </script>
          </body>
        </html>
    `;
    const blob = new Blob([html], {type: "text/html"});
    const url = URL.createObjectURL(blob);
    const popup = window.open(url, "_blank");
    if (!popup) {
        logSpike("Popup blocked by browser.");
        URL.revokeObjectURL(url);
        return;
    }
    setTimeout(() => URL.revokeObjectURL(url), 2000);
    logSpike("Popup opened via blob URL.");
}

/**
 * Opens a popup to the SPIKE URL for external navigation tests.
 */
function openPopupHttps() {
    // Open the SPIKE URL in a new popup window.
    if (!requireSandboxFlags(["allow-popups"], "popup (https)")) {
        return;
    }
    if (!sandboxInfo.tokens.has("allow-popups-to-escape-sandbox")) {
        logSpike("Popup will be sandboxed; add allow-popups-to-escape-sandbox for full access.");
    }
    const popup = window.open(SPIKE_URL, "_blank");
    if (!popup) {
        logSpike("Popup blocked by browser.");
        return;
    }
    logSpike("Popup opened via https URL.");
}

/**
 * Attempts to navigate the top-level window to the SPIKE URL.
 */
function navigateTopHttps() {
    // Attempt top navigation to the SPIKE URL.
    if (!requireSandboxAny(["allow-top-navigation", "allow-top-navigation-by-user-activation"], "top navigation")) {
        return;
    }
    try {
        if (!window.top) {
            logSpike("Top navigation not available.");
            return;
        }
        window.top.location.href = SPIKE_URL;
        logSpike("Top navigation attempted.");
    } catch (error) {
        const message = error && error.message ? error.message : String(error);
        logSpike(`Top navigation blocked: ${message}`);
    }
}

/**
 * Triggers a text download using a data URL.
 */
function downloadTextFile() {
    // Trigger a download using a data URL anchor.
    if (!requireSandboxFlags(["allow-downloads"], "download")) {
        return;
    }
    const text = "Dashlet download test (data URL).";
    const url = `data:text/plain;charset=utf-8,${encodeURIComponent(text)}`;
    const link = document.createElement("a");
    link.href = url;
    link.download = "dashlet-download.txt";
    document.body.appendChild(link);
    link.click();
    link.remove();
    logSpike("Triggered download via data URL.");
}

/**
 * Triggers a text download using a Blob URL.
 */
function downloadBlobFile() {
    // Trigger a download using a Blob URL anchor.
    if (!requireSandboxFlags(["allow-downloads"], "download")) {
        return;
    }
    const text = "Dashlet download test (blob).";
    const blob = new Blob([text], {type: "text/plain"});
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = "dashlet-download.txt";
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
    logSpike("Triggered download via blob.");
}

/**
 * Triggers a PDF download using a static asset URL.
 */
function downloadPdfFile() {
    // Trigger a download of the bundled PDF asset.
    if (!requireSandboxFlags(["allow-downloads"], "download")) {
        return;
    }
    const url = new URL("assets/sample.pdf", window.location.href).toString();
    const link = document.createElement("a");
    link.href = url;
    link.download = "dashlet-sample.pdf";
    link.target = "_blank";
    link.rel = "noopener";
    document.body.appendChild(link);
    link.click();
    link.remove();
    logSpike("Triggered download of sample PDF (static asset)." );
}

/**
 * Prepares the anchor link download target in the UI.
 */
function setupDownloadLink() {
    // Populate the anchor element with a data URL.
    const link = document.getElementById("downloadLink");
    if (!link) {
        return;
    }
    const text = "Dashlet download test (anchor).";
    link.href = `data:text/plain;charset=utf-8,${encodeURIComponent(text)}`;
}

/**
 * Opens the location view for each selected object.
 * @param {boolean} inNewTab - Whether to open in a new tab.
 */
async function openLocation(inNewTab) {
    // Call the host API to open locations for selected objects.
    for (const currentSelectedObject of currentSelectedObjects) {
        await lib.openLocation(inNewTab, currentSelectedObject.objectId, currentSelectedObject.objectTypeId);
    }
}

/**
 * Opens index data for each selected object.
 * @param {Object[]} formData - Serialized form payload.
 */
async function openIndexData(formData) {
    // Call the host API to open index data for selected objects.
    const params = formatFormData(formData);

    for (const currentSelectedObject of currentSelectedObjects) {
        lib.openIndexData(params.inNewTab, params.mode, currentSelectedObject.objectId, currentSelectedObject.objectTypeId);
    }
}

/**
 * Retrieves selected objects and renders them in the UI.
 */
async function getSelectedObjects() {
    // Fetch selection from the host API and render it.
    const retVal = await lib.getSelectedObjects();
    let str = "";

    const objectIds = document.getElementById("objectIds");

    for (const temp of retVal) {
      str = `objectId: ${temp.objectId}, objectTypeId: ${temp.objectTypeId}`;
      objectIds.innerHTML += `<div>${str}</div>`;
    }
}

/**
 * Requests a hitlist refresh for the current selection.
 */
async function refreshHitListObjects() {
    // Tell the host to refresh hitlist items for selection.
    await lib.refreshHitListObjects(currentSelectedObjects.map(x => x.objectId));
}

/**
 * Opens a hitlist by IDs for the current selection.
 * @param {Object[]} formData - Serialized form payload.
 */
async function openHitListByIds(formData) {
    // Open a hitlist using the current selection and form settings.
    const params = formatFormData(formData);
    await lib.openHitListByIds(currentSelectedObjects, params.inNewTab, params.title, params.description, params.executeSingleHitAction);
}

/**
 * Resets the server session timeout timer.
 */
async function resetSessionTimeout() {
    // Request a session timeout reset from the host.
    await lib.resetSessionTimeout();
    console.log('Session timeout has been reset');
}

/**
 * Flattens the form data array into a single options object.
 * @param {Object[]} formData - Array of key-value objects.
 * @returns {Object} Flattened form data.
 */
function formatFormData(formData) {
    // Flatten the array of form entries into a single object.
    return Object.assign({}, ...formData);
}

// Export functions to be used in other JavaScript files.
// Ref: https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Statements/import
export {
    openPopupTest,
    openPopupData,
    openPopupBlob,
    openPopupHttps,
    navigateTopHttps,
    downloadTextFile,
    downloadBlobFile,
    downloadPdfFile,
    setupDownloadLink,
    openLocation,
    openIndexData,
    getSelectedObjects,
    refreshHitListObjects,
    openHitListByIds,
    resetSessionTimeout
};
