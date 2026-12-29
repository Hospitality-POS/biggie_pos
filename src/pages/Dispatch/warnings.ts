import { Modal } from "antd";
import { createElement } from "react";

/** The job went out, but someone's phone won't ring: the dispatcher has to call. */
export const showWarnings = (warnings: string[] = []) => {
  if (!warnings.length) return;
  Modal.warning({
    title: "Call the crew",
    content: createElement("div", null, ...warnings.map((w) => createElement("p", { key: w, style: { margin: "4px 0" } }, w))),
  });
};
