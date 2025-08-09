// Content script for WebDriverIO Click Recorder
let isRecording = false;
let currentDomain = "";
let highlightOverlay = null;

// Initialize
initializeRecorder();

function initializeRecorder() {
  currentDomain = window.location.hostname;

  // Check if we should be recording for this domain
  chrome.storage.local.get(["recordingState"], function (result) {
    if (
      result.recordingState &&
      result.recordingState.domain === currentDomain
    ) {
      startRecording();
    }
  });

  // Listen for messages from popup
  chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
    if (request.action === "startRecording") {
      startRecording();
      sendResponse({ success: true });
    } else if (request.action === "stopRecording") {
      stopRecording();
      sendResponse({ success: true });
    } else if (request.action === "getStatus") {
      sendResponse({
        isRecording: isRecording,
        domain: currentDomain,
        url: window.location.href,
      });
    }
  });

  createHighlightOverlay();
}

function createHighlightOverlay() {
  highlightOverlay = document.createElement("div");
  highlightOverlay.className = "highlight-overlay";
  highlightOverlay.style.display = "none";
  document.body.appendChild(highlightOverlay);
}

function startRecording() {
  if (isRecording) return;

  isRecording = true;
  // Use capture phase but don't prevent default
  document.addEventListener("click", handleClick, false);
  document.addEventListener("input", handleInput, false);
  document.addEventListener("change", handleChange, false);
  document.addEventListener("submit", handleSubmit, false);
  document.addEventListener("mouseover", handleMouseOver);
  document.addEventListener("mouseout", handleMouseOut);

  // Show visual indicator
  showRecordingIndicator();

  console.log("WebDriverIO Recorder: Started recording on", currentDomain);
}

function stopRecording() {
  if (!isRecording) return;

  isRecording = false;
  document.removeEventListener("click", handleClick, false);
  document.removeEventListener("input", handleInput, false);
  document.removeEventListener("change", handleChange, false);
  document.removeEventListener("submit", handleSubmit, false);
  document.removeEventListener("mouseover", handleMouseOver);
  document.removeEventListener("mouseout", handleMouseOut);

  // Hide visual indicator
  hideRecordingIndicator();

  console.log("WebDriverIO Recorder: Stopped recording");
}

function handleClick(event) {
  if (!isRecording) return;

  // Don't record clicks on the recording indicator
  if (event.target.closest(".recording-indicator")) {
    return;
  }

  // Don't prevent the default action - let the click go through normally
  // event.preventDefault();
  // event.stopPropagation();

  const element = event.target;
  const selector = generateBestSelector(element);
  const elementText = getElementText(element);

  // Determine action type based on element
  let actionType = "click";
  let actionValue = "";

  if (element.type === "checkbox" || element.type === "radio") {
    actionType = element.checked ? "check" : "uncheck";
    actionValue = element.value || "";
  } else if (element.tagName.toLowerCase() === "option") {
    // Handle option clicks (will be supplemented by change event)
    actionType = "select_option";
    actionValue = element.value || element.textContent;
  }

  // Store the recorded action
  const action = {
    type: actionType,
    selector: selector,
    value: actionValue,
    text: elementText,
    tagName: element.tagName.toLowerCase(),
    elementType: element.type || "",
    timestamp: new Date().toISOString(),
    url: window.location.href,
    domain: currentDomain,
  };

  recordAction(action, element);
}

function handleInput(event) {
  if (!isRecording) return;

  const element = event.target;

  // Only record input for text-like inputs
  if (!isTextInput(element)) return;

  // Debounce input events to avoid recording every keystroke
  clearTimeout(element.inputTimeout);
  element.inputTimeout = setTimeout(() => {
    const selector = generateBestSelector(element);
    const value = element.value;

    const action = {
      type: "type",
      selector: selector,
      value: value,
      text: element.placeholder || element.name || "",
      tagName: element.tagName.toLowerCase(),
      elementType: element.type || "",
      timestamp: new Date().toISOString(),
      url: window.location.href,
      domain: currentDomain,
    };

    recordAction(action, element);
  }, 1000); // Wait 1 second after user stops typing
}

