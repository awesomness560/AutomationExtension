// Background script for WebDriverIO Click Recorder

// Listen for tab updates to handle navigation during recording
chrome.tabs.onUpdated.addListener(async (tabId, changeInfo, tab) => {
  if (changeInfo.status === "complete") {
    // Check if we were recording and the domain changed
    const result = await chrome.storage.local.get(["recordingState"]);

    if (result.recordingState && result.recordingState.tabId === tabId) {
      const newDomain = new URL(tab.url).hostname;
      const recordingDomain = result.recordingState.domain;

      // If domain changed, stop recording
      if (newDomain !== recordingDomain) {
        console.log(
          `Domain changed from ${recordingDomain} to ${newDomain}, stopping recording`
        );
        await chrome.storage.local.remove("recordingState");

        // Try to notify the content script to stop
        try {
          await chrome.tabs.sendMessage(tabId, { action: "stopRecording" });
        } catch (e) {
          // Content script might not be ready yet
        }
      }
    }
  }
});

// Clean up when tabs are closed
chrome.tabs.onRemoved.addListener(async (tabId) => {
  const result = await chrome.storage.local.get(["recordingState"]);

  if (result.recordingState && result.recordingState.tabId === tabId) {
    console.log("Recording tab closed, cleaning up state");
    await chrome.storage.local.remove("recordingState");
  }
});

// Handle extension installation
chrome.runtime.onInstalled.addListener(() => {
  console.log("WebDriverIO Click Recorder installed");

  // Clear any existing recording state
  chrome.storage.local.remove("recordingState");
});

// Handle browser startup
chrome.runtime.onStartup.addListener(() => {
  // Clear recording state on browser restart
  chrome.storage.local.remove("recordingState");
});
