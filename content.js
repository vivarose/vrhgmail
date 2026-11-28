(() => {
  const BANNER_ATTR = "data-gimg-guard-banner";
  let pendingImageFile = null;

  function findComposeContainer(target) {
    if (!(target instanceof Element)) return null;
    // Gmail compose boxes typically live inside a role="dialog" or a form/container holding an editable body
    const dialog = target.closest('[role="dialog"]');
    if (dialog) return dialog;

    const editable = target.closest('[contenteditable="true"]');
    if (editable && editable.parentElement) {
      return editable.parentElement.closest("div[role]") || editable.parentElement;
    }
    return null;
  }

  function isPlainTextModeActive(composeEl) {
    if (!composeEl) return false;

    // Look for formatting controls inside the compose area; when plain-text mode is active,
    // formatting buttons such as Bold/Italic/Formatting options are usually hidden or absent.
    const formattingButtons = Array.from(
      composeEl.querySelectorAll('button, [role="button"]')
    ).filter((el) => {
      const label = (el.getAttribute("aria-label") || el.getAttribute("data-tooltip") || "").toLowerCase();
      const visible = el.offsetParent !== null;
      return (
        visible &&
        (label.includes("bold") ||
          label.includes("italic") ||
          label.includes("formatting options"))
      );
    });

    return formattingButtons.length === 0;
  }

  function findMoreOptionsButton(composeEl) {
    const candidates = Array.from(
      composeEl.querySelectorAll('button, [role="button"]')
    );
    return (
      candidates.find((el) => {
        const label = (
          el.getAttribute("aria-label") ||
          el.getAttribute("data-tooltip") ||
          ""
        ).toLowerCase();
        return (
          el.offsetParent !== null &&
          (label.includes("more options") || label.includes("more"))
        );
      }) || null
    );
  }

  function findPlainTextMenuItem() {
    const items = Array.from(
      document.querySelectorAll('[role="menuitem"], [role="menuitemcheckbox"], li, div')
    );
    return (
      items.find((el) => {
        if (el.offsetParent === null) return false;
        const text = (el.textContent || "").trim().toLowerCase();
        return text === "plain text mode" || text.startsWith("plain text mode");
      }) || null
    );
  }

  function attachFileToCompose(composeEl, file) {
    if (!file) return false;

    // Search within the compose box first, then the document for a file input
    const inputs = [
      ...Array.from(composeEl.querySelectorAll('input[type="file"]')),
      ...Array.from(document.querySelectorAll('input[type="file"]'))
    ];

    for (const input of inputs) {
      try {
        const dt = new DataTransfer();
        dt.items.add(file);
        input.files = dt.files;
        input.dispatchEvent(new Event("change", { bubbles: true }));
        return true;
      } catch (_) {
        // Continue to next candidate input
      }
    }
    return false;
  }

  function removeBanner(composeEl) {
    const existing = composeEl?.querySelector(`[${BANNER_ATTR}="true"]`);
    if (existing) existing.remove();
  }

  async function switchToRichTextAndAttach(composeEl, banner) {
    const statusEl = banner.querySelector(".gimg-guard-status");
    const moreBtn = findMoreOptionsButton(composeEl);

    if (!moreBtn) {
      if (statusEl) {
        statusEl.textContent = "Could not find More options; toggle Plain text mode manually.";
      }
      return;
    }

    moreBtn.click();

    // Wait briefly for Gmail's menu popup to render
    await new Promise((resolve) => setTimeout(resolve, 150));

    const plainTextItem = findPlainTextMenuItem();
    if (!plainTextItem) {
      if (statusEl) {
        statusEl.textContent = "Open More options and uncheck Plain text mode, then re-attach.";
      }
      return;
    }

    plainTextItem.click();

    // Allow Gmail to rebuild the rich-text toolbar and file input
    await new Promise((resolve) => setTimeout(resolve, 350));

    const attached = attachFileToCompose(composeEl, pendingImageFile);
    if (attached) {
      pendingImageFile = null;
      removeBanner(composeEl);
    } else if (statusEl) {
      statusEl.textContent =
        "Switched mode; click the paperclip icon to attach your image before sending.";
    }
  }

  function showPromptBanner(composeEl) {
    removeBanner(composeEl);

    const banner = document.createElement("div");
    banner.className = "gimg-guard-banner";
    banner.setAttribute(BANNER_ATTR, "true");

    const message = document.createElement("span");
    message.textContent =
      "Image pasted while Plain text mode is on—it may disappear on send.";

    const actions = document.createElement("div");
    actions.className = "gimg-guard-actions";

    const switchBtn = document.createElement("button");
    switchBtn.type = "button";
    switchBtn.className = "gimg-guard-btn";
    switchBtn.textContent = "Switch to Rich Text";
    switchBtn.addEventListener("click", () => {
      switchToRichTextAndAttach(composeEl, banner);
    });

    const dismissBtn = document.createElement("button");
    dismissBtn.type = "button";
    dismissBtn.className = "gimg-guard-btn gimg-guard-btn-secondary";
    dismissBtn.textContent = "Dismiss";
    dismissBtn.addEventListener("click", () => {
      removeBanner(composeEl);
    });

    const status = document.createElement("span");
    status.className = "gimg-guard-status";

    actions.appendChild(switchBtn);
    actions.appendChild(dismissBtn);
    banner.appendChild(message);
    banner.appendChild(status);
    banner.appendChild(actions);

    composeEl.prepend(banner);
  }

  document.addEventListener(
    "paste",
    (event) => {
      const composeEl = findComposeContainer(event.target);
      if (!composeEl) return;

      const items = Array.from(event.clipboardData?.items || []);
      const imageItem = items.find((item) => item.type && item.type.startsWith("image/"));
      if (!imageItem) return;

      if (!isPlainTextModeActive(composeEl)) return;

      const blob = imageItem.getAsFile();
      if (blob) {
        const ext = (blob.type.split("/")[1] || "png").split(";")[0];
        pendingImageFile = new File([blob], `pasted-image.${ext}`, {
          type: blob.type || "image/png"
        });
      }

      showPromptBanner(composeEl);
    },
    true
  );
})();