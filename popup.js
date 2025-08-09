// Popup script for WebDriverIO Click Recorder
let currentTab = null;
let isRecording = false;

document.addEventListener("DOMContentLoaded", function () {
  initializePopup();

  // Button event listeners
  document
    .getElementById("start-recording")
    .addEventListener("click", startRecording);
  document
    .getElementById("stop-recording")
    .addEventListener("click", stopRecording);
  document
    .getElementById("clear-all")
    .addEventListener("click", clearAllActions);
  document
    .getElementById("export-selectors")
    .addEventListener("click", exportSelectors);
  document
    .getElementById("export-ai-prompt")
    .addEventListener("click", exportAIPrompt);
});

async function initializePopup() {
  // Get current tab
  const tabs = await chrome.tabs.query({ active: true, currentWindow: true });
  currentTab = tabs[0];

  // Update current site display
  const currentSiteElement = document.getElementById("current-site");
  const domain = new URL(currentTab.url).hostname;
  currentSiteElement.textContent = `Current site: ${domain}`;

  // Check recording status
  await updateStatus();

  // Load and display recorded actions
  await loadRecordedActions();
}

async function updateStatus() {
  try {
    const response = await chrome.tabs.sendMessage(currentTab.id, {
      action: "getStatus",
    });
    isRecording = response.isRecording;

    // Update UI
    const statusDot = document.getElementById("status-dot");
    const statusText = document.getElementById("status-text");
    const startBtn = document.getElementById("start-recording");
    const stopBtn = document.getElementById("stop-recording");

    if (isRecording) {
      statusDot.classList.add("recording");
      statusText.textContent = "Recording...";
      startBtn.disabled = true;
      stopBtn.disabled = false;
    } else {
      statusDot.classList.remove("recording");
      statusText.textContent = "Not Recording";
      startBtn.disabled = false;
      stopBtn.disabled = true;
    }
  } catch (error) {
    console.log("Could not get status from content script");
  }
}

async function startRecording() {
  try {
    const domain = new URL(currentTab.url).hostname;

    // Store recording state
    await chrome.storage.local.set({
      recordingState: {
        isRecording: true,
        domain: domain,
        tabId: currentTab.id,
      },
    });

    // Send message to content script
    await chrome.tabs.sendMessage(currentTab.id, { action: "startRecording" });

    isRecording = true;
    await updateStatus();
  } catch (error) {
    console.error("Error starting recording:", error);
    alert("Error starting recording. Please refresh the page and try again.");
  }
}

async function stopRecording() {
  try {
    // Clear recording state
    await chrome.storage.local.remove("recordingState");

    // Send message to content script
    await chrome.tabs.sendMessage(currentTab.id, { action: "stopRecording" });

    isRecording = false;
    await updateStatus();
    await loadRecordedActions();
  } catch (error) {
    console.error("Error stopping recording:", error);
  }
}

async function loadRecordedActions() {
  const result = await chrome.storage.local.get(["recordedActions"]);
  const allActions = result.recordedActions || [];

  // Filter actions for current domain
  const domain = new URL(currentTab.url).hostname;
  const domainActions = allActions.filter((action) => action.domain === domain);

  const actionsList = document.getElementById("actions-list");
  const actionCount = document.getElementById("action-count");

  actionCount.textContent = domainActions.length;

  if (domainActions.length === 0) {
    actionsList.innerHTML =
      '<div class="empty-state">No actions recorded yet. Click "Start Recording" and interact with the page.</div>';
    return;
  }

  // Display actions
  actionsList.innerHTML = domainActions
    .map((action, index) => {
      const timestamp = new Date(action.timestamp).toLocaleTimeString();
      const actionIcon = getActionIcon(action.type || "click");
      const displayValue =
        action.value && action.value.length > 30
          ? action.value.substring(0, 30) + "..."
          : action.value;

      return `
      <div class="action-item">
        <div class="action-selector">
          <span class="action-icon">${actionIcon}</span>
          ${escapeHtml(action.selector)}
        </div>
        <div class="action-details">
          <span class="action-description">
            ${getActionDescription(action)}
          </span>
          <span class="action-timestamp">${timestamp}</span>
        </div>
        ${
          action.value
            ? `<div class="action-value">"${escapeHtml(displayValue)}"</div>`
            : ""
        }
      </div>
    `;
    })
    .join("");
}

function getActionIcon(actionType) {
  const icons = {
    click: "👆",
    type: "⌨️",
    select: "📋",
    check: "☑️",
    uncheck: "☐",
    submit: "📤",
    upload: "📁",
    change: "🔄",
  };
  return icons[actionType] || "👆";
}

function getActionDescription(action) {
  const type = action.type || "click";
  switch (type) {
    case "click":
      return `Click ${action.text || action.tagName}`;
    case "type":
      return `Type in ${action.text || action.tagName}`;
    case "select":
      return `Select option in ${action.text || action.tagName}`;
    case "check":
      return `Check ${action.text || action.tagName}`;
    case "uncheck":
      return `Uncheck ${action.text || action.tagName}`;
    case "submit":
      return `Submit ${action.text || "form"}`;
    case "upload":
      return `Upload file to ${action.text || action.tagName}`;
    case "change":
      return `Change ${action.text || action.tagName}`;
    default:
      return `${type} ${action.text || action.tagName}`;
  }
}

