"use client";
import { DashboardIcon } from "./icon";
function escapeCell(value: string|number) {
  const text=String(value);
  return '"' + (/^[=+@\-\t\r]/.test(text)?"'"+text:text).replaceAll('"','""') + '"';
}
export function ExportCsv({daily}:{daily:{day:string;orders:number;paid:number}[]}) {
  function download() {
    const content=[["Date","Orders","Paid total (PKR)"],...daily.map(day=>[day.day,day.orders,(day.paid/100).toFixed(2)])].map(row=>row.map(escapeCell).join(",")).join("\r\n");
    const url=URL.createObjectURL(new Blob([content],{type:"text/csv;charset=utf-8"}));
    const anchor=document.createElement("a");
    anchor.href=url;anchor.download="dwellune-analytics.csv";anchor.click();
    setTimeout(()=>URL.revokeObjectURL(url),1000);
  }
  return <button type="button" className="ow-secondary" onClick={download}><DashboardIcon name="download"/> Export CSV</button>;
}
