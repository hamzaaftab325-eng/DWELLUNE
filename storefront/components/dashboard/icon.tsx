import type { ReactNode } from "react";
const paths:Record<string,ReactNode>={
 overview:<><rect x="3" y="3" width="7" height="7" rx="1.3"/><rect x="14" y="3" width="7" height="7" rx="1.3"/><rect x="3" y="14" width="7" height="7" rx="1.3"/><rect x="14" y="14" width="7" height="7" rx="1.3"/></>,
 products:<><path d="M4 7h16l-1 14H5L4 7Z"/><path d="M9 9V5a3 3 0 0 1 6 0v4"/></>,
 inventory:<><path d="m12 3 9 5-9 5-9-5 9-5ZM3 8v9l9 5 9-5V8M12 13v9M7.5 5.5l9 5"/></>,
 orders:<><rect x="5" y="3" width="14" height="18" rx="2"/><path d="M9 8h6M9 12h6M9 16h4"/></>,
 customers:<><circle cx="9" cy="8" r="3"/><path d="M3 21v-2a6 6 0 0 1 12 0v2M16 5a3 3 0 0 1 0 6M21 21v-2a6 6 0 0 0-3-5"/></>,
 discounts:<><path d="M3 7V3h4l14 14-4 4L3 7Z"/><circle cx="7" cy="7" r="1"/><path d="m11 15 5-5"/></>,
 delivery:<><path d="M3 5h11v12H3zM14 9h4l3 4v4h-7"/><circle cx="7" cy="18" r="2"/><circle cx="18" cy="18" r="2"/></>,
 settings:<><circle cx="12" cy="12" r="3"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3M5 5l2 2M17 17l2 2M5 19l2-2M17 7l2-2"/></>,
 search:<><circle cx="10.5" cy="10.5" r="6.5"/><path d="m16 16 4 4"/></>,
 arrow:<path d="M5 12h14m-6-6 6 6-6 6"/>,
 external:<path d="M7 17 17 7M7 7h10v10"/>,
 close:<path d="m6 6 12 12M18 6 6 18"/>,
 menu:<path d="M4 6h16M4 12h16M4 18h16"/>,
 logout:<><path d="M10 17l5-5-5-5M15 12H3M14 3h5a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2h-5"/></>,
 money:<><rect x="3" y="5" width="18" height="14" rx="3"/><circle cx="12" cy="12" r="3"/><path d="M6 12h.1M18 12h.1"/></>,
 clock:<><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></>,
 alert:<><path d="m12 3 10 18H2L12 3ZM12 9v5M12 17h.01"/></>,
 check:<path d="m5 12 4 4L19 6"/>,
 analytics:<><path d="M3 3v18h18M7 15l4-4 4 2 5-7"/></>,
 chart:<><path d="M3 3v18h18M7 15l4-4 4 2 5-7"/></>,
 download:<path d="M12 3v12m-5-5 5 5 5-5M4 17v4h16v-4"/>,
 calendar:<><rect x="3" y="5" width="18" height="16" rx="2"/><path d="M7 3v4M17 3v4M3 10h18"/></>,
};
export function DashboardIcon({name}:{name:string}) {
 return <svg className="dw-icon" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.65" strokeLinecap="round" strokeLinejoin="round">{paths[name]??paths.overview}</svg>;
}
