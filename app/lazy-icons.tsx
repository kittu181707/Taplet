import dynamic from "next/dynamic";

export const AppMark = dynamic(() => import("./art").then((m) => m.AppMark));
export const TaskIcon = dynamic(() => import("./art").then((m) => m.TaskIcon));
