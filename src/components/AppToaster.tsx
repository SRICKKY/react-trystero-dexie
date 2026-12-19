import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { GooeyToaster } from "goey-toast";

export function AppToaster() {
  const [dark, setDark] = useState(
    () => document.documentElement.dataset.theme === "dark",
  );
  const [dialog, setDialog] = useState<HTMLDialogElement | null>(null);
  useEffect(() => {
    const update = () =>
      setDark(document.documentElement.dataset.theme === "dark");
    const observer = new MutationObserver(update);
    observer.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ["data-theme"],
    });
    update();
    return () => observer.disconnect();
  }, []);
  useEffect(() => {
    const updateDialog = () => {
      const activeDialog =
        document.querySelector<HTMLDialogElement>("dialog[open]");
      setDialog((current) => (current === activeDialog ? current : activeDialog));
    };
    const observer = new MutationObserver(updateDialog);
    observer.observe(document.body, {
      attributes: true,
      attributeFilter: ["open"],
      childList: true,
      subtree: true,
    });
    updateDialog();
    return () => observer.disconnect();
  }, []);

  const toaster = (
    <GooeyToaster
      position="bottom-center"
      richColors
      showTimestamp={false}
      theme={dark ? "dark" : "light"}
    />
  );
  return dialog ? createPortal(toaster, dialog) : toaster;
}
