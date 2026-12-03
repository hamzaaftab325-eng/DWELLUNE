"use client";
import { BarChart, Bar, AreaChart, Area, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer } from "recharts";
import { formatPkr } from "@/lib/price";

type Day = { day: string; orders: number; paid: number };
const shortDate = (value: string) => value.slice(5);
export function WorkspaceCharts({daily}:{daily:Day[]}) {
  return <div className="ow-chart-grid">
    <section className="ow-panel" data-ow-enter><header className="ow-panel-header"><div><h2>Paid order totals</h2><p>PKR · by order date, Pakistan time</p></div></header>
      <div className="ow-chart"><ResponsiveContainer width="100%" height={250}><AreaChart data={daily} accessibilityLayer><CartesianGrid vertical={false} stroke="var(--line)"/><XAxis dataKey="day" tickFormatter={shortDate} minTickGap={30}/><YAxis tickFormatter={value=>String(Number(value)/100)}/><Tooltip formatter={value=>formatPkr(Number(value))}/><Area dataKey="paid" name="Paid total" stroke="var(--gold)" fill="var(--sand)" isAnimationActive={false}/></AreaChart></ResponsiveContainer></div>
    </section>
    <section className="ow-panel" data-ow-enter><header className="ow-panel-header"><div><h2>Order volume</h2><p>All orders placed, including cancellations</p></div></header>
      <div className="ow-chart"><ResponsiveContainer width="100%" height={250}><BarChart data={daily} accessibilityLayer><CartesianGrid vertical={false} stroke="var(--line)"/><XAxis dataKey="day" tickFormatter={shortDate} minTickGap={30}/><YAxis allowDecimals={false}/><Tooltip/><Bar dataKey="orders" name="Orders" fill="var(--gold)" isAnimationActive={false}/></BarChart></ResponsiveContainer></div>
    </section>
  </div>;
}