async function clearAllActions() {
  if (
    !confirm(
      "Are you sure you want to clear all recorded actions for this site?"
    )
  ) {
    return;
  }

  const domain = new URL(currentTab.url).hostname;
  const result = await chrome.storage.local.get(["recordedActions"]);
  const allActions = result.recordedActions || [];

  // Keep actions from other domains
  const otherDomainActions = allActions.filter(
    (action) => action.domain !== domain
  );

  await chrome.storage.local.set({ recordedActions: otherDomainActions });
  await loadRecordedActions();
}

async function exportSelectors() {
  try {
    const result = await chrome.storage.local.get(["recordedActions"]);
    const allActions = result.recordedActions || [];

    const domain = new URL(currentTab.url).hostname;
    const domainActions = allActions.filter(
      (action) => action.domain === domain
    );

    if (domainActions.length === 0) {
      alert("No actions recorded to export.");
      return;
    }

    // Create export content
    const exportData = {
      domain: domain,
      exportedAt: new Date().toISOString(),
      totalActions: domainActions.length,
      actions: domainActions.map((action, index) => ({
        step: index + 1,
        type: action.type || "click",
        selector: action.selector,
        value: action.value || "",
        element: action.tagName,
        elementType: action.elementType || "",
        text: action.text,
        timestamp: action.timestamp,
      })),
    };

    const jsonContent = JSON.stringify(exportData, null, 2);
    const filename = `webdriverio-selectors-${domain}-${Date.now()}.json`;

    console.log("Exporting selectors:", exportData);
    downloadFile(filename, jsonContent);
  } catch (error) {
    console.error("Export error:", error);
    alert("Error exporting selectors: " + error.message);
  }
}

async function exportAIPrompt() {
  try {
    const result = await chrome.storage.local.get(["recordedActions"]);
    const allActions = result.recordedActions || [];

    const domain = new URL(currentTab.url).hostname;
    const domainActions = allActions.filter(
      (action) => action.domain === domain
    );

    if (domainActions.length === 0) {
      alert("No actions recorded to export.");
      return;
    }

    // Generate comprehensive AI prompt
    const aiPrompt = generateAIPrompt(domain, domainActions);
    const filename = `ai-prompt-${domain}-${Date.now()}.txt`;

    console.log("Exporting AI prompt for", domainActions.length, "actions");

    // Copy to clipboard
    try {
      await navigator.clipboard.writeText(aiPrompt);
      alert("AI prompt copied to clipboard and downloading as text file!");
    } catch (clipboardError) {
      console.log("Clipboard access denied, downloading file only");
      alert("AI prompt exported as text file (clipboard access denied)");
    }

    // Download as text file
    downloadFile(filename, aiPrompt);
  } catch (error) {
    console.error("Export error:", error);
    alert("Error exporting AI prompt: " + error.message);
  }
}

function generateAIPrompt(domain, actions) {
  const timestamp = new Date().toLocaleString();

  return `# Generate Automation Test Code

**Site:** ${currentTab.url}
**Actions recorded:** ${actions.length}
**Date:** ${timestamp}

## User Actions

${actions
  .map((action, index) => {
    let line = `${index + 1}. **${action.type || "click"}** \`${
      action.selector
    }\``;

    if (action.value) {
      line += ` → "${action.value}"`;
    }

    if (action.text && action.text !== action.value) {
      line += ` (${action.text})`;
    }

    return line;
  })
  .join("\n")}

## Instructions

Generate test automation code using my existing framework patterns. Please:

1. **Use my framework's conventions** - follow the coding style, class names, and patterns from my codebase
2. **Improve selectors** - suggest better alternatives for any brittle XPath or positional selectors
3. **Add proper waits** - include appropriate wait strategies
4. **Structure cleanly** - use page objects or similar patterns if that's my framework's style
5. **Include assertions** - add verification points where logical
6. **Use existing classes** - reuse existing classes and methods if they exist

For dynamic arrays or lists, prefer text-based or attribute-based selectors over positional XPath.

## Raw Data
\`\`\`json
${JSON.stringify(
  actions.map((action, index) => ({
    step: index + 1,
    type: action.type || "click",
    selector: action.selector,
    value: action.value || null,
    element:
      action.tagName + (action.elementType ? `[${action.elementType}]` : ""),
    text: action.text || null,
  })),
  null,
  2
)}
\`\`\``;
}

function downloadFile(filename, content) {
  const blob = new Blob([content], { type: "text/plain" });
  const url = URL.createObjectURL(blob);

  // Create a temporary link element to trigger download
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.style.display = "none";

  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);

  // Clean up the URL object
  setTimeout(() => URL.revokeObjectURL(url), 100);
}

function escapeHtml(text) {
  const div = document.createElement("div");
  div.textContent = text;
  return div.innerHTML;
}

// Auto-refresh actions list when recording
setInterval(async () => {
  if (isRecording) {
    await loadRecordedActions();
  }
}, 2000);
