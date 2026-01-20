import * as action from "./main.js";

// Currently available actions that can be executed in the enaio® webclient.

document
  .getElementById("openLocation")
  .addEventListener("click", processForm, false);

document
  .getElementById("openIndexData")
  .addEventListener("click", processForm, false);

document
  .getElementById("getSelectedObjects")
  .addEventListener("click", action.getSelectedObjects, false);

document
  .getElementById("refreshHitListObjects")
  .addEventListener("click", action.refreshHitListObjects, false);

document
  .getElementById("openHitListByIds")
  .addEventListener("click", processForm, false);

document
  .getElementById("resetSessionTimeout")
  .addEventListener("click", action.resetSessionTimeout, false);

document
  .getElementById("openPopupTest")
  .addEventListener("click", action.openPopupTest, false);

document
  .getElementById("openPopupData")
  .addEventListener("click", action.openPopupData, false);

document
  .getElementById("openPopupHttps")
  .addEventListener("click", action.openPopupHttps, false);

document
  .getElementById("openPopupBlob")
  .addEventListener("click", action.openPopupBlob, false);

document
  .getElementById("topNavigateHttps")
  .addEventListener("click", action.navigateTopHttps, false);

document
  .getElementById("downloadText")
  .addEventListener("click", action.downloadTextFile, false);

document
  .getElementById("downloadBlob")
  .addEventListener("click", action.downloadBlobFile, false);

document
  .getElementById("downloadPdf")
  .addEventListener("click", action.downloadPdfFile, false);

// Initialize the static download link for the anchor test.
action.setupDownloadLink();

/**
 * Routes form submissions to the appropriate dashlet action.
 * @param {Event} clicked - Click event from the form button.
 */
function processForm(clicked) {
  // Resolve the source form and call the matching action.
  if (clicked.target.id === "openHitListByIds") {
    const openHitListByIdsForm = document.getElementById(
      "openHitListByIdsForm"
    );

    clicked.preventDefault();
    action.openHitListByIds.bind(this, processFormData(openHitListByIdsForm))();
    return;
  }

  if (clicked.target.id === "openIndexData") {
    const openIndexDataFormForm = document.getElementById(
      "openIndexDataFormForm"
    );

    clicked.preventDefault();
    action.openIndexData.bind(this, processFormData(openIndexDataFormForm))();
    return;
  }

  if (clicked.target.id === "openLocation") {
    const checkbox = document.getElementById("openLocationNewTab");

    clicked.preventDefault();
    action.openLocation.bind(this, checkbox.checked)();
    return;
  }
}

/**
 * Converts a form element into the array payload expected by dashlet actions.
 * @param {HTMLFormElement} form - The form to serialize.
 * @returns {Array<Object>} Array of key-value objects for the dashlet API.
 */
function processFormData(form) {
  // Build a stable form payload, including unchecked defaults.
  const formData = [];
  const data = new FormData(form);

  for (const entry of data) {
    const alreadyExists = formData.some((obj) => obj.inNewTab === false);

    if (form.id === "openHitListByIdsForm") {
      data.has("executeSingleHitAction") === false && !alreadyExists
        ? formData.push({ executeSingleHitAction: false })
        : null;
    }

    data.has("inNewTab") === false && !alreadyExists
      ? formData.push({ inNewTab: false })
      : null;

    formData.push({
      [entry[0]]:
        (entry[0] === "inNewTab" || entry[0] === "executeSingleHitAction") &&
        entry[1] === "on"
          ? true
          : entry[1],
    });
  }

  return formData;
}
