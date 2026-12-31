const MENU_ID = "send-to-briefready";

chrome.runtime.onInstalled.addListener(() => {
  chrome.contextMenus.create({
    id: MENU_ID,
    title: "Send to BriefReady",
    contexts: ["selection"],
  });
});

chrome.contextMenus.onClicked.addListener((info, tab) => {
  if (info.menuItemId !== MENU_ID) return;
  const selectedText = (info.selectionText || "").trim();
  if (!selectedText) return;

  chrome.storage.local.set(
    {
      pendingSelection: {
        text: selectedText,
        pageTitle: tab?.title || "",
        pageUrl: tab?.url || "",
        capturedAt: new Date().toISOString(),
      },
    },
    () => {
      if (chrome.action && chrome.action.openPopup) {
        chrome.action.openPopup().catch(() => {
          // User can click the extension icon if openPopup is blocked.
        });
      }
    }
  );
});
