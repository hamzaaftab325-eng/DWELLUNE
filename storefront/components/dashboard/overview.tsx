import Link from "next/link";
import {formatPkr} from "@/lib/price";
import {asNumber as num,type Workspace,type WorkspaceQuery} from "@/app/owner/workspace-contract";
import {WorkspaceCharts} from "./charts";
import {ExportCsv} from "./export";
import {DashboardIcon} from "./icon";

export function Overview({data,params}:{data:Workspace;params:WorkspaceQuery}){
 const daily=data.daily??[];
 const metrics=[
 {label:"Orders",value:num(data.orders),detail:"In selected period",icon:"orders",href:"/owner?section=orders"},
 {label:"Products",value:num(data.products),detail:"All catalog statuses",icon:"products",href:"/owner?section=products"},
 {label:"Ordering customers",value:num(data.customers),detail:"Unique order contacts",icon:"customers",href:"/owner?section=customers"},
 ];
 const priorities=[
 {label:"Pending fulfillment",value:num(data.pending),detail:"Orders awaiting fulfillment",icon:"clock",href:"/owner?section=orders"},
 {label:"Low-stock variants",value:num(data.low_stock),detail:"At or below configured threshold",icon:"inventory",href:"/owner?section=inventory&filter=low"},
 {label:"Active delivery cities",value:num(data.delivery_cities),detail:num(data.delivery_cities)?"Configured delivery coverage":"Configure delivery coverage before launch",icon:"delivery",href:"/owner?section=delivery"},
 ];
 return <>
  <div className="dw-report-toolbar"><div className="dw-report-label"><DashboardIcon name="calendar"/><span>Reporting period</span></div><nav className="ow-period" aria-label="Reporting period">{[7,30,90].map(days=><Link key={days} href={"/owner?section=overview&days="+days} aria-current={days===params.days?"page":undefined}>{days} days</Link>)}</nav><ExportCsv daily={daily}/></div>
  <div className="dw-kpis">
   <section className="dw-revenue"><div className="dw-revenue-top"><span>Paid order totals</span><span className="dw-kpi-icon"><DashboardIcon name="money"/></span></div><strong>{formatPkr(num(data.paid))}</strong><p>Non-cancelled paid orders placed in the last {params.days} days.</p><Link href="/owner?section=orders&filter=paid">View paid orders <DashboardIcon name="arrow"/></Link></section>
   {metrics.map(metric=><Link href={metric.href} className="dw-kpi ow-panel" key={metric.label}><div className="dw-kpi-head"><span>{metric.label}</span><span className="dw-kpi-icon"><DashboardIcon name={metric.icon}/></span></div><strong>{metric.value.toLocaleString("en-PK")}</strong><span className="dw-kpi-foot">{metric.detail}<DashboardIcon name="external"/></span></Link>)}
  </div>
  <WorkspaceCharts key={params.days} daily={daily}/>
  <div className="dw-bottom-grid">
   <section className="ow-panel"><header className="dw-panel-head"><div><span className="dw-overline">Operations</span><h2>What needs attention</h2><p>Current store-wide operational totals.</p></div></header><div className="dw-priority-list">{priorities.map(item=><Link key={item.label} href={item.href}><span className="dw-priority-icon"><DashboardIcon name={item.icon}/></span><span><strong>{item.label}</strong><small>{item.detail}</small></span><b>{item.value}</b><DashboardIcon name="arrow"/></Link>)}</div></section>
   <section className="ow-panel"><header className="dw-panel-head"><div><span className="dw-overline">Commerce</span><h2>Quick actions</h2><p>Open an existing management workflow.</p></div></header><div className="dw-quick-grid">{[{label:"Manage products",icon:"products",href:"/owner?section=products"},{label:"Review inventory",icon:"inventory",href:"/owner?section=inventory"},{label:"Manage orders",icon:"orders",href:"/owner?section=orders"},{label:"Store settings",icon:"settings",href:"/owner?section=settings"}].map(item=><Link key={item.label} href={item.href}><DashboardIcon name={item.icon}/><strong>{item.label}</strong><DashboardIcon name="external"/></Link>)}</div></section>
  </div>
  <details className="ow-panel dw-data"><summary>View daily reporting data</summary><div className="ow-table" tabIndex={0} role="region" aria-label="Daily reporting table"><table><caption>Daily order totals</caption><thead><tr><th scope="col">Date</th><th scope="col">Orders</th><th scope="col">Paid total</th></tr></thead><tbody>{daily.map(day=><tr key={day.day}><td>{day.day}</td><td>{day.orders}</td><td>{formatPkr(day.paid)}</td></tr>)}</tbody></table></div></details>
 </>;
}
