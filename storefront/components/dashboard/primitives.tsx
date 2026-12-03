import type { ReactNode } from "react";

export function Panel({ title, description, children, className = "" }: { title: string; description?: string; children: ReactNode; className?: string }) {
  return <section className={`ow-panel ${className}`} data-ow-enter><header className="ow-panel-header"><div><h2>{title}</h2>{description && <p>{description}</p>}</div></header>{children}</section>;
}
export function Hidden({name,value}:{name:string;value:string}) { return <input type="hidden" name={name} value={value}/>; }
export function Field({name,label,value="",type="text",required=true,maxLength=200,min,step}:{name:string;label:string;value?:string|number;type?:string;required?:boolean;maxLength?:number;min?:number;step?:string}) {
  return <label className="ow-field"><span>{label}</span><input name={name} type={type} defaultValue={value} required={required} maxLength={type==="text"?maxLength:undefined} min={min} step={step}/></label>;
}
export function TextArea({name,label,value="",maxLength=5000,description}:{name:string;label:string;value?:string;maxLength?:number;description?:string}) {
  return <label className="ow-field ow-wide"><span>{label}</span><textarea name={name} defaultValue={value} maxLength={maxLength}/>{description&&<small>{description}</small>}</label>;
}
export function Form({action,section,children,submit="Save changes",secondary=false}:{action:string;section:string;children:ReactNode;submit?:string;secondary?:boolean}) {
  return <form action="/owner/action" method="post" className="ow-form"><Hidden name="action" value={action}/><Hidden name="section" value={section}/>{children}<div className="ow-form-action"><button className={secondary?"ow-secondary":"ow-primary"} type="submit">{submit}</button></div></form>;
}
export function Active({value=true}:{value?:boolean}) {
  return <label className="ow-field"><span>Availability</span><select name="is_active" defaultValue={String(value)}><option value="true">Active</option><option value="false">Inactive</option></select></label>;
}
export function Status({value}:{value:string}) {
  return <span className="ow-status" data-status={value}>{value.replaceAll("_"," ")}</span>;
}
export function Empty({message="No matching records."}:{message?:string}) {return <p className="ow-empty" role="status">{message}</p>;}
