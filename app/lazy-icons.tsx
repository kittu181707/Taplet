import dynamic from "next/dynamic";

// An illustration may arrive after the live rates. Reserve its space without
// suspending the surrounding chooser or moving the user's focus.
export const AppMark = dynamic(() => import("./art").then((m) => m.AppMark), {
  loading: () => <span aria-hidden="true" className="app-mark" />,
});
export const TaskIcon = dynamic(() => import("./art").then((m) => m.TaskIcon), {
  loading: () => <span className="tile" aria-hidden="true" />,
});
