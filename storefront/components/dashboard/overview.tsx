import Link from "next/link";
import {formatPkr} from "@/lib/price";
import {asNumber as num,type Workspace,type WorkspaceQuery} from "@/app/owner/workspace-contract";
import {WorkspaceCharts} from "./charts";
import {AnalyticsChart} from "./analytics-chart";
import {rows} from "@/app/owner/workspace-contract";
import {DashboardIcon} from "./icon";
import {analyticsMoney} from "@/app/owner/analytics-contract";

function dateLabel(day:string|undefined){
 return day?new Intl.DateTimeFormat("en-PK",{day:"numeric",month:"short",timeZone:"UTC"}).format(new Date(day+"T00:00:00Z")):"";
}
export function Overview({data,params}:{data:Workspace;params:WorkspaceQuery}){
 const daily=data.daily??[];
 const report=data.analytics?.summary as Record<string,unknown>|undefined;
 const metrics=[
 {label:"Net booked sales",value:report?analyticsMoney(report.net):"Unavailable",detail:"Order cohort · after discounts and returns",icon:"money",href:"/owner?section=analytics&view=sales&days="+params.days,featured:true},
 {label:"Orders",value:num(data.orders).toLocaleString("en-PK"),detail:"Placed in this period",icon:"orders",href:"/owner?section=orders"},
 {label:"Products",value:num(data.products).toLocaleString("en-PK"),detail:"Across all statuses",icon:"products",href:"/owner?section=products"},
 {label:"Ordering customers",value:report?num(report.customers).toLocaleString("en-PK"):"Unavailable",detail:"Eligible order contacts",icon:"customers",href:"/owner?section=customers"},
 ];
 const priorities=[
 {label:"Pending fulfillment",value:num(data.pending),detail:"Orders awaiting fulfillment",icon:"clock",href:"/owner?section=orders"},
 {label:"Low-stock variants",value:num(data.low_stock),detail:"At or below stock threshold",icon:"inventory",href:"/owner?section=inventory&filter=low"},
 {label:"Delivery coverage",value:num(data.delivery_cities),detail:num(data.delivery_cities)?"Active delivery cities":"Set up delivery cities",icon:"delivery",href:"/owner?section=delivery"},
 ];
 return <>
 <section className="dw-report-toolbar" aria-label="Reporting controls"><div className="dw-report-label"><span className="dw-report-icon"><DashboardIcon name="calendar"/></span><div><strong>Performance report</strong><small>{daily.length?dateLabel(daily[0].day)+" – "+dateLabel(daily.at(-1)?.day):"Selected period"} · Pakistan time</small></div></div><nav className="ow-period" aria-label="Reporting period">{[7,30,90].map(days=><Link key={days} href={"/owner?section=overview&days="+days} aria-current={days===params.days?"page":undefined}>{days} days</Link>)}</nav><Link className="ow-secondary ar-button" href={"/owner?section=analytics&days="+params.days}>Full analytics</Link></section>
 <div className="dw-kpis">{metrics.map(metric=><Link href={metric.href} key={metric.label} className={metric.featured?"dw-kpi dw-kpi-featured":"dw-kpi ow-panel"}><div className="dw-kpi-head"><span className="dw-kpi-icon"><DashboardIcon name={metric.icon}/></span><DashboardIcon name="external"/></div><span className="dw-kpi-label">{metric.label}</span><strong>{metric.value}</strong><small>{metric.detail}</small></Link>)}</div>
 <div className="dw-analysis-grid">{data.analytics?<section className="ow-panel an-panel"><header className="an-panel-head"><div><h2>Sales performance</h2><p>Same order cohort as Analytics</p></div><DashboardIcon name="chart"/></header><AnalyticsChart key={params.days} daily={rows(data.analytics.daily)} previous={rows(data.analytics.previous_daily)} series={[{key:"net",label:"Net booked sales",money:true},{key:"orders",label:"Orders",money:false}]} grain="day"/></section>:<WorkspaceCharts key={params.days} daily={daily}/> }
 <section className="ow-panel dw-operations"><header className="dw-panel-head"><div><span className="dw-section-label">Operations</span><h2>Store operations</h2><p>Current operational totals.</p></div><span className="dw-panel-icon"><DashboardIcon name="alert"/></span></header><div className="dw-priority-list">{priorities.map(item=><Link key={item.label} href={item.href}><span className="dw-priority-icon"><DashboardIcon name={item.icon}/></span><span><strong>{item.label}</strong><small>{item.detail}</small></span><b>{item.value}</b><DashboardIcon name="arrow"/></Link>)}</div><div className="dw-ops-note"><DashboardIcon name={num(data.delivery_cities)?"check":"alert"}/><div><strong>{num(data.delivery_cities)?"Delivery coverage configured":"Delivery setup required"}</strong><p>{num(data.delivery_cities)?"Review active service areas and fees.":"Configure service areas before accepting orders."}</p><Link href="/owner?section=delivery">Manage delivery <DashboardIcon name="arrow"/></Link></div></div></section>
 </div>
 <section className="ow-panel dw-actions-panel"><header className="dw-panel-head"><div><h2>Quick actions</h2><p>Open a management workflow.</p></div><span className="dw-panel-icon"><DashboardIcon name="overview"/></span></header><div className="dw-quick-grid">{[{label:"Manage products",icon:"products",href:"/owner?section=products"},{label:"Review inventory",icon:"inventory",href:"/owner?section=inventory"},{label:"Manage orders",icon:"orders",href:"/owner?section=orders"},{label:"Store settings",icon:"settings",href:"/owner?section=settings"}].map(item=><Link key={item.label} href={item.href}><DashboardIcon name={item.icon}/><strong>{item.label}</strong><DashboardIcon name="arrow"/></Link>)}</div></section>
 {!data.analytics&&<details className="ow-panel dw-data"><summary>View daily reporting data</summary><div className="ow-table" tabIndex={0} role="region" aria-label="Daily reporting table"><table><caption>Daily order totals</caption><thead><tr><th scope="col">Date</th><th scope="col">Orders</th><th scope="col">Gross collected</th></tr></thead><tbody>{daily.map(day=><tr key={day.day}><td>{day.day}</td><td>{day.orders}</td><td>{formatPkr(day.paid)}</td></tr>)}</tbody></table></div></details>}
 </>;
}
