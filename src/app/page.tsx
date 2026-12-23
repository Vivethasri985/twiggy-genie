"use client";
import {ConstraintBar} from "@/components/open-kitchen/ConstraintBar";
import {Pass,ViewToggle} from "@/components/open-kitchen/Pass";
import {Tray,Sheet} from "@/components/open-kitchen/Tray";

import {useEffect,useRef,useState} from "react";
import {AppShell} from "@/components/open-kitchen/AppShell";
import {useKitchen} from "@/components/open-kitchen/useKitchen";
import {Composer} from "@/components/open-kitchen/Composer";
import {Thread} from "@/components/open-kitchen/Thread";
import "./genie.css";
export default function Home(){
const k=useKitchen(),last=k.messages.at(-1);
const [xray,setXray]=useState(false);const [sheet,setSheet]=useState<"review"|"pass"|null>(null);
const open=()=>setSheet("review");
const thread=useRef<HTMLDivElement>(null);
useEffect(()=>{const area=thread.current;if(area)area.scrollTop=area.scrollHeight},[k.messages]);
return <main className="kitchen"><AppShell account={k.account}>{k.account&&<ViewToggle xray={xray} toggle={setXray}/>}</AppShell><ConstraintBar k={k}/>
<div className="workspace">
<section className="dialogue"><div className="thread" ref={thread}>
{!last?<h1>{k.loading?"Loading…":"What are you craving today?"}</h1>:<Thread k={k}/>}
{k.notice&&<p role="alert">{k.notice}</p>}</div>
<div className="dock">{last&&<button className="strip between" onClick={()=>setSheet("pass")}>The Pass · {last.steps.length} checks <b>View</b></button>}<button className="bar between" onClick={open}>Your tray · {k.cart?.item_count??0} items · ₹{k.cart?.total??0} <b>Review</b></button><Composer k={k}/></div></section>
<aside>{xray?<button className="collapseTray row between" onClick={open}>Tray · {k.cart?.item_count??0} items <b>₹{k.cart?.total??0} · Review</b></button>:<Tray k={k} open={open}/>}<Pass k={k} expanded={xray} expand={()=>{history.replaceState(history.state,"","?view=xray");setXray(true)}}/></aside>
{sheet==="pass"&&<Sheet title="MCP X-Ray" close={()=>setSheet(null)}><Pass k={k} expanded/></Sheet>}{sheet==="review"&&<Sheet title="Review your order" close={()=>setSheet(null)}><Tray k={k} review open={open} close={()=>setSheet(null)}/></Sheet>}
</div></main>
}