function handleChange(event) {
  if (!isRecording) return;

  const element = event.target;
  const selector = generateBestSelector(element);
  let actionType = "change";
  let value = element.value;

  // Handle different input types
  if (element.tagName.toLowerCase() === "select") {
    actionType = "select";
    const selectedOption = element.options[element.selectedIndex];
    value = selectedOption ? selectedOption.value : element.value;
  } else if (element.type === "file") {
    actionType = "upload";
    value = Array.from(element.files)
      .map((f) => f.name)
      .join(", ");
  }

  const action = {
    type: actionType,
    selector: selector,
    value: value,
    text: getElementText(element),
    tagName: element.tagName.toLowerCase(),
    elementType: element.type || "",
    timestamp: new Date().toISOString(),
    url: window.location.href,
    domain: currentDomain,
  };

  recordAction(action, element);
}

function handleSubmit(event) {
  if (!isRecording) return;

  const form = event.target;
  const selector = generateBestSelector(form);

  const action = {
    type: "submit",
    selector: selector,
    value: "",
    text: form.name || form.id || "form",
    tagName: "form",
    elementType: "",
    timestamp: new Date().toISOString(),
    url: window.location.href,
    domain: currentDomain,
  };

  recordAction(action, form);
}

function recordAction(action, element) {
  // Save to storage
  chrome.storage.local.get(["recordedActions"], function (result) {
    let actions = result.recordedActions || [];

    // Filter actions for current domain only
    actions = actions.filter((a) => a.domain === currentDomain);

    // For input events, replace the last action if it's the same element and type
    if (action.type === "type") {
      const lastAction = actions[actions.length - 1];
      if (
        lastAction &&
        lastAction.selector === action.selector &&
        lastAction.type === "type" &&
        new Date(action.timestamp) - new Date(lastAction.timestamp) < 5000
      ) {
        // Replace the last typing action
        actions[actions.length - 1] = action;
      } else {
        actions.push(action);
      }
    } else {
      actions.push(action);
    }

    chrome.storage.local.set({ recordedActions: actions }, function () {
      console.log(
        "Recorded action:",
        action.type,
        action.selector,
        action.value
      );

      // Visual feedback
      highlightElement(element);
    });
  });
}

function isTextInput(element) {
  const textInputTypes = [
    "text",
    "password",
    "email",
    "search",
    "url",
    "tel",
    "number",
  ];
  return (
    (element.tagName.toLowerCase() === "input" &&
      textInputTypes.includes(element.type)) ||
    element.tagName.toLowerCase() === "textarea"
  );
}

function handleMouseOver(event) {
  if (!isRecording) return;

  const element = event.target;
  if (element.closest(".recording-indicator")) return;

  showElementHighlight(element);
}

function handleMouseOut(event) {
  if (!isRecording) return;
  hideElementHighlight();
}

function showElementHighlight(element) {
  const rect = element.getBoundingClientRect();
  const scrollTop = window.pageYOffset || document.documentElement.scrollTop;
  const scrollLeft = window.pageXOffset || document.documentElement.scrollLeft;

  highlightOverlay.style.display = "block";
  highlightOverlay.style.top = rect.top + scrollTop + "px";
  highlightOverlay.style.left = rect.left + scrollLeft + "px";
  highlightOverlay.style.width = rect.width + "px";
  highlightOverlay.style.height = rect.height + "px";
}

function hideElementHighlight() {
  highlightOverlay.style.display = "none";
}

