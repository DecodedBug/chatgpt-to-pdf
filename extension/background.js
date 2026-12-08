// Clicking the toolbar icon opens the export page for the current tab.
chrome.action.onClicked.addListener((tab) => {
  chrome.tabs.create({
    url: chrome.runtime.getURL(`export.html?tab=${tab.id}`),
    index: tab.index + 1,
  });
});