function generateBestSelector(element) {
  // Priority order for selector generation
  const strategies = [
    () => (element.id ? `#${element.id}` : null),
    () =>
      element.getAttribute("data-testid")
        ? `[data-testid="${element.getAttribute("data-testid")}"]`
        : null,
    () =>
      element.getAttribute("data-test")
        ? `[data-test="${element.getAttribute("data-test")}"]`
        : null,
    () =>
      element.getAttribute("data-cy")
        ? `[data-cy="${element.getAttribute("data-cy")}"]`
        : null,
    () => (element.name ? `[name="${element.name}"]` : null),
    () => generateClassSelector(element),
    () => generateAttributeSelector(element),
    () => generateXPathSelector(element),
  ];

  for (const strategy of strategies) {
    const selector = strategy();
    if (selector && isUniqueSelector(selector)) {
      return selector;
    }
  }

  // Fallback to XPath if nothing else works
  return generateXPathSelector(element);
}

function generateClassSelector(element) {
  if (!element.className) return null;

  const classes = element.className.split(" ").filter((c) => c.trim());
  if (classes.length === 0) return null;

  // Try single class first
  for (const className of classes) {
    const selector = `.${className}`;
    if (isUniqueSelector(selector)) {
      return selector;
    }
  }

  // Try combination of classes
  return `.${classes.join(".")}`;
}

function generateAttributeSelector(element) {
  const attributes = ["type", "placeholder", "value", "title", "alt"];

  for (const attr of attributes) {
    const value = element.getAttribute(attr);
    if (value) {
      const selector = `[${attr}="${value}"]`;
      if (isUniqueSelector(selector)) {
        return selector;
      }
    }
  }

  return null;
}

function generateXPathSelector(element) {
  const path = [];
  let current = element;

  while (current && current.nodeType === Node.ELEMENT_NODE) {
    let selector = current.nodeName.toLowerCase();

    if (current.id) {
      selector += `[@id='${current.id}']`;
      path.unshift(selector);
      break;
    } else {
      let sibling = current;
      let siblingIndex = 1;

      while (sibling.previousElementSibling) {
        sibling = sibling.previousElementSibling;
        if (sibling.nodeName.toLowerCase() === selector) {
          siblingIndex++;
        }
      }

      if (siblingIndex > 1 || current.nextElementSibling) {
        selector += `[${siblingIndex}]`;
      }
    }

    path.unshift(selector);
    current = current.parentNode;
  }

  return `//${path.join("/")}`;
}

function isUniqueSelector(selector) {
  try {
    const elements = document.querySelectorAll(selector);
    return elements.length === 1;
  } catch (e) {
    return false;
  }
}

function getElementText(element) {
  // Get meaningful text from element
  let text =
    element.textContent ||
    element.value ||
    element.placeholder ||
    element.alt ||
    element.title;
  if (text) {
    return text.trim().substring(0, 50);
  }
  return "";
}

function highlightElement(element) {
  const originalBorder = element.style.border;
  const originalBackground = element.style.backgroundColor;

  element.style.border = "2px solid #ff4444";
  element.style.backgroundColor = "rgba(255, 68, 68, 0.1)";

  setTimeout(() => {
    element.style.border = originalBorder;
    element.style.backgroundColor = originalBackground;
  }, 1000);
}

function showRecordingIndicator() {
  let indicator = document.getElementById("webdriverio-recording-indicator");
  if (!indicator) {
    indicator = document.createElement("div");
    indicator.id = "webdriverio-recording-indicator";
    indicator.className = "recording-indicator";
    indicator.innerHTML = `
      <div style="
        position: fixed;
        top: 10px;
        right: 10px;
        background: #ff4444;
        color: white;
        padding: 8px 12px;
        border-radius: 4px;
        font-family: Arial, sans-serif;
        font-size: 12px;
        font-weight: bold;
        z-index: 10001;
        box-shadow: 0 2px 10px rgba(0,0,0,0.3);
        cursor: pointer;
      ">
        🔴 RECORDING
      </div>
    `;

    document.body.appendChild(indicator);
  }

  indicator.style.display = "block";
}

function hideRecordingIndicator() {
  const indicator = document.getElementById("webdriverio-recording-indicator");
  if (indicator) {
    indicator.style.display = "none";
  }
}